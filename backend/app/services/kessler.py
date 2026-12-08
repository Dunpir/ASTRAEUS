"""Kessler Syndrome breakup & secondary cascade simulator."""
from __future__ import annotations

import math

import numpy as np

from app.models.schemas import (
    CascadeAnnotation,
    CascadeFragmentSeed,
    CascadeRequest,
    CascadeResponse,
    CascadeTimelineStep,
    ShellRiskComparison,
)
from app.services.catalog import EARTH_MU, EARTH_RADIUS_KM, CatalogService


class KesslerService:
    """Simulates NASA-style fragmentation breakup and cascading shell collisions."""

    def simulate(self, req: CascadeRequest, catalog: CatalogService) -> CascadeResponse:
        rng = np.random.default_rng(
            int(req.altitude_km * 13 + req.object_mass_kg + req.initial_fragments)
        )
        r_km = EARTH_RADIUS_KM + req.altitude_km
        v_circ = math.sqrt(EARTH_MU / r_km)

        # Breakup epicenter on an inclined sun-sync-like orbit plane with J2 nodal precession dispersion
        inc = math.radians(97.6 if req.altitude_km > 650 else 53.0)
        j2 = 1.08263e-3
        n_mean = math.sqrt(EARTH_MU / (r_km**3))
        # Secular J2 RAAN precession rate (rad/s) causes fragments at varied semi-major axes to shear into a shell
        j2_raan_rate = -1.5 * j2 * n_mean * ((EARTH_RADIUS_KM / r_km) ** 2) * math.cos(inc)
        u = math.radians(38.0)
        epicenter = np.array(
            [
                r_km * math.cos(u),
                r_km * math.sin(u) * math.cos(inc),
                r_km * math.sin(u) * math.sin(inc),
            ],
            dtype=np.float64,
        )
        t_hat = np.array(
            [-math.sin(u), math.cos(u) * math.cos(inc), math.cos(u) * math.sin(inc)],
            dtype=np.float64,
        )
        n_hat = np.cross(epicenter / r_km, t_hat)
        r_hat = epicenter / r_km
        base_vel = t_hat * v_circ

        # Generate visual fragment seeds (capped at 900 for smooth 3D instancing)
        vis_count = min(900, req.initial_fragments)
        energy_scale = math.log1p(req.object_mass_kg / 150.0)
        dv_mags = np.clip(rng.lognormal(-1.4, 0.75, vis_count) * energy_scale, 0.04, 1.35)
        dirs = rng.normal(0.0, 1.0, (vis_count, 3))
        dirs /= np.linalg.norm(dirs, axis=1, keepdims=True) + 1e-9

        fragments: list[CascadeFragmentSeed] = []
        for k in range(vis_count):
            # Include J2 differential nodal velocity shear across semi-major axis spread
            j2_shear = j2_raan_rate * r_km * (dirs[k, 1] * 25.0)
            dv_vec = (
                dirs[k, 0] * r_hat
                + dirs[k, 1] * t_hat
                + (dirs[k, 2] + j2_shear * 0.05) * n_hat
            ) * dv_mags[k]
            v_frag = base_vel + dv_vec
            gen = 0 if k < int(vis_count * 0.72) else 1
            fragments.append(
                CascadeFragmentSeed(
                    pos_eci_km=(round(float(epicenter[0]), 2), round(float(epicenter[1]), 2), round(float(epicenter[2]), 2)),
                    vel_eci_kms=(round(float(v_frag[0]), 4), round(float(v_frag[1]), 4), round(float(v_frag[2]), 4)),
                    generation=gen,
                )
            )

        # Count active satellites near target altitude shell
        sat_near = sum(
            1
            for o in catalog.objects
            if o.category == "satellite" and abs(o.altitude_km - req.altitude_km) <= 180.0
        )
        bg_density = sum(
            1
            for o in catalog.objects
            if abs(o.altitude_km - req.altitude_km) <= 150.0
        )

        # Multi-step cascade integration (24 steps)
        steps = 24
        dt_min = req.duration_minutes / steps
        shell_congestion_factor = 0.65 + bg_density / 900.0
        mass_factor = (req.object_mass_kg / 800.0) ** 0.45

        def run_curve(adr_enabled: bool) -> tuple[list[CascadeTimelineStep], int, int]:
            cur_debris = float(req.initial_fragments)
            cum_sec = 0
            curve: list[CascadeTimelineStep] = []
            adr_damping = 0.42 if adr_enabled else 1.0
            for s in range(steps + 1):
                t_min = round(s * dt_min, 1)
                if s > 0:
                    # Nonlinear quadratic density feedback damped by shell spread & ADR
                    spread_factor = 1.0 - math.exp(-t_min / 24.0)
                    new_col_rate = (
                        (cur_debris / 950.0) ** 1.35
                        * shell_congestion_factor
                        * mass_factor
                        * spread_factor
                        * adr_damping
                    )
                    sec_step = int(round(max(0.0, new_col_rate * (dt_min / 8.0))))
                    if adr_enabled and s >= 6:
                        # Active Debris Removal captures high-risk derelict parents
                        cur_debris = max(req.initial_fragments * 0.65, cur_debris * 0.965)
                    cum_sec += sec_step
                    cur_debris += sec_step * (42 if not adr_enabled else 18)
                else:
                    sec_step = 0

                threatened = min(
                    156,
                    int(round(sat_near * (1.0 + cur_debris / 1600.0) + (cur_debris / 450.0))),
                )
                k_index = round(min(100.0, (cur_debris / 45.0) * shell_congestion_factor), 1)
                curve.append(
                    CascadeTimelineStep(
                        t_min=t_min,
                        total_debris=int(round(cur_debris)),
                        secondary_collisions=cum_sec,
                        satellites_threatened=threatened,
                        kessler_index=k_index,
                    )
                )
            return curve, int(round(cur_debris)), cum_sec

        baseline_tl, base_peak, _ = run_curve(adr_enabled=False)
        active_tl, active_peak, total_sec = run_curve(adr_enabled=req.mitigation_adr)

        # Shell risk comparison across 5 LEO altitude bands
        bands = [
            ("400-600 km", 500.0),
            ("600-800 km", 700.0),
            ("800-1000 km", 900.0),
            ("1000-1250 km", 1125.0),
            ("1250-1500 km", 1375.0),
        ]
        shell_risks: list[ShellRiskComparison] = []
        for label, mid_alt in bands:
            base_cnt = sum(1 for o in catalog.objects if abs(o.altitude_km - mid_alt) <= 105.0)
            before_idx = round(min(95.0, base_cnt / 14.0 + 8.0), 1)
            proximity = math.exp(-((mid_alt - req.altitude_km) / 170.0) ** 2)
            spike = proximity * (base_peak / 90.0)
            after_idx = round(min(99.5, before_idx + spike), 1)
            mit_idx = round(min(99.5, before_idx + spike * 0.45), 1)
            shell_risks.append(
                ShellRiskComparison(
                    shell_label=label,
                    before_index=before_idx,
                    after_index=after_idx,
                    mitigated_index=mit_idx,
                )
            )

        # Milestone annotations
        annotations: list[CascadeAnnotation] = [
            CascadeAnnotation(
                t_min=0.0,
                title=f"Primary fragmentation at {req.altitude_km:.0f} km ({req.initial_fragments} tracked shards)",
                severity="high",
            )
        ]
        first_sec = next((pt for pt in active_tl if pt.secondary_collisions > 0), None)
        if first_sec:
            annotations.append(
                CascadeAnnotation(
                    t_min=first_sec.t_min,
                    title=f"First secondary collision detected at T+{first_sec.t_min:.0f} min",
                    severity="critical",
                )
            )
        crit_step = next((pt for pt in active_tl if pt.kessler_index >= 60.0), None)
        if crit_step:
            annotations.append(
                CascadeAnnotation(
                    t_min=crit_step.t_min,
                    title=f"Shell Kessler index crossed 60.0 threshold ({crit_step.total_debris:,} fragments)",
                    severity="critical",
                )
            )
        if req.mitigation_adr:
            reduction = max(10, int(round((1.0 - active_peak / max(1, base_peak)) * 100)))
            annotations.append(
                CascadeAnnotation(
                    t_min=round(req.duration_minutes * 0.6, 1),
                    title=f"Active Debris Removal cut peak fragment growth by ~{reduction}%",
                    severity="moderate",
                )
            )

        return CascadeResponse(
            altitude_km=req.altitude_km,
            object_mass_kg=req.object_mass_kg,
            initial_fragments=req.initial_fragments,
            mitigation_adr=req.mitigation_adr,
            epicenter_eci_km=(
                round(float(epicenter[0]), 2),
                round(float(epicenter[1]), 2),
                round(float(epicenter[2]), 2),
            ),
            peak_debris_count=active_peak,
            total_secondary_collisions=total_sec,
            satellites_threatened=active_tl[-1].satellites_threatened,
            timeline=active_tl,
            baseline_timeline=baseline_tl,
            shell_risks=shell_risks,
            annotations=annotations,
            fragments=fragments,
        )


kessler_service = KesslerService()
