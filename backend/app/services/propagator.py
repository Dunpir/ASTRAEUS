"""Batched SGP4 propagation service with LRU caching and TEME->geodetic conversion."""
from __future__ import annotations

import math
from collections import OrderedDict
from datetime import UTC, datetime, timedelta

import numpy as np
from sgp4.api import SatrecArray, jday

from app.models.schemas import (
    CompactPropagateResponse,
    CompactPropagateTrack,
    ObjectTrack,
    PropagateResponse,
    StateSample,
)
from app.services.catalog import EARTH_RADIUS_KM, CatalogService

MAX_CACHE_ENTRIES = 64


def parse_utc(start_utc: str | None) -> datetime:
    if not start_utc:
        return datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
    cleaned = start_utc.strip().replace("Z", "+00:00")
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def gmst_rad(jd_ut1: np.ndarray) -> np.ndarray:
    """Compute Greenwich Mean Sidereal Time (radians) from Julian Date."""
    t_ut1 = (jd_ut1 - 2451545.0) / 36525.0
    gmst_sec = (
        67310.54841
        + (876600.0 * 3600.0 + 8640184.812866) * t_ut1
        + 0.093104 * (t_ut1**2)
        - 6.2e-6 * (t_ut1**3)
    )
    gmst_deg = (gmst_sec / 240.0) % 360.0
    return np.radians(gmst_deg)


