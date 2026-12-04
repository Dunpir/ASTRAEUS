"""KD-tree conjunction screening and Monte Carlo collision uncertainty service."""
from __future__ import annotations

import math
from collections import OrderedDict
from datetime import UTC, datetime, timedelta

import numpy as np
from scipy.spatial import cKDTree
from sgp4.api import jday

from app.ml.conjunction_risk import conjunction_risk_model
from app.models.schemas import (
    ConjunctionEvent,
    ConjunctionListResponse,
    HistogramBin,
    MonteCarloRequest,
    MonteCarloResponse,
    RiskLevel,
    ShapFeatureContribution,
)
from app.services.catalog import EARTH_RADIUS_KM, CatalogService

DEFAULT_SOLAR_F107 = 142.0


def classify_severity(pc: float, miss_km: float) -> RiskLevel:
    if pc >= 1e-3 or miss_km <= 0.8:
        return "critical"
    if pc >= 1e-4 or miss_km <= 2.5:
        return "high"
    if pc >= 2e-5 or miss_km <= 6.0:
        return "moderate"
    return "low"


class ConjunctionService:
    """Finds close approaches using scipy cKDTree and scores them via ML + Monte Carlo."""

    def __init__(self) -> None:
        self._cache: OrderedDict[tuple[float, float, float], ConjunctionListResponse] = OrderedDict()
        self._event_by_id: dict[str, ConjunctionEvent] = {}

    def clear_cache(self) -> None:
        self._cache.clear()
        self._event_by_id.clear()

    def get_event(self, event_id: str) -> ConjunctionEvent | None:
        return self._event_by_id.get(event_id)

    def detect(
        self,
        catalog: CatalogService,
        window_hours: float = 12.0,
        threshold_km: float = 10.0,
        solar_f107: float = DEFAULT_SOLAR_F107,
    ) -> ConjunctionListResponse:
        key = (round(window_hours, 2), round(threshold_km, 2), round(solar_f107, 1))
        if key in self._cache:
            self._cache.move_to_end(key)
            return self._cache[key]

        assert catalog.sat_array is not None
        start_dt = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
        step_s = 60.0 if window_hours <= 24.0 else 120.0
        n_steps = max(2, int(math.floor(window_hours * 3600.0 / step_s)) + 1)

        jd_arr = np.empty(n_steps, dtype=np.float64)
        fr_arr = np.empty(n_steps, dtype=np.float64)
        for t in range(n_steps):
            dt = start_dt + timedelta(seconds=t * step_s)
            jd_arr[t], fr_arr[t] = jday(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second)

        errors, r_eci, v_eci = catalog.sat_array.sgp4(jd_arr, fr_arr)
        invalid = errors != 0
        if np.any(invalid):
            r_eci = np.where(invalid[..., None], 1e9, r_eci)
            v_eci = np.where(invalid[..., None], 0.0, v_eci)

        sat_indices = [i for i, o in enumerate(catalog.objects) if o.category == "satellite"]
        sat_idx_arr = np.array(sat_indices, dtype=np.int32)
        search_radius = max(threshold_km * 3.5, 45.0)

        best_pairs: dict[tuple[int, int], dict] = {}
        for t in range(n_steps):
            pos_t = r_eci[:, t, :]
            vel_t = v_eci[:, t, :]
            tree_all = cKDTree(pos_t)
            sat_pos = pos_t[sat_idx_arr]
            neighbors_list = tree_all.query_ball_point(sat_pos, r=search_radius)

            for local_i, nbrs in enumerate(neighbors_list):
                i = int(sat_idx_arr[local_i])
                for j in nbrs:
                    if i == j:
                        continue
                    pair = (min(i, j), max(i, j))
                    dr = pos_t[i] - pos_t[j]
                    dv = vel_t[i] - vel_t[j]
                    dv_sq = float(np.dot(dv, dv))
                    dt_star = -float(np.dot(dr, dv)) / max(dv_sq, 1e-6)
                    dt_star = max(-0.5 * step_s, min(0.5 * step_s, dt_star))
                    r_closest = dr + dv * dt_star
                    miss_km = float(np.linalg.norm(r_closest))
                    if miss_km > threshold_km:
                        continue

                    t_exact_s = max(0.0, t * step_s + dt_star)
                    existing = best_pairs.get(pair)
                    if existing is None or miss_km < existing["miss_km"]:
                        p_pos = pos_t[i] + vel_t[i] * dt_star
                        s_pos = pos_t[j] + vel_t[j] * dt_star
                        best_pairs[pair] = {
                            "i": i,
                            "j": j,
                            "miss_km": miss_km,
                            "rel_v": float(np.sqrt(dv_sq)),
                            "t_s": t_exact_s,
                            "p_pos": p_pos,
                            "s_pos": s_pos,
                            "p_vel": vel_t[i],
                            "s_vel": vel_t[j],
                        }

        candidates = list(best_pairs.values())
        events: list[ConjunctionEvent] = []

        if candidates:
            X = np.empty((len(candidates), 7), dtype=np.float64)
            meta_rows: list[dict] = []
            for idx, c in enumerate(candidates):
                o1 = catalog.objects[c["i"]]
                o2 = catalog.objects[c["j"]]
                # Ensure primary is the active satellite when possible
                if o1.category != "satellite" and o2.category == "satellite":
                    o1, o2 = o2, o1
                    p_pos, s_pos = c["s_pos"], c["p_pos"]
                    p_vel, s_vel = c["s_vel"], c["p_vel"]
                else:
                    p_pos, s_pos = c["p_pos"], c["s_pos"]
                    p_vel, s_vel = c["p_vel"], c["s_vel"]

                alt_km = float(np.linalg.norm(p_pos) - EARTH_RADIUS_KM)
                tca_hours = max(0.02, c["t_s"] / 3600.0)
                combined_size_m = max(0.25, math.sqrt(o1.rcs_m2) + math.sqrt(o2.rcs_m2))
                # Anisotropic orbital uncertainty scales with time & low-altitude atmospheric drag
                drag_scale = 1.0 + math.exp(-max(alt_km - 350.0, 0.0) / 180.0) * (solar_f107 / 150.0) * 0.35
                sigma_km = round(min(3.5, (0.22 + 0.03 * tca_hours) * drag_scale), 3)

                X[idx] = [
                    c["miss_km"],
                    c["rel_v"],
                    tca_hours,
                    combined_size_m,
                    alt_km,
                    sigma_km,
                    solar_f107,
                ]
                meta_rows.append(
                    {
                        "o1": o1,
                        "o2": o2,
                        "p_pos": p_pos,
                        "s_pos": s_pos,
                        "p_vel": p_vel,
                        "s_vel": s_vel,
                        "alt_km": alt_km,
                        "tca_hours": tca_hours,
                        "combined_size_m": combined_size_m,
                        "sigma_km": sigma_km,
                        "t_s": c["t_s"],
                        "miss_km": c["miss_km"],
                        "rel_v": c["rel_v"],
                    }
                )

            probs, pcs, shap_lists = conjunction_risk_model.predict_batch(X)
            for idx, m in enumerate(meta_rows):
                pc = float(pcs[idx])
                ml_score = round(float(probs[idx]) * 100.0, 1)
                miss_km = float(m["miss_km"])
                sev = classify_severity(pc, miss_km)
                tca_dt = start_dt + timedelta(seconds=float(m["t_s"]))
                eid = f"CONJ-{m['o1'].norad_id}-{m['o2'].norad_id}-{int(m['t_s'])}"
                sig = m["sigma_km"]

                ev = ConjunctionEvent(
                    id=eid,
                    primary_id=m["o1"].id,
                    primary_name=m["o1"].name,
                    secondary_id=m["o2"].id,
                    secondary_name=m["o2"].name,
                    tca_utc=tca_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    tca_hours=round(m["tca_hours"], 2),
                    miss_distance_km=round(miss_km, 3),
                    relative_velocity_kms=round(m["rel_v"], 3),
                    altitude_km=round(m["alt_km"], 2),
                    combined_size_m=round(m["combined_size_m"], 2),
                    orbital_uncertainty_km=sig,
                    solar_activity_index=solar_f107,
                    collision_probability=float(f"{pc:.4e}"),
                    ml_risk_score=ml_score,
                    severity=sev,
                    primary_eci_km=(
                        round(float(m["p_pos"][0]), 3),
                        round(float(m["p_pos"][1]), 3),
                        round(float(m["p_pos"][2]), 3),
                    ),
                    secondary_eci_km=(
                        round(float(m["s_pos"][0]), 3),
                        round(float(m["s_pos"][1]), 3),
                        round(float(m["s_pos"][2]), 3),
                    ),
                    primary_vel_kms=(
                        round(float(m["p_vel"][0]), 4),
                        round(float(m["p_vel"][1]), 4),
                        round(float(m["p_vel"][2]), 4),
                    ),
                    secondary_vel_kms=(
                        round(float(m["s_vel"][0]), 4),
                        round(float(m["s_vel"][1]), 4),
                        round(float(m["s_vel"][2]), 4),
                    ),
                    # Along-track covariance is typically 3x radial and 2x cross-track
                    primary_cov_radii_km=(
                        round(sig * 0.45, 3),
                        round(sig * 1.35, 3),
                        round(sig * 0.65, 3),
                    ),
                    secondary_cov_radii_km=(
                        round(sig * 0.55, 3),
                        round(sig * 1.65, 3),
                        round(sig * 0.75, 3),
                    ),
                    shap_explanation=[ShapFeatureContribution(**item) for item in shap_lists[idx]],
                )
                events.append(ev)
                self._event_by_id[eid] = ev

        events.sort(key=lambda e: (e.collision_probability, -e.miss_distance_km), reverse=True)
        events = events[:60]

        resp = ConjunctionListResponse(
            window_hours=window_hours,
            threshold_km=threshold_km,
            generated_at_utc=datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            total_events=len(events),
            events=events,
        )
        self._cache[key] = resp
        if len(self._cache) > 24:
            self._cache.popitem(last=False)
        return resp

    def run_monte_carlo(self, req: MonteCarloRequest) -> MonteCarloResponse:
        ev = self.get_event(req.conjunction_id) if req.conjunction_id else None
        miss_km = req.miss_distance_km if req.miss_distance_km is not None else (ev.miss_distance_km if ev else 2.2)
        rel_v = req.relative_velocity_kms if req.relative_velocity_kms is not None else (ev.relative_velocity_kms if ev else 10.4)
        size_m = req.combined_size_m if req.combined_size_m is not None else (ev.combined_size_m if ev else 4.5)
        sigma_km = req.orbital_uncertainty_km if req.orbital_uncertainty_km is not None else (ev.orbital_uncertainty_km if ev else 0.75)

        rng = np.random.default_rng(abs(hash(req.conjunction_id or f"{miss_km:.3f}")) % (2**31))
        n = req.samples

        # Anisotropic 3D relative covariance perturbation in encounter frame
        # x = radial/miss plane, y = along-track, z = cross-track
        dx = miss_km + rng.normal(0.0, sigma_km * 0.55, n)
        dy = rng.normal(0.0, sigma_km * 1.45, n)
        dz = rng.normal(0.0, sigma_km * 0.68, n)
        dv_factor = rng.normal(1.0, 0.03, n)
        rel_speed = np.maximum(0.2, rel_v * dv_factor)

        # Closest-approach miss distance under perturbed encounter vectors
        d_samples = np.sqrt(dx**2 + dz**2 + (dy * 0.25) ** 2)

        # Operational collision screening kernel (hard-body radius + encounter covariance kernel)
        hb_km = max(0.004, size_m / 1000.0)
        kernel_sigma = max(0.06, sigma_km * 0.42)
        per_sample_pc = np.clip(
            (hb_km / kernel_sigma) ** 2
            * np.exp(-0.5 * (d_samples / kernel_sigma) ** 2)
            * (rel_speed / 9.5)
            * 18.0,
            1e-7,
            0.5,
        )

        prob_mean = float(np.mean(per_sample_pc))
        # Bootstrap 95% confidence interval on probability mean
        boot_idx = rng.integers(0, n, size=(250, n))
        boot_means = np.mean(per_sample_pc[boot_idx], axis=1)
        ci_low = float(np.percentile(boot_means, 2.5))
        ci_high = float(np.percentile(boot_means, 97.5))

        counts, edges = np.histogram(d_samples, bins=18)
        bins = [
            HistogramBin(
                bin_start_km=round(float(edges[k]), 3),
                bin_end_km=round(float(edges[k + 1]), 3),
                count=int(counts[k]),
                density=round(float(counts[k] / n), 4),
            )
            for k in range(len(counts))
        ]

        stmt = (
            f"P(collision) = {prob_mean:.2e} "
            f"(95% CI {ci_low:.2e} to {ci_high:.2e}) across {n:,} perturbed vectors"
        )
        return MonteCarloResponse(
            conjunction_id=req.conjunction_id,
            samples=n,
            mean_miss_km=round(float(np.mean(d_samples)), 3),
            std_miss_km=round(float(np.std(d_samples)), 3),
            p5_miss_km=round(float(np.percentile(d_samples, 5)), 3),
            p50_miss_km=round(float(np.percentile(d_samples, 50)), 3),
            p95_miss_km=round(float(np.percentile(d_samples, 95)), 3),
            probability_mean=float(f"{prob_mean:.4e}"),
            ci_95_low=float(f"{ci_low:.4e}"),
            ci_95_high=float(f"{ci_high:.4e}"),
            confidence_statement=stmt,
            histogram=bins,
        )


conjunction_service = ConjunctionService()
