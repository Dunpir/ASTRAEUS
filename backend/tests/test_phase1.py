"""Phase 1 backend verification tests: catalog loading and SGP4 propagation."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_catalog_and_propagation() -> None:
    with TestClient(app) as client:
        health_res = client.get("/health")
        assert health_res.status_code == 200
        health_data = health_res.json()
        assert health_data["status"] == "ok"
        assert health_data["objects_loaded"] >= 3140

        cat_res = client.get("/api/objects")
        assert cat_res.status_code == 200
        cat_data = cat_res.json()
        assert cat_data["satellites_count"] >= 140
        assert cat_data["debris_count"] == 3000
        names = {obj["name"] for obj in cat_data["objects"]}
        assert "ISS (ZARYA)" in names
        assert "HST (HUBBLE)" in names

        # Full track propagation for ISS
        prop_res = client.post(
            "/api/propagate",
            json={
                "object_ids": ["SAT-25544"],
                "start_utc": "2026-12-15T12:00:00Z",
                "duration_minutes": 90.0,
                "step_seconds": 300.0,
                "compact": False,
            },
        )
        assert prop_res.status_code == 200
        prop_data = prop_res.json()
        assert len(prop_data["tracks"]) == 1
        samples = prop_data["tracks"][0]["samples"]
        assert len(samples) == 19
        for s in samples:
            assert 350.0 < s["alt_km"] < 480.0
            assert -90.0 <= s["lat_deg"] <= 90.0

        # Compact batch propagation for all 3,156+ objects
        compact_res = client.post(
            "/api/propagate",
            json={
                "start_utc": "2026-12-15T12:00:00Z",
                "duration_minutes": 30.0,
                "step_seconds": 300.0,
                "compact": True,
            },
        )
        assert compact_res.status_code == 200
        compact_data = compact_res.json()
        assert len(compact_data["tracks"]) >= 3140
        assert len(compact_data["tracks"][0]["eci_flat"]) == 7 * 3


def test_live_tle_sync_offline_fallback(monkeypatch: object) -> None:
    import httpx

    def _raise(*args: object, **kwargs: object) -> None:
        raise httpx.ConnectError("offline test")

    monkeypatch.setattr(httpx.Client, "get", _raise)  # type: ignore[attr-defined]
    with TestClient(app) as client:
        res = client.post("/api/objects/sync-tle")
        assert res.status_code == 200
        payload = res.json()
        assert payload["synced"] is False
        assert payload["updated_count"] == 0
        assert "Offline fallback" in payload["reason"]