def eci_to_geodetic_batch(r_eci: np.ndarray, jd_arr: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Convert ECI coordinates (N, T, 3) km to (lat_deg, lon_deg, alt_km)."""
    theta = gmst_rad(jd_arr)[None, :]  # (1, T)
    x = r_eci[..., 0]
    y = r_eci[..., 1]
    z = r_eci[..., 2]

    cos_t = np.cos(theta)
    sin_t = np.sin(theta)
    x_ecef = x * cos_t + y * sin_t
    y_ecef = -x * sin_t + y * cos_t

    r_xy = np.hypot(x_ecef, y_ecef)
    r_mag = np.sqrt(x_ecef**2 + y_ecef**2 + z**2)
    lat_deg = np.degrees(np.arctan2(z, np.maximum(r_xy, 1e-9)))
    lon_deg = np.degrees(np.arctan2(y_ecef, x_ecef))
    alt_km = r_mag - EARTH_RADIUS_KM
    return lat_deg, lon_deg, alt_km


class PropagationService:
    """Vectorized SGP4 propagation with bounded LRU result caching."""

    def __init__(self) -> None:
        self._cache: OrderedDict[tuple, PropagateResponse | CompactPropagateResponse] = OrderedDict()

    def clear_cache(self) -> None:
        self._cache.clear()

    def propagate(
        self,
        catalog: CatalogService,
        object_ids: list[str] | None,
        start_utc: str | None,
        duration_minutes: float,
        step_seconds: float,
        compact: bool = False,
    ) -> PropagateResponse | CompactPropagateResponse:
        start_dt = parse_utc(start_utc)
        # Round start time to nearest 30s bucket for effective cache hits
        bucket_ts = int(round(start_dt.timestamp() / 30.0) * 30)
        start_dt = datetime.fromtimestamp(bucket_ts, tz=UTC)
        start_iso = start_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        if object_ids:
            valid_ids = [oid for oid in object_ids if oid in catalog.index_by_id]
            indices = [catalog.index_by_id[oid] for oid in valid_ids]
            id_key: tuple[str, ...] | str = tuple(valid_ids)
        else:
            valid_ids = [obj.id for obj in catalog.objects]
            indices = list(range(len(catalog.objects)))
            id_key = "ALL"

        cache_key = (id_key, start_iso, round(duration_minutes, 2), round(step_seconds, 2), compact)
        if cache_key in self._cache:
            cached_resp = self._cache[cache_key]
            self._cache.move_to_end(cache_key)
            return cached_resp.model_copy(update={"cached": True})

        total_seconds = duration_minutes * 60.0
        n_steps = max(2, int(math.floor(total_seconds / step_seconds)) + 1)
        offsets_s = [i * step_seconds for i in range(n_steps)]

        jd_list = np.empty(n_steps, dtype=np.float64)
        fr_list = np.empty(n_steps, dtype=np.float64)
        timestamps: list[str] = []
        for idx, off in enumerate(offsets_s):
            dt = start_dt + timedelta(seconds=off)
            jd, fr = jday(
                dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second + dt.microsecond / 1e6
            )
            jd_list[idx] = jd
            fr_list[idx] = fr
            timestamps.append(dt.strftime("%Y-%m-%dT%H:%M:%SZ"))

        if not indices:
            if compact:
                return CompactPropagateResponse(
                    start_utc=start_iso,
                    step_seconds=step_seconds,
                    duration_minutes=duration_minutes,
                    timestamps_offset_s=offsets_s,
                    tracks=[],
                )
            return PropagateResponse(
                start_utc=start_iso,
                step_seconds=step_seconds,
                duration_minutes=duration_minutes,
                tracks=[],
            )

        if id_key == "ALL" and catalog.sat_array is not None:
            sat_arr = catalog.sat_array
        else:
            sat_arr = SatrecArray([catalog.satrecs[i] for i in indices])

        errors, r_eci, v_eci = sat_arr.sgp4(jd_list, fr_list)
        # Replace any rare SGP4 error sample with 0,0,0 fallback (avoid NaN propagation)
        invalid_mask = errors != 0
        if np.any(invalid_mask):
            r_eci = np.where(invalid_mask[..., None], 0.0, r_eci)
            v_eci = np.where(invalid_mask[..., None], 0.0, v_eci)

        if compact:
            # Round to 2 decimal places in km (10 meter accuracy, compact JSON)
            r_rounded = np.round(r_eci, 2)
            tracks_compact = [
                CompactPropagateTrack(
                    id=valid_ids[i],
                    eci_flat=r_rounded[i].reshape(-1).tolist(),
                )
                for i in range(len(valid_ids))
            ]
            result: PropagateResponse | CompactPropagateResponse = CompactPropagateResponse(
                start_utc=start_iso,
                step_seconds=step_seconds,
                duration_minutes=duration_minutes,
                timestamps_offset_s=offsets_s,
                cached=False,
                tracks=tracks_compact,
            )
        else:
            jd_total = jd_list + fr_list
            lats, lons, alts = eci_to_geodetic_batch(r_eci, jd_total)
            tracks_full: list[ObjectTrack] = []
            for i, oid in enumerate(valid_ids):
                samples = [
                    StateSample(
                        t_offset_s=offsets_s[t],
                        timestamp_utc=timestamps[t],
                        eci_km=(
                            round(float(r_eci[i, t, 0]), 3),
                            round(float(r_eci[i, t, 1]), 3),
                            round(float(r_eci[i, t, 2]), 3),
                        ),
                        vel_kms=(
                            round(float(v_eci[i, t, 0]), 4),
                            round(float(v_eci[i, t, 1]), 4),
                            round(float(v_eci[i, t, 2]), 4),
                        ),
                        lat_deg=round(float(lats[i, t]), 4),
                        lon_deg=round(float(lons[i, t]), 4),
                        alt_km=round(float(alts[i, t]), 2),
                    )
                    for t in range(n_steps)
                ]
                tracks_full.append(ObjectTrack(id=oid, samples=samples))
            result = PropagateResponse(
                start_utc=start_iso,
                step_seconds=step_seconds,
                duration_minutes=duration_minutes,
                cached=False,
                tracks=tracks_full,
            )

        self._cache[cache_key] = result
        if len(self._cache) > MAX_CACHE_ENTRIES:
            self._cache.popitem(last=False)
        return result


propagation_service = PropagationService()
