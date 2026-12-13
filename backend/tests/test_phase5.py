"""Phase 5 backend tests: space weather, constellation, ground passes, and telemetry anomaly detection."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_phase5_advanced_modules() -> None:
    with TestClient(app) as client:
        # 1. Space Weather
        sw = client.get("/api/spaceweather?satellite_id=SAT-25544&storm_mode=true")
        assert sw.status_code == 200
        sw_data = sw.json()
        assert sw_data["storm_alert"] is True
        assert sw_data["peak_kp"] >= 6.0
        assert len(sw_data["orbit_decay"]) == 31

        # 2. Constellation Designer
        con = client.post(
            "/api/constellation",
            json={
                "pattern_type": "delta",
                "total_sats": 24,
                "planes": 4,
                "phasing_f": 1,
                "altitude_km": 620.0,
                "inclination_deg": 55.0,
            },
        )
        assert con.status_code == 200
        con_data = con.json()
        assert len(con_data["satellites"]) == 24
        assert len(con_data["plane_orbits"]) == 4
        assert len(con_data["isl_links"]) > 24

        # 3. Ground Passes
        pas = client.post(
            "/api/passes",
            json={
                "satellite_id": "SAT-25544",
                "station_name": "Goldstone DSN",
                "lat_deg": 35.4267,
                "lon_deg": -116.89,
                "min_elevation_deg": 10.0,
                "hours": 24.0,
            },
        )
        assert pas.status_code == 200
        pas_data = pas.json()
        assert len(pas_data["passes"]) >= 1
        assert pas_data["passes"][0]["max_elevation_deg"] >= 10.0

        # 4. Telemetry Anomaly Detection (Fault Injection + WebSocket Stream)
        client.post("/api/telemetry/fault", json={"fault_type": "none"})
        with client.websocket_connect("/api/telemetry/stream") as ws_conn:
            nom_sample = ws_conn.receive_json()
            assert nom_sample["active_fault"] == "none"
            assert nom_sample["is_anomaly"] is False

            client.post("/api/telemetry/fault", json={"fault_type": "battery_sag"})
            fault_sample = ws_conn.receive_json()
            assert fault_sample["active_fault"] == "battery_sag"
            assert fault_sample["is_anomaly"] is True
            assert fault_sample["anomaly_score"] >= 50.0

        client.post("/api/telemetry/fault", json={"fault_type": "none"})
