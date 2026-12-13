"""Ground station pass predictor (AOS/LOS, elevation, azimuth polar sky plot)."""
from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

import numpy as np
from sgp4.api import jday

from app.models.schemas import PassesRequest, PassesResponse, PassWindow, SkyPoint
from app.services.catalog import EARTH_RADIUS_KM, CatalogService
from app.services.propagator import gmst_rad


class GroundPassService:
    """Computes satellite visibility passes over any Earth ground station."""

    def predict_passes(self, req: PassesRequest, catalog: CatalogService) -> PassesResponse:
        idx = catalog.index_by_id.get(req.satellite_id)
        if idx is None:
            idx = 0
        sat_obj = catalog.objects[idx]
        satrec = catalog.satrecs[idx]

        start_dt = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
        step_s = 30.0
        n_steps = int((req.hours * 3600.0) / step_s) + 1

        jd_arr = np.empty(n_steps, dtype=np.float64)
        fr_arr = np.empty(n_steps, dtype=np.float64)
        dts: list[datetime] = []
        for k in range(n_steps):
            dt = start_dt + timedelta(seconds=k * step_s)
            dts.append(dt)
            jd_arr[k], fr_arr[k] = jday(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second)

        errors, r_eci, _ = satrec.sgp4_array(jd_arr, fr_arr)
        theta = gmst_rad(jd_arr + fr_arr)
        cos_t, sin_t = np.cos(theta), np.sin(theta)

        x_ecef = r_eci[:, 0] * cos_t + r_eci[:, 1] * sin_t
        y_ecef = -r_eci[:, 0] * sin_t + r_eci[:, 1] * cos_t
        z_ecef = r_eci[:, 2]

        lat = math.radians(req.lat_deg)
        lon = math.radians(req.lon_deg)
        gs_x = EARTH_RADIUS_KM * math.cos(lat) * math.cos(lon)
        gs_y = EARTH_RADIUS_KM * math.cos(lat) * math.sin(lon)
        gs_z = EARTH_RADIUS_KM * math.sin(lat)

        dx = x_ecef - gs_x
        dy = y_ecef - gs_y
        dz = z_ecef - gs_z

        sin_lat, cos_lat = math.sin(lat), math.cos(lat)
        sin_lon, cos_lon = math.sin(lon), math.cos(lon)

        # Topocentric East-North-Up (ENU)
        east = -sin_lon * dx + cos_lon * dy
        north = -sin_lat * cos_lon * dx - sin_lat * sin_lon * dy + cos_lat * dz
        up = cos_lat * cos_lon * dx + cos_lat * sin_lon * dy + sin_lat * dz

        rng = np.sqrt(east**2 + north**2 + up**2)
        elev_deg = np.degrees(np.arcsin(np.clip(up / np.maximum(rng, 1e-6), -1.0, 1.0)))
        az_deg = (np.degrees(np.arctan2(east, north)) + 360.0) % 360.0

        passes: list[PassWindow] = []
        in_pass = False
        start_k = 0

        for k in range(n_steps):
            visible = errors[k] == 0 and elev_deg[k] >= req.min_elevation_deg
            if visible and not in_pass:
                in_pass = True
                start_k = k
            elif not visible and in_pass:
                in_pass = False
                passes.append(self._build_pass(dts, az_deg, elev_deg, start_k, k - 1))
        if in_pass:
            passes.append(self._build_pass(dts, az_deg, elev_deg, start_k, n_steps - 1))

        return PassesResponse(
            satellite_id=sat_obj.id,
            satellite_name=sat_obj.name,
            station_name=req.station_name,
            lat_deg=round(req.lat_deg, 4),
            lon_deg=round(req.lon_deg, 4),
            passes=passes[:25],
        )

    def _build_pass(
        self,
        dts: list[datetime],
        az_deg: np.ndarray,
        elev_deg: np.ndarray,
        s_idx: int,
        e_idx: int,
    ) -> PassWindow:
        aos = dts[s_idx]
        los = dts[e_idx]
        dur_min = max(0.5, (los - aos).total_seconds() / 60.0)
        max_el = float(np.max(elev_deg[s_idx : e_idx + 1]))
        stride = max(1, (e_idx - s_idx + 1) // 24)
        track = [
            SkyPoint(
                azimuth_deg=round(float(az_deg[k]), 1),
                elevation_deg=round(float(elev_deg[k]), 1),
            )
            for k in range(s_idx, e_idx + 1, stride)
        ]
        if track[-1].azimuth_deg != round(float(az_deg[e_idx]), 1):
            track.append(
                SkyPoint(
                    azimuth_deg=round(float(az_deg[e_idx]), 1),
                    elevation_deg=round(float(elev_deg[e_idx]), 1),
                )
            )
        return PassWindow(
            aos_utc=aos.strftime("%Y-%m-%dT%H:%M:%SZ"),
            los_utc=los.strftime("%Y-%m-%dT%H:%M:%SZ"),
            max_elevation_deg=round(max_el, 1),
            duration_min=round(dur_min, 1),
            sky_track=track,
        )


ground_pass_service = GroundPassService()
