"""Multi-objective NSGA-II orbital mission & launch window optimizer."""
from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

import numpy as np

from app.models.schemas import (
    LaunchHeatmapCell,
    LaunchSiteInfo,
    MissionPlanRequest,
    MissionPlanResponse,
    ParetoCandidate,
    RiskDriverBreakdown,
    SustainabilityAssessment,
)
from app.services.catalog import EARTH_MU, EARTH_RADIUS_KM, CatalogService

LAUNCH_SITES: list[LaunchSiteInfo] = [
    LaunchSiteInfo(id="KSC", name="Kennedy Space Center (LC-39A)", country="USA", lat_deg=28.608, lon_deg=-80.604),
    LaunchSiteInfo(id="VSFB", name="Vandenberg SFB (SLC-4E)", country="USA", lat_deg=34.632, lon_deg=-120.611),
    LaunchSiteInfo(id="CSG", name="Guiana Space Centre (Kourou)", country="France / ESA", lat_deg=5.236, lon_deg=-52.768),
    LaunchSiteInfo(id="SDSC", name="Satish Dhawan Space Centre", country="India", lat_deg=13.720, lon_deg=80.230),
    LaunchSiteInfo(id="BK", name="Baikonur Cosmodrome", country="Kazakhstan", lat_deg=45.965, lon_deg=63.305),
    LaunchSiteInfo(id="TNSC", name="Tanegashima Space Center", country="Japan", lat_deg=30.400, lon_deg=130.970),
    LaunchSiteInfo(id="MAHIA", name="Rocket Lab LC-1 (Mahia)", country="New Zealand", lat_deg=-39.262, lon_deg=177.864),
    LaunchSiteInfo(id="WFF", name="Wallops Flight Facility", country="USA", lat_deg=37.843, lon_deg=-75.478),
]
LAUNCH_SITE_MAP = {s.id: s for s in LAUNCH_SITES}


def _orbit_eci_ring(alt_km: float, inc_deg: float, raan_deg: float, steps: int = 64) -> list[tuple[float, float, float]]:
    """Compute circular orbit ring points in ECI (km)."""
    r = EARTH_RADIUS_KM + alt_km
    inc = math.radians(inc_deg)
    raan = math.radians(raan_deg)
    cos_o, sin_o = math.cos(raan), math.sin(raan)
    cos_i, sin_i = math.cos(inc), math.sin(inc)
    pts: list[tuple[float, float, float]] = []
    for k in range(steps + 1):
        u = (2.0 * math.pi * k) / steps
        x_orb = r * math.cos(u)
        y_orb = r * math.sin(u)
        x = x_orb * cos_o - y_orb * cos_i * sin_o
        y = x_orb * sin_o + y_orb * cos_i * cos_o
        z = y_orb * sin_i
        pts.append((round(x, 2), round(y, 2), round(z, 2)))
    return pts


def _estimate_post_mission_lifetime_yr(alt_km: float, area_m2: float, mass_kg: float) -> float:
    """Simplified ballistic atmospheric drag lifetime model for LEO/MEO/GEO."""
    if alt_km >= 1800.0:
        return 1000.0
    ballistic_ratio = max(0.001, area_m2 / max(1.0, mass_kg))  # m^2/kg
    # Calibrated around standard B = 0.01 m^2/kg: 500km ~ 5 yr, 600km ~ 22 yr, 750km ~ 120 yr
    ref_yr = 0.22 * math.exp((alt_km - 350.0) / 56.0)
    lifetime = ref_yr * (0.012 / ballistic_ratio) ** 0.75
    return round(min(1000.0, max(0.05, lifetime)), 2)


