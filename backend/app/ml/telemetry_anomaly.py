"""Real-time spacecraft telemetry anomaly detection (IsolationForest + PyTorch Autoencoder)."""
from __future__ import annotations

import math
from datetime import UTC, datetime

import numpy as np
import torch
import torch.nn as nn
from sklearn.ensemble import IsolationForest

from app.models.schemas import FaultType, TelemetrySample

FAULT_DIAGNOSIS: dict[FaultType, str] = {
    "none": "Nominal spacecraft bus telemetry across all 5 channels.",
    "battery_sag": "EPS Undervoltage: Possible cell imbalance or eclipse depth-of-discharge surge.",
    "thermal_runaway": "Thermal Loop Excursion: Radiator louver stall or battery exothermic heating.",
    "reaction_wheel_stiction": "ADCS Wheel Friction: Elevated wheel RPM drag and attitude pointing jitter.",
    "solar_array_degradation": "Power Array Drop: Partial string shading or micrometeoroid cell damage.",
}


class _TelemetryAutoencoder(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(5, 3),
            nn.Tanh(),
            nn.Linear(3, 5),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class TelemetryAnomalyService:
    """Trains IsolationForest + PyTorch Autoencoder on nominal telemetry & scores live stream."""

    def __init__(self) -> None:
        self.active_fault: FaultType = "none"
        self.seq = 0
        self._rng = np.random.default_rng(77)
        self._iso: IsolationForest | None = None
        self._ae: _TelemetryAutoencoder | None = None
        self._mean = np.array([28.2, 22.0, 0.08, 14.5, 2400.0], dtype=np.float32)
        self._std = np.array([0.45, 2.5, 0.03, 1.2, 180.0], dtype=np.float32)

    def ensure_trained(self) -> None:
        if self._iso is not None and self._ae is not None:
            return

        rng = np.random.default_rng(99)
        n = 1200
        t = np.linspace(0, 40 * math.pi, n)
        nom = np.column_stack(
            [
                28.2 + 0.35 * np.sin(t) + rng.normal(0, 0.12, n),
                22.0 + 2.2 * np.cos(t * 0.5) + rng.normal(0, 0.6, n),
                0.08 + 0.02 * np.sin(t * 1.3) + rng.normal(0, 0.015, n),
                14.5 + 1.1 * np.sin(t) + rng.normal(0, 0.3, n),
                2400.0 + 140.0 * np.cos(t * 0.7) + rng.normal(0, 45.0, n),
            ]
        ).astype(np.float32)

        self._mean = nom.mean(axis=0)
        self._std = np.maximum(nom.std(axis=0), 1e-4)
        normed = (nom - self._mean) / self._std

        iso = IsolationForest(contamination=0.02, random_state=42, n_estimators=80)
        iso.fit(normed)
        self._iso = iso

        torch.manual_seed(42)
        ae = _TelemetryAutoencoder()
        opt = torch.optim.Adam(ae.parameters(), lr=0.03)
        x_tensor = torch.from_numpy(normed)
        for _ in range(90):
            opt.zero_grad()
            recon = ae(x_tensor)
            loss = torch.mean((recon - x_tensor) ** 2)
            loss.backward()
            opt.step()
        ae.eval()
        self._ae = ae

    def set_fault(self, fault_type: FaultType) -> None:
        self.active_fault = fault_type

    def next_sample(self) -> TelemetrySample:
        self.ensure_trained()
        assert self._iso is not None and self._ae is not None

        self.seq += 1
        phase = self.seq * 0.35
        bat = 28.2 + 0.35 * math.sin(phase) + float(self._rng.normal(0, 0.1))
        temp = 22.0 + 2.1 * math.cos(phase * 0.5) + float(self._rng.normal(0, 0.5))
        att = max(0.01, 0.08 + 0.02 * math.sin(phase * 1.3) + float(self._rng.normal(0, 0.012)))
        sol = 14.5 + 1.0 * math.sin(phase) + float(self._rng.normal(0, 0.25))
        wheel = 2400.0 + 130.0 * math.cos(phase * 0.7) + float(self._rng.normal(0, 35.0))

        # Inject active fault signatures
        if self.active_fault == "battery_sag":
            bat -= 4.8 + float(self._rng.uniform(0.2, 1.1))
            temp += 8.5
        elif self.active_fault == "thermal_runaway":
            temp += 31.0 + float(self._rng.uniform(1.0, 5.0))
            bat -= 1.2
        elif self.active_fault == "reaction_wheel_stiction":
            wheel += 1650.0 + float(self._rng.uniform(100, 350))
            att += 1.45 + float(self._rng.uniform(0.1, 0.4))
        elif self.active_fault == "solar_array_degradation":
            sol -= 8.4 + float(self._rng.uniform(0.3, 1.2))
            bat -= 1.8

        vec = np.array([[bat, temp, att, sol, wheel]], dtype=np.float32)
        normed = (vec - self._mean) / self._std

        # IsolationForest decision_function: positive = inlier, negative = outlier
        iso_raw = float(self._iso.decision_function(normed)[0])
        iso_risk = float(np.clip((0.15 - iso_raw) * 240.0, 0.0, 100.0))

        with torch.no_grad():
            xt = torch.from_numpy(normed)
            recon = self._ae(xt)
            mse = float(torch.mean((recon - xt) ** 2).item())

        ae_risk = float(np.clip(mse * 18.0, 0.0, 100.0))
        combined = round(min(100.0, 0.55 * iso_risk + 0.45 * ae_risk), 1)
        is_anom = combined >= 55.0 or self.active_fault != "none"

        return TelemetrySample(
            seq=self.seq,
            timestamp_utc=datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            battery_v=round(bat, 2),
            temp_c=round(temp, 2),
            attitude_err_deg=round(att, 3),
            solar_current_a=round(sol, 2),
            wheel_rpm=round(wheel, 1),
            isolation_score=round(iso_risk, 1),
            autoencoder_mse=round(mse, 4),
            anomaly_score=combined,
            is_anomaly=is_anom,
            active_fault=self.active_fault,
            diagnosis=FAULT_DIAGNOSIS[self.active_fault]
            if is_anom
            else FAULT_DIAGNOSIS["none"],
        )


telemetry_service = TelemetryAnomalyService()
