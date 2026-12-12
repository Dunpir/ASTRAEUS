"""Walker Delta/Star constellation generator, ISL builder, and coverage estimator."""
from __future__ import annotations

import math

import numpy as np

from app.models.schemas import (
    ConstellationLink,
    ConstellationRequest,
    ConstellationResponse,
    ConstellationSat,
    LatitudeCoverageBand,
)
from app.services.catalog import EARTH_RADIUS_KM, CatalogService
from app.services.planner import _orbit_eci_ring


class ConstellationService:
    """Designs Walker constellations and evaluates global coverage + debris exposure."""

    def design(self, req: ConstellationRequest, catalog: CatalogService) -> ConstellationResponse:
        planes = min(req.planes, req.total_sats)
        total_sats = req.total_sats
        raan_span = 360.0 if req.pattern_type == "delta" else 180.0
        r_km = EARTH_RADIUS_KM + req.altitude_km
        inc = math.radians(req.inclination_deg)

        sats: list[ConstellationSat] = []
        plane_orbits: list[list[tuple[float, float, float]]] = []
        sats_per_plane = [total_sats // planes + (1 if p < (total_sats % planes) else 0) for p in range(planes)]

        sat_counter = 0
        plane_sat_indices: list[list[int]] = []

        for p in range(planes):
            raan_deg = (p * raan_span) / planes
            plane_orbits.append(_orbit_eci_ring(req.altitude_km, req.inclination_deg, raan_deg, steps=64))
            raan = math.radians(raan_deg)
            cos_o, sin_o = math.cos(raan), math.sin(raan)
            cos_i, sin_i = math.cos(inc), math.sin(inc)

            count_p = sats_per_plane[p]
            p_indices: list[int] = []
            for s in range(count_p):
                phase_deg = (s * 360.0) / max(1, count_p) + p * req.phasing_f * (360.0 / total_sats)
                u = math.radians(phase_deg)
                x_orb = r_km * math.cos(u)
                y_orb = r_km * math.sin(u)
                x = x_orb * cos_o - y_orb * cos_i * sin_o
                y = x_orb * sin_o + y_orb * cos_i * cos_o
                z = y_orb * sin_i
                sats.append(
                    ConstellationSat(
                        id=f"CONST-P{p + 1}-S{s + 1}",
                        plane_idx=p,
                        slot_idx=s,
                        eci_km=(round(x, 2), round(y, 2), round(z, 2)),
                    )
                )
                p_indices.append(sat_counter)
                sat_counter += 1
            plane_sat_indices.append(p_indices)

        # Build intra-plane and inter-plane ISLs
        links: list[ConstellationLink] = []
        for p in range(planes):
            idxs = plane_sat_indices[p]
            m = len(idxs)
            for s in range(m):
                if m > 1:
                    links.append(
                        ConstellationLink(
                            from_idx=idxs[s],
                            to_idx=idxs[(s + 1) % m],
                            link_type="intra_plane",
                        )
                    )
                if planes > 1:
                    next_p = plane_sat_indices[(p + 1) % planes]
                    if next_p:
                        links.append(
                            ConstellationLink(
                                from_idx=idxs[s],
                                to_idx=next_p[s % len(next_p)],
                                link_type="inter_plane",
                            )
                        )

        # Compute coverage metrics from swath angle (min elev 15 deg) + inclination reach
        elev_min = math.radians(15.0)
        earth_angle = math.acos((EARTH_RADIUS_KM / r_km) * math.cos(elev_min)) - elev_min
        swath_half_deg = math.degrees(earth_angle)
        max_lat_reach = min(90.0, (req.inclination_deg if req.inclination_deg <= 90 else 180 - req.inclination_deg) + swath_half_deg)

        bands = [(-75, "-75°"), (-50, "-50°"), (-25, "-25°"), (0, "0° Eq"), (25, "+25°"), (50, "+50°"), (75, "+75°")]
        cov_by_lat: list[LatitudeCoverageBand] = []
        weighted_sum = 0.0
        for lat_c, lbl in bands:
            if abs(lat_c) > max_lat_reach + 6.0:
                cov = max(0.0, 12.0 - (abs(lat_c) - max_lat_reach) * 1.5)
            else:
                plane_factor = min(1.0, (total_sats * swath_half_deg) / (180.0 * 1.4))
                lat_boost = 1.0 + 0.15 * (abs(lat_c) / 75.0) if req.inclination_deg > 70 else 1.0 - 0.1 * (abs(lat_c) / 75.0)
                cov = min(99.9, max(15.0, (55.0 + 44.0 * plane_factor) * lat_boost))
            cov_by_lat.append(LatitudeCoverageBand(lat_label=lbl, coverage_pct=round(cov, 1)))
            weighted_sum += cov

        global_cov = round(weighted_sum / len(bands), 1)
        period_min = 2.0 * math.pi * math.sqrt((r_km**3) / 398600.4418) / 60.0
        avg_revisit = round(max(2.5, (period_min * 1.8) / max(1.0, total_sats * 0.45)), 1)
        max_gap = round(avg_revisit * (2.6 if planes < 4 else 1.85), 1)

        # Debris exposure score from real catalog density near altitude
        cat_alts = np.array([o.altitude_km for o in catalog.objects])
        nearby = int(np.sum(np.abs(cat_alts - req.altitude_km) <= 65.0))
        exposure = round(min(99.0, max(6.0, (nearby / 11.0) * (1.0 + total_sats / 80.0))), 1)

        return ConstellationResponse(
            pattern_type=req.pattern_type,
            total_sats=total_sats,
            planes=planes,
            global_coverage_pct=global_cov,
            avg_revisit_min=avg_revisit,
            max_gap_min=max_gap,
            debris_exposure_score=exposure,
            satellites=sats,
            plane_orbits=plane_orbits,
            isl_links=links,
            coverage_by_lat=cov_by_lat,
        )


constellation_service = ConstellationService()