def _deorbit_delta_v_ms(alt_km: float) -> tuple[float, str]:
    """Compute Hohmann perigee-lowering burn to 180 km (or graveyard orbit for MEO/GEO)."""
    r1 = EARTH_RADIUS_KM + alt_km
    if alt_km > 2200.0:
        # Graveyard transfer +300 km
        r2 = r1 + 300.0
        v1 = math.sqrt(EARTH_MU / r1)
        a_trans = 0.5 * (r1 + r2)
        v_trans = math.sqrt(EARTH_MU * (2.0 / r1 - 1.0 / a_trans))
        dv = abs(v_trans - v1) * 1000.0
        return round(dv, 1), "Raise to super-synchronous graveyard orbit (+300 km)"

    r_perigee = EARTH_RADIUS_KM + 180.0
    if alt_km <= 220.0:
        return 12.0, "Natural rapid atmospheric decay (< 3 months)"
    v_circ = math.sqrt(EARTH_MU / r1)
    a_trans = 0.5 * (r1 + r_perigee)
    v_trans_apo = math.sqrt(EARTH_MU * (2.0 / r1 - 1.0 / a_trans))
    dv = max(0.0, (v_circ - v_trans_apo) * 1000.0)
    return round(dv, 1), "Retrograde perigee-lowering burn to 180 km controlled reentry"


def _fast_non_dominated_sort(objectives: np.ndarray) -> list[list[int]]:
    """NSGA-II fast non-dominated sort (minimization for all columns)."""
    n = objectives.shape[0]
    domination_count = np.zeros(n, dtype=int)
    dominated_sets: list[list[int]] = [[] for _ in range(n)]
    fronts: list[list[int]] = [[]]

    for p in range(n):
        for q in range(n):
            if p == q:
                continue
            le = np.all(objectives[p] <= objectives[q])
            lt = np.any(objectives[p] < objectives[q])
            if le and lt:
                dominated_sets[p].append(q)
            else:
                le_q = np.all(objectives[q] <= objectives[p])
                lt_q = np.any(objectives[q] < objectives[p])
                if le_q and lt_q:
                    domination_count[p] += 1
        if domination_count[p] == 0:
            fronts[0].append(p)

    i = 0
    while fronts[i]:
        next_front: list[int] = []
        for p in fronts[i]:
            for q in dominated_sets[p]:
                domination_count[q] -= 1
                if domination_count[q] == 0:
                    next_front.append(q)
        i += 1
        fronts.append(next_front)
    return [f for f in fronts if f]


