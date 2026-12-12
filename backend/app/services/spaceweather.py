"""Space weather timeline (F10.7, Kp) and thermospheric drag orbit decay service."""
from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

from app.models.schemas import OrbitDecayPoint, SpaceWeatherPoint, SpaceWeatherResponse
from app.services.catalog import CatalogService


class SpaceWeatherService:
    """Models solar flux, geomagnetic storms, and orbital altitude decay."""

    def get_forecast(
        self,
        catalog: CatalogService,
        satellite_id: str = "SAT-25544",
        storm_mode: bool = True,
    ) -> SpaceWeatherResponse:
        sat = catalog.by_id.get(satellite_id) or catalog.objects[0]
        base_dt = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)

        timeline: list[SpaceWeatherPoint] = []
        peak_kp = 0.0
        peak_f107 = 0.0

        # 7 days at 6-hour resolution (29 points)
        for idx in range(29):
            day_off = idx * 0.25
            dt = base_dt + timedelta(hours=idx * 6)
            # Simulated CME/flare peaking around Day 2.5 - 3.5 when storm_mode is active
            flare_pulse = math.exp(-((day_off - 2.75) / 0.65) ** 2) if storm_mode else 0.0
            f107 = round(128.0 + 18.0 * math.sin(day_off * 0.9) + 125.0 * flare_pulse, 1)
            kp = round(min(9.0, max(1.0, 2.3 + 0.9 * math.cos(day_off * 1.4) + 5.6 * flare_pulse)), 2)
            peak_kp = max(peak_kp, kp)
            peak_f107 = max(peak_f107, f107)
            timeline.append(
                SpaceWeatherPoint(
                    day_offset=day_off,
                    timestamp_utc=dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    f107=f107,
                    kp_index=kp,
                    storm_active=kp >= 5.5,
                )
            )

        storm_alert = peak_kp >= 5.5
        risk_mult = round(1.0 + max(0.0, (peak_kp - 3.0) * 0.14) + max(0.0, (peak_f107 - 130.0) / 280.0), 2)

        # 30-day orbit decay comparison (nominal vs storm)
        alt0 = sat.altitude_km
        # Scale atmospheric drag strongly below 600 km
        base_decay_per_day = 0.085 * math.exp(-max(0.0, alt0 - 380.0) / 85.0)
        decay: list[OrbitDecayPoint] = []
        nom_alt = alt0
        storm_alt = alt0
        for day in range(31):
            decay.append(
                OrbitDecayPoint(
                    day=day,
                    nominal_alt_km=round(nom_alt, 3),
                    storm_alt_km=round(storm_alt, 3),
                )
            )
            storm_boost = 1.0 + (2.6 * math.exp(-((day - 4.0) / 3.2) ** 2) if storm_mode else 0.15)
            nom_alt = max(180.0, nom_alt - base_decay_per_day)
            storm_alt = max(180.0, storm_alt - base_decay_per_day * storm_boost)

        summary = (
            f"G4 Geomagnetic Storm Watch: Kp peaking at {peak_kp:.1f}, F10.7 at {peak_f107:.0f} sfu. "
            f"Thermospheric expansion increases LEO drag & covariance uncertainty by {risk_mult:.2f}x."
            if storm_alert
            else f"Quiet Solar Conditions: Peak Kp {peak_kp:.1f}, F10.7 {peak_f107:.0f} sfu."
        )

        return SpaceWeatherResponse(
            storm_alert=storm_alert,
            storm_summary=summary,
            peak_kp=round(peak_kp, 2),
            peak_f107=round(peak_f107, 1),
            risk_multiplier=risk_mult,
            satellite_name=sat.name,
            timeline=timeline,
            orbit_decay=decay,
        )


space_weather_service = SpaceWeatherService()
