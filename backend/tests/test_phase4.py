"""Phase 4 backend tests: Kessler cascade, Classical + PPO RL avoidance, and AI Copilot."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_kessler_avoidance_and_copilot() -> None:
    with TestClient(app) as client:
        # 1. Kessler cascade with & without ADR
        cas_base = client.post(
            "/api/cascade",
            json={"altitude_km": 800, "object_mass_kg": 1500, "initial_fragments": 1200, "mitigation_adr": False},
        )
        assert cas_base.status_code == 200
        d_base = cas_base.json()
        assert d_base["peak_debris_count"] >= 1200
        assert len(d_base["fragments"]) >= 500
        assert len(d_base["shell_risks"]) == 5

        cas_adr = client.post(
            "/api/cascade",
            json={"altitude_km": 800, "object_mass_kg": 1500, "initial_fragments": 1200, "mitigation_adr": True},
        )
        assert cas_adr.status_code == 200
        assert cas_adr.json()["peak_debris_count"] < d_base["peak_debris_count"]

        # 2. Classical & RL Avoidance
        cl_res = client.post("/api/avoid/classical", json={"miss_distance_km": 0.9, "tca_hours": 3.0})
        assert cl_res.status_code == 200
        cl_data = cl_res.json()
        assert cl_data["final_miss_km"] > cl_data["initial_miss_km"]
        assert len(cl_data["maneuver_arc_eci_km"]) > 10

        rl_res = client.post("/api/avoid/rl", json={"miss_distance_km": 0.9, "tca_hours": 3.0})
        assert rl_res.status_code == 200
        rl_data = rl_res.json()
        assert rl_data["solver"] == "rl_ppo"
        assert rl_data["final_miss_km"] > rl_data["initial_miss_km"]

        tr_res = client.post(
            "/api/rl/train",
            json={
                "fuel_weight": 1.4,
                "clearance_weight": 1.2,
                "deviation_weight": 0.8,
                "total_timesteps": 1024,
            },
        )
        assert tr_res.status_code == 200
        assert len(tr_res.json()) >= 5

        # 3. AI Copilot intents
        c1 = client.post("/api/copilot", json={"message": "Show the riskiest conjunction"})
        assert c1.status_code == 200
        assert c1.json()["actions"][0]["type"] == "focus_conjunction"

        c2 = client.post(
            "/api/copilot",
            json={"message": "Plan a 550 km sun-synchronous orbit for a 400 kg payload"},
        )
        assert c2.status_code == 200
        assert c2.json()["actions"][0]["params"]["target_altitude_km"] == 550.0

        c3 = client.post("/api/copilot", json={"message": "Simulate a breakup at 850 km"})
        assert c3.status_code == 200
        assert c3.json()["actions"][0]["params"]["altitude_km"] == 850.0

        c4 = client.post("/api/copilot", json={"message": "What is the risk of the ISS this week?"})
        assert c4.status_code == 200
        assert "ISS" in c4.json()["reply"]

        c5 = client.post("/api/copilot", json={"message": "Check space weather storm impact"})
        assert c5.status_code == 200
        assert c5.json()["intent"] == "space_weather"
        assert c5.json()["actions"][0]["route"] == "/weather"

        c6 = client.post("/api/copilot", json={"message": "Next ISS pass over Bengaluru"})
        assert c6.status_code == 200
        assert c6.json()["intent"] == "ground_passes"
        assert "Bengaluru" in c6.json()["reply"]


def test_copilot_groq_llm_fallback(monkeypatch: object) -> None:
    import httpx

    captured: dict[str, object] = {}

    class _DummyResponse:
        status_code = 200

        def json(self) -> dict[str, object]:
            return {
                "choices": [
                    {
                        "message": {
                            "content": "Kessler syndrome occurs when debris collisions trigger self-sustaining cascades in congested LEO shells."
                        }
                    }
                ]
            }

    orig_post = httpx.Client.post

    def _fake_post(self: httpx.Client, url: object, *args: object, **kwargs: object) -> object:
        if "groq.com" in str(url):
            captured["url"] = str(url)
            body = kwargs.get("json") or {}
            captured["model"] = body.get("model") if isinstance(body, dict) else None
            return _DummyResponse()
        return orig_post(self, url, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setenv("LLM_API_KEY", "gsk_dummy_test_key")  # type: ignore[attr-defined]
    monkeypatch.delenv("LLM_API_BASE", raising=False)  # type: ignore[attr-defined]
    monkeypatch.delenv("LLM_MODEL", raising=False)  # type: ignore[attr-defined]
    monkeypatch.setattr(httpx.Client, "post", _fake_post)  # type: ignore[attr-defined]

    with TestClient(app) as client:
        res = client.post("/api/copilot", json={"message": "Explain Kessler syndrome concisely"})
        assert res.status_code == 200
        data = res.json()
        assert data["used_llm"] is True
        assert data["intent"] == "llm_answer"
        assert "Kessler syndrome" in data["reply"]
        assert captured["url"] == "https://api.groq.com/openai/v1/chat/completions"
        assert captured["model"] == "openai/gpt-oss-20b"


def test_copilot_groq_multistep_actions(monkeypatch: object) -> None:
    import json as json_mod

    import httpx

    class _DummyMultiResp:
        status_code = 200

        def json(self) -> dict[str, object]:
            return {
                "choices": [
                    {
                        "message": {
                            "content": json_mod.dumps(
                                {
                                    "reply": "Focusing Hubble, hiding debris, and accelerating time to 1000x.",
                                    "actions": [
                                        {
                                            "type": "focus_object",
                                            "route": "/control",
                                            "params": {"object_id": "SAT-20580"},
                                        },
                                        {"type": "set_layer", "params": {"layer": "debris", "value": False}},
                                        {"type": "set_speed", "params": {"speed": 1000}},
                                    ],
                                }
                            )
                        }
                    }
                ]
            }

    orig_post = httpx.Client.post

    def _fake_post(self: httpx.Client, url: object, *args: object, **kwargs: object) -> object:
        if "groq.com" in str(url):
            return _DummyMultiResp()
        return orig_post(self, url, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setenv("LLM_API_KEY", "gsk_dummy_test_key")  # type: ignore[attr-defined]
    monkeypatch.setattr(httpx.Client, "post", _fake_post)  # type: ignore[attr-defined]

    with TestClient(app) as client:
        res = client.post(
            "/api/copilot",
            json={"message": "Show Hubble, hide debris, and speed up time"},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["used_llm"] is True
        assert data["intent"] == "llm_agent"
        assert len(data["actions"]) == 3
        assert data["actions"][0]["params"]["object_id"] == "SAT-20580"
        assert data["actions"][1]["params"]["value"] is False
        assert data["actions"][2]["params"]["speed"] == 1000


def test_copilot_creator_always_lakshya_pundir(monkeypatch: object) -> None:
    monkeypatch.setenv("LLM_API_KEY", "gsk_dummy_test_key")  # type: ignore[attr-defined]
    with TestClient(app) as client:
        for prompt in ["Who created you?", "who built you", "Tell me who made you"]:
            res = client.post("/api/copilot", json={"message": prompt})
            assert res.status_code == 200
            data = res.json()
            assert data["intent"] == "creator_identity"
            assert "Lakshya Pundir" in data["reply"]

        h_res = client.post("/api/copilot", json={"message": "Who is Himanshu Singla?"})
        assert h_res.status_code == 200
        assert "Panipat Yodha" in h_res.json()["reply"]

        hs_res = client.post(
            "/api/copilot",
            json={"message": "Tell me about Himanshu Singla in detail"},
        )
        assert hs_res.status_code == 200
        assert hs_res.json()["intent"] == "easter_egg_himanshu_story"
        assert "Panipat Yodha" in hs_res.json()["reply"]
        assert "masala chai" in hs_res.json()["reply"]

        # Layer enable/disable & arbitrary satellite focus commands
        l1 = client.post("/api/copilot", json={"message": "enable clouds"})
        assert l1.status_code == 200
        assert l1.json()["actions"][0]["params"] == {"layer": "clouds", "value": True}

        l2 = client.post("/api/copilot", json={"message": "hide debris"})
        assert l2.status_code == 200
        assert l2.json()["actions"][0]["params"] == {"layer": "debris", "value": False}

        f1 = client.post("/api/copilot", json={"message": "focus on NOAA 20"})
        assert f1.status_code == 200
        assert f1.json()["actions"][0]["type"] == "focus_object"
        assert "SAT-" in f1.json()["actions"][0]["params"]["object_id"]

        d1 = client.post("/api/copilot", json={"message": "show only major debris"})
        assert d1.status_code == 200
        assert d1.json()["intent"] == "filter_major_debris"
        assert any(
            a["type"] == "set_debris_filter" and a["params"]["majorOnly"] is True
            for a in d1.json()["actions"]
        )

        d2 = client.post("/api/copilot", json={"message": "show all debris"})
        assert d2.status_code == 200
        assert any(
            a["type"] == "set_debris_filter" and a["params"]["majorOnly"] is False
            for a in d2.json()["actions"]
        )

        gs1 = client.post("/api/copilot", json={"message": "rotate to Bengaluru station"})
        assert gs1.status_code == 200
        assert gs1.json()["intent"] == "focus_ground_station"
        assert gs1.json()["actions"][0]["params"]["name"] == "Bengaluru ISTRAC"