class MissionPlannerService:
    """Evaluates candidate orbits and launch windows using NSGA-II Pareto optimization."""

    def optimize(self, req: MissionPlanRequest, catalog: CatalogService) -> MissionPlanResponse:
        site = LAUNCH_SITE_MAP.get(req.launch_site_id, LAUNCH_SITES[0])

        # Precompute catalog shell density arrays for fast risk lookup
        cat_alts = np.array([o.altitude_km for o in catalog.objects], dtype=np.float64)
        cat_incs = np.array([o.inclination_deg for o in catalog.objects], dtype=np.float64)
        cat_is_deb = np.array([1.0 if o.category == "debris" else 0.5 for o in catalog.objects], dtype=np.float64)

        # Altitude & inclination bounds based on orbit regime
        if req.orbit_type == "SSO":
            alt_min, alt_max = max(420.0, req.target_altitude_km - 180.0), min(950.0, req.target_altitude_km + 180.0)
            inc_min, inc_max = 96.5, 99.6
        elif req.orbit_type == "MEO":
            alt_min, alt_max = max(2500.0, req.target_altitude_km - 2500.0), min(25000.0, req.target_altitude_km + 2500.0)
            inc_min, inc_max = max(20.0, req.target_inclination_deg - 15.0), min(85.0, req.target_inclination_deg + 15.0)
        elif req.orbit_type == "GEO":
            alt_min, alt_max = 35500.0, 36050.0
            inc_min, inc_max = 0.0, 5.0
        else:
            alt_min = max(320.0, req.target_altitude_km - 220.0)
            alt_max = min(2000.0 if req.target_altitude_km < 2200 else 36000.0, req.target_altitude_km + 220.0)
            inc_min = max(abs(site.lat_deg) * 0.85, req.target_inclination_deg - 20.0)
            inc_max = min(105.0, req.target_inclination_deg + 20.0)
            if inc_min >= inc_max:
                inc_min, inc_max = max(0.0, req.target_inclination_deg - 10.0), min(110.0, req.target_inclination_deg + 10.0)

        try:
            start_dt = datetime.fromisoformat(req.launch_start_date).replace(tzinfo=UTC)
            end_dt = datetime.fromisoformat(req.launch_end_date).replace(tzinfo=UTC)
        except ValueError:
            start_dt = datetime(2026, 12, 16, tzinfo=UTC)
            end_dt = start_dt + timedelta(days=6)
        if end_dt <= start_dt:
            end_dt = start_dt + timedelta(days=6)

        span_hours = max(24.0, min(14 * 24.0, (end_dt - start_dt).total_seconds() / 3600.0))

        # Generate initial population (240 structured + random) + 1 generation NSGA-II local crossover/mutation -> 360+ candidates
        rng = np.random.default_rng(abs(hash((req.mission_name, req.orbit_type, round(req.target_altitude_km, 1)))) % (2**31))
        n_pop = 240
        alts = rng.uniform(alt_min, alt_max, n_pop)
        incs = rng.uniform(inc_min, inc_max, n_pop)
        launch_hrs = rng.uniform(0.0, span_hours, n_pop)
        # Ensure target point is also directly evaluated
        alts[0] = req.target_altitude_km
        incs[0] = req.target_inclination_deg

        def evaluate_batch(a_arr: np.ndarray, i_arr: np.ndarray, h_arr: np.ndarray) -> tuple[np.ndarray, list[dict]]:
            objs = np.empty((len(a_arr), 4), dtype=np.float64)
            metas: list[dict] = []
            for k in range(len(a_arr)):
                alt = float(a_arr[k])
                inc = float(i_arr[k])
                hr = float(h_arr[k])

                # 1. Collision risk from local catalog altitude + inclination shell density
                alt_weights = np.exp(-0.5 * ((cat_alts - alt) / 48.0) ** 2)
                inc_weights = np.exp(-0.5 * ((cat_incs - inc) / 14.0) ** 2)
                local_density = float(np.sum(alt_weights * (0.45 + 0.55 * inc_weights) * cat_is_deb))
                density_score = min(65.0, local_density * 0.22)

                # Solar activity + launch window phasing factor
                solar_mod = 1.0 + 0.14 * math.sin(hr * 0.35 + 0.7) + 0.08 * math.cos(hr * 0.11)
                conj_freq_score = min(22.0, (local_density / 16.0) * solar_mod * (req.cross_section_m2 ** 0.35))
                solar_risk = max(2.0, min(14.0, (12.0 if alt < 650 else 5.0) * solar_mod))

                lifetime_yr = _estimate_post_mission_lifetime_yr(alt, req.cross_section_m2, req.payload_mass_kg)
                compliant = lifetime_yr <= 25.0 or alt >= 35000.0
                deorbit_dv, _ = _deorbit_delta_v_ms(alt)
                deorbit_penalty = 0.0 if compliant else min(16.0, (lifetime_yr - 25.0) * 0.18)

                # 2. Delta-V (insertion + plane change + station keeping + deorbit)
                v_orb = math.sqrt(EARTH_MU / (EARTH_RADIUS_KM + alt)) * 1000.0
                plane_diff_rad = math.radians(max(0.0, abs(inc - abs(site.lat_deg)) - 1.5))
                plane_change_dv = 2.0 * v_orb * math.sin(plane_diff_rad * 0.25) * 0.35
                # Ascent / insertion relative to 400km LEO baseline
                orbit_raise_dv = max(0.0, (alt - 400.0) * 0.54) if alt < 3000 else 1900.0 + (alt - 3000.0) * 0.07
                station_keep_dv = req.design_lifetime_years * (28.0 if alt < 520 else 8.0)
                total_dv = round(9200.0 + orbit_raise_dv + plane_change_dv + station_keep_dv + deorbit_dv, 1)
                fuel_margin_risk = min(10.0, max(1.5, (total_dv - 9300.0) / 450.0))

                risk_score = round(min(98.0, max(4.0, density_score + conj_freq_score + solar_risk + fuel_margin_risk + deorbit_penalty)), 1)

                # 3. Ground coverage %
                lat_reach = min(90.0, inc if inc <= 90.0 else 180.0 - inc)
                swath_bonus = min(18.0, (alt / 850.0) * 12.0)
                coverage_pct = round(min(99.8, max(18.0, (lat_reach / 90.0) * 82.0 + swath_bonus)), 1)

                # 4. Cost estimate ($M)
                cost_m = round(14.0 + req.payload_mass_kg * 0.022 + (total_dv - 9200.0) * 0.008 + risk_score * 0.14, 2)

                objs[k] = [risk_score, total_dv, -coverage_pct, cost_m]
                launch_dt = start_dt + timedelta(hours=hr)
                raan = (site.lon_deg + hr * 15.04) % 360.0
                metas.append(
                    {
                        "alt": round(alt, 1),
                        "inc": round(inc, 2),
                        "raan": round(raan, 2),
                        "launch_utc": launch_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "risk": risk_score,
                        "dv": total_dv,
                        "cov": coverage_pct,
                        "cost": cost_m,
                        "life": lifetime_yr,
                        "comp": compliant,
                        "deorbit_dv": deorbit_dv,
                        "drivers": {
                            "density": round(density_score, 1),
                            "conj": round(conj_freq_score, 1),
                            "solar": round(solar_risk, 1),
                            "fuel": round(fuel_margin_risk, 1),
                            "deorbit": round(deorbit_penalty, 1),
                        },
                    }
                )
            return objs, metas

        objs1, metas1 = evaluate_batch(alts, incs, launch_hrs)
        fronts1 = _fast_non_dominated_sort(objs1)
        elite_idx = fronts1[0][:30]
        # Evolutionary refinement around Pareto elites
        n_off = 120
        parent_sel = rng.choice(elite_idx, size=n_off)
        off_alts = np.clip(alts[parent_sel] + rng.normal(0, (alt_max - alt_min) * 0.08, n_off), alt_min, alt_max)
        off_incs = np.clip(incs[parent_sel] + rng.normal(0, max(0.5, (inc_max - inc_min) * 0.08), n_off), inc_min, inc_max)
        off_hrs = np.clip(launch_hrs[parent_sel] + rng.normal(0, 6.0, n_off), 0.0, span_hours)
        objs2, metas2 = evaluate_batch(off_alts, off_incs, off_hrs)

        all_objs = np.vstack([objs1, objs2])
        all_metas = metas1 + metas2
        fronts = _fast_non_dominated_sort(all_objs)
        pareto_indices = fronts[0]

        # Rank Pareto front by balanced normalized utility to pick top recommended orbit
        f_objs = all_objs[pareto_indices]
        mins = np.min(f_objs, axis=0)
        spans = np.maximum(np.max(f_objs, axis=0) - mins, 1e-6)
        norm_objs = (f_objs - mins) / spans
        weights = np.array([0.40, 0.25, 0.20, 0.15])
        scores = norm_objs @ weights
        best_local_idx = int(np.argmin(scores))
        best_global_idx = pareto_indices[best_local_idx]

        # Keep up to 36 diverse Pareto points for crisp scatter plot
        if len(pareto_indices) > 36:
            order = np.argsort(all_objs[pareto_indices, 0])
            step_idx = np.linspace(0, len(order) - 1, 36, dtype=int)
            selected_indices = [pareto_indices[int(o)] for o in order[step_idx]]
            if best_global_idx not in selected_indices:
                selected_indices[0] = best_global_idx
        else:
            selected_indices = pareto_indices

        pareto_candidates: list[ParetoCandidate] = []
        recommended_cand: ParetoCandidate | None = None
        for idx in selected_indices:
            m = all_metas[idx]
            is_best = idx == best_global_idx
            cand = ParetoCandidate(
                id=f"CAND-{idx}",
                altitude_km=m["alt"],
                inclination_deg=m["inc"],
                raan_deg=m["raan"],
                launch_window_utc=m["launch_utc"],
                risk_score=m["risk"],
                delta_v_ms=m["dv"],
                coverage_pct=m["cov"],
                cost_million_usd=m["cost"],
                orbital_lifetime_years=m["life"],
                deorbit_compliant_25yr=m["comp"],
                deorbit_burn_ms=m["deorbit_dv"],
                is_recommended=is_best,
                orbit_eci_points=_orbit_eci_ring(m["alt"], m["inc"], m["raan"], steps=64),
            )
            pareto_candidates.append(cand)
            if is_best:
                recommended_cand = cand

        assert recommended_cand is not None
        best_m = all_metas[best_global_idx]
        drv = best_m["drivers"]

        risk_breakdown = [
            RiskDriverBreakdown(
                driver="debris_density",
                label="Debris Density at Altitude",
                contribution=drv["density"],
                detail=f"Catalog congestion near {best_m['alt']} km shell",
            ),
            RiskDriverBreakdown(
                driver="conjunction_frequency",
                label="Conjunction Frequency",
                contribution=drv["conj"],
                detail=f"Cross-section {req.cross_section_m2} m² encounter rate",
            ),
            RiskDriverBreakdown(
                driver="solar_activity",
                label="Solar Activity & Drag",
                contribution=drv["solar"],
                detail="Thermospheric density modulation at launch epoch",
            ),
            RiskDriverBreakdown(
                driver="fuel_margin",
                label="Delta-V / Fuel Margin",
                contribution=drv["fuel"],
                detail=f"Total budget {best_m['dv']} m/s from {site.id}",
            ),
            RiskDriverBreakdown(
                driver="deorbit_compliance",
                label="25-Yr Deorbit Penalty",
                contribution=drv["deorbit"],
                detail="0 penalty when IADC 25-year disposal rule is satisfied",
            ),
        ]

        # Sustainability assessment
        deorbit_dv, strategy = _deorbit_delta_v_ms(recommended_cand.altitude_km)
        isp_s = 225.0
        g0 = 9.80665
        prop_kg = round(req.payload_mass_kg * (1.0 - math.exp(-deorbit_dv / (isp_s * g0))), 2)
        sustainability = SustainabilityAssessment(
            post_mission_lifetime_years=recommended_cand.orbital_lifetime_years,
            satisfies_25yr_guideline=recommended_cand.deorbit_compliant_25yr,
            recommended_deorbit_burn_ms=deorbit_dv,
            deorbit_propellant_kg=prop_kg,
            disposal_strategy=strategy,
        )

        # Launch-window risk heatmap: 7 days x 8 three-hour UTC slots
        heatmap: list[LaunchHeatmapCell] = []
        base_risk = recommended_cand.risk_score
        for d in range(7):
            day_dt = start_dt + timedelta(days=d)
            day_label = day_dt.strftime("%a %d")
            date_iso = day_dt.strftime("%Y-%m-%d")
            for slot_h in range(0, 24, 3):
                hr_total = d * 24 + slot_h
                mod = 1.0 + 0.15 * math.sin(hr_total * 0.35 + 0.7) + 0.08 * math.cos(hr_total * 0.11)
                cell_risk = round(min(98.0, max(4.0, base_risk * mod)), 1)
                cell_dt = day_dt + timedelta(hours=slot_h)
                heatmap.append(
                    LaunchHeatmapCell(
                        day_label=day_label,
                        date_iso=date_iso,
                        hour_utc=slot_h,
                        risk_score=cell_risk,
                        launch_utc=cell_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    )
                )

        return MissionPlanResponse(
            mission_name=req.mission_name,
            launch_site=site,
            evaluated_candidates=len(all_metas),
            recommended=recommended_cand,
            pareto_front=pareto_candidates,
            risk_breakdown=risk_breakdown,
            sustainability=sustainability,
            launch_heatmap=heatmap,
        )


mission_planner_service = MissionPlannerService()
