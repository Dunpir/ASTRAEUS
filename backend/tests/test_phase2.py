"""Phase 2 backend tests: conjunction screening, GBDT + SHAP, Monte Carlo, and WebSocket."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_conjunctions_ml_montecarlo_and_ws() -> None:
    with TestClient(app) as client:
        # 1. Model card metrics
        card_res = client.get("/api/conjunctions/model-card")
        assert card_res.status_code == 200
        card = card_res.json()
        assert card["roc_auc"] >= 0.85
        assert card["precision"] >= 0.70
        assert card["recall"] >= 0.70

        # 2. Conjunction screening
        conj_res = client.get("/api/conjunctions?window=12&threshold=10")
        assert conj_res.status_code == 200
        conj_data = conj_res.json()
        print(f"Found {conj_data['total_events']} conjunctions < 10km in 12h")
        assert conj_data["total_events"] >= 1
        top_ev = conj_data["events"][0]
        assert top_ev["miss_distance_km"] <= 10.0
        assert len(top_ev["shap_explanation"]) == 7

        # 3. Monte Carlo
        mc_res = client.post(
            "/api/montecarlo",
            json={"conjunction_id": top_ev["id"], "samples": 1500},
        )
        assert mc_res.status_code == 200
        mc = mc_res.json()
        assert mc["samples"] == 1500
        assert len(mc["histogram"]) == 18
        assert "95% CI" in mc["confidence_statement"]
        assert mc["ci_95_low"] <= mc["probability_mean"] <= mc["ci_95_high"]

        # 4. WebSocket live alerts
        with client.websocket_connect("/ws/alerts?window=12&threshold=10") as ws_conn:
            msg = ws_conn.receive_json()
            assert msg["type"] == "snapshot"
            assert msg["total_events"] == conj_data["total_events"]
            assert len(msg["events"]) >= 1
