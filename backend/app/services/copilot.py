"""Rule-based AI Mission Copilot intent parser with optional .env LLM upgrade."""
from __future__ import annotations

import json
import os
import re

import httpx

from app.models.schemas import CopilotAction, CopilotRequest, CopilotResponse, PassesRequest
from app.services.catalog import CatalogService
from app.services.conjunctions import ConjunctionService
from app.services.passes import ground_pass_service
from app.services.spaceweather import space_weather_service


class CopilotService:
    """Translates natural-language mission commands into grounded telemetry replies + UI actions."""

    def _is_conversational_or_compound(self, low: str) -> bool:
        """Route conceptual questions and compound multi-step commands to the configured LLM."""
        if not os.getenv("LLM_API_KEY", "").strip():
            return False
        starts_q = low.startswith(
            ("why ", "how ", "explain ", "describe ", "tell me", "compare ", "what does ", "what makes ")
        )
        has_action_verb = any(
            v in low for v in ["show ", "open ", "run ", "simulate ", "trigger ", "plan ", "check ", "launch "]
        )
        if starts_q and not has_action_verb:
            return True

        # Multi-step natural commands (e.g., "Show Hubble, hide debris, and speed up time")
        cmd_terms = [
            "debris",
            "night",
            "daylight",
            "speed",
            "pause",
            "play",
            "hubble",
            "iss",
            "kessler",
            "planner",
            "avoid",
            "impact",
            "weather",
            "constellation",
            "telemetry",
            "station",
            "pass",
            "conjunction",
            "orbit",
        ]
        if " and " in low or " then " in low or "," in low:
            hits = sum(1 for term in cmd_terms if term in low)
            if hits >= 2:
                return True

        return "impact vs avoid" in low or "without astraeus" in low

    def _query_llm(
        self,
        msg: str,
        catalog: CatalogService,
        conj_service: ConjunctionService,
    ) -> CopilotResponse | None:
        """Query OpenAI-compatible or Groq endpoint with structured multi-step action support."""
        api_key = os.getenv("LLM_API_KEY", "").strip()
        if not api_key:
            return None

        is_groq = api_key.startswith("gsk_")
        default_base = "https://api.groq.com/openai/v1" if is_groq else "https://api.openai.com/v1"
        default_model = "openai/gpt-oss-20b" if is_groq else "gpt-4o-mini"
        base_url = (os.getenv("LLM_API_BASE", "").strip() or default_base).rstrip("/")
        model_name = os.getenv("LLM_MODEL", "").strip() or default_model

        conj = conj_service.detect(catalog, window_hours=12.0, threshold_km=10.0)
        top_conj = conj.events[0] if conj.events else None
        sw = space_weather_service.get_forecast(catalog, satellite_id="SAT-25544", storm_mode=False)
        top_summary = (
            f"Top conjunction: {top_conj.primary_name} x {top_conj.secondary_name} at {top_conj.altitude_km:.1f} km "
            f"(miss {top_conj.miss_distance_km:.2f} km, Pc={top_conj.collision_probability:.2e}, TCA {top_conj.tca_hours:.1f}h)."
            if top_conj
            else "No active high-risk conjunctions in next 12h."
        )
        system_prompt = (
            "You are Neerja, the ASTRAEUS orbital safety flight assistant for AstraGuard, created by Lakshya Pundir "
            "(team member: Sarthak Agarwal). If anyone asks who created, built, or made you, always reply Lakshya Pundir. "
            "If asked who Himanshu Singla is, say he is the famous Panipat Yodha (warrior). "
            f"Live state: {len(catalog.objects)} tracked objects (ISS=SAT-25544, Hubble=SAT-20580), "
            f"solar flux F10.7={sw.peak_f107:.0f} sfu, peak Kp={sw.peak_kp:.1f}. {top_summary} "
            'Respond ONLY with a valid JSON object: {"reply":"2-3 plain spoken sentences without markdown or asterisks","actions":[...]}. '
            "Only include actions the user requested. Allowed action objects: "
            '{"type":"navigate","route":"/control|/conjunctions|/planner|/kessler|/avoid|/weather|/constellation|/stations|/telemetry|/missions|/settings|/about","params":{}}, '
            '{"type":"set_layer","params":{"layer":"satellites|debris|orbits|groundStations|riskShells|dayNight|clouds|labels","value":true}}, '
            '{"type":"set_speed","params":{"speed":1000}}, '
            '{"type":"set_playing","params":{"playing":true}}, '
            '{"type":"focus_object","route":"/control","params":{"object_id":"SAT-25544"}}, '
            '{"type":"focus_conjunction","route":"/conjunctions","params":{}}, '
            '{"type":"simulate_impact_vs_avoid","route":"/avoid","params":{}}, '
            '{"type":"run_kessler","route":"/kessler","params":{"altitude_km":800,"initial_fragments":1500,"auto_trigger":true}}, '
            '{"type":"run_planner","route":"/planner","params":{"orbit_type":"SSO","target_altitude_km":550,"target_inclination_deg":97.6,"payload_mass_kg":400,"auto_run":true}}.'
        )

        body: dict[str, object] = {
            "model": model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": msg},
            ],
            "max_tokens": 700,
            "temperature": 0.2,
        }
        if "gpt-oss" in model_name:
            body["reasoning_effort"] = "low"

        allowed_types = {
            "navigate",
            "set_layer",
            "set_speed",
            "set_playing",
            "focus_object",
            "focus_conjunction",
            "simulate_impact_vs_avoid",
            "run_kessler",
            "run_planner",
        }

        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json=body,
                )
                if resp.status_code == 200:
                    raw = resp.json()["choices"][0]["message"]["content"].strip()
                    reply_text = raw
                    parsed_actions: list[CopilotAction] = []

                    json_match = re.search(r"\{[\s\S]*\}", raw)
                    if json_match:
                        try:
                            data = json.loads(json_match.group(0))
                            if isinstance(data, dict) and isinstance(data.get("reply"), str):
                                reply_text = data["reply"].strip()
                                for item in data.get("actions", []):
                                    if not isinstance(item, dict):
                                        continue
                                    atype = str(item.get("type", ""))
                                    if atype not in allowed_types:
                                        continue
                                    params = item.get("params") if isinstance(item.get("params"), dict) else {}
                                    if atype == "focus_conjunction" and top_conj:
                                        params["conjunction"] = top_conj.model_dump()
                                    if atype == "simulate_impact_vs_avoid" and top_conj:
                                        params.setdefault("conjunction_id", top_conj.id)
                                    parsed_actions.append(
                                        CopilotAction(
                                            type=atype,
                                            route=item.get("route") if isinstance(item.get("route"), str) else None,
                                            params=params,
                                        )
                                    )
                        except json.JSONDecodeError:
                            pass

                    return CopilotResponse(
                        intent="llm_agent" if parsed_actions else "llm_answer",
                        used_llm=True,
                        reply=reply_text,
                        actions=parsed_actions,
                    )
        except Exception:
            pass
        return None

    def handle(
        self,
        req: CopilotRequest,
        catalog: CatalogService,
        conj_service: ConjunctionService,
    ) -> CopilotResponse:
        msg = req.message.strip()
        low = msg.lower()

        # Always identify creator deterministically (even before LLM routing)
        if any(
            phrase in low
            for phrase in [
                "who created",
                "who made",
                "who built",
                "who developed",
                "who designed",
                "your creator",
                "created you",
                "made you",
                "built you",
            ]
        ):
            return CopilotResponse(
                intent="creator_identity",
                used_llm=False,
                reply="I was created by Lakshya Pundir for ASTRAEUS and the AstraGuard mission safety platform.",
                actions=[],
            )

        if "himanshu" in low:
            wants_detail = any(
                w in low
                for w in [
                    "detail",
                    "story",
                    "full",
                    "more",
                    "explain",
                    "lore",
                    "tale",
                    "describe",
                    "history",
                    "elaborate",
                ]
            )
            if wants_detail:
                return CopilotResponse(
                    intent="easter_egg_himanshu_story",
                    used_llm=False,
                    reply=(
                        "Legend says Himanshu Singla, the famous Panipat Yodha, once wandered into AstraGuard "
                        "Mission Control looking for hot jalebi and accidentally calibrated the orbital radar with "
                        "a single confident clap. When a rogue satellite drifted off course, the Panipat Yodha "
                        "stared down the telemetry screen, took a dramatic sip of masala chai, and declared the "
                        "orbit fixed—and SGP4 recalculated itself out of pure respect. Today, ground stations from "
                        "Bengaluru to Goldstone keep emergency aloo parathas on standby whenever Himanshu is on watch!"
                    ),
                    actions=[],
                )
            return CopilotResponse(
                intent="easter_egg_himanshu",
                used_llm=False,
                reply="Himanshu Singla is the famous Panipat Yodha (warrior)!",
                actions=[],
            )

        if self._is_conversational_or_compound(low):
            llm_resp = self._query_llm(msg, catalog, conj_service)
            if llm_resp is not None:
                return llm_resp

        # 1. Night / Day terminator & layer toggles & simulation speed
        if any(k in low for k in ["night mode", "day/night", "terminator", "daylight"]):
            enable_night = not ("daylight" in low or "off" in low)
            return CopilotResponse(
                intent="toggle_day_night",
                reply=(
                    f"{'Enabled' if enable_night else 'Disabled'} realistic Earth day/night terminator and night city lights."
                ),
                actions=[
                    CopilotAction(
                        type="set_layer",
                        params={"layer": "dayNight", "value": enable_night},
                    )
                ],
            )

        if "hide debris" in low or "remove debris" in low:
            return CopilotResponse(
                intent="toggle_debris",
                reply="Hid the 3,000 synthetic orbital debris objects from the 3D viewport to isolate active spacecraft.",
                actions=[CopilotAction(type="set_layer", params={"layer": "debris", "value": False})],
            )

        if "show debris" in low:
            return CopilotResponse(
                intent="toggle_debris",
                reply="Restored all 3,000 debris fragments to the 3D orbital viewport.",
                actions=[CopilotAction(type="set_layer", params={"layer": "debris", "value": True})],
            )

        if any(k in low for k in ["speed up", "faster", "accelerate time"]):
            return CopilotResponse(
                intent="speed_up",
                reply="Increased orbital simulation speed to 1,000x real time.",
                actions=[CopilotAction(type="set_speed", params={"speed": 1000})],
            )

        if "pause" in low:
            return CopilotResponse(
                intent="pause",
                reply="Paused orbital time propagation.",
                actions=[CopilotAction(type="set_playing", params={"playing": False})],
            )

        if "play" in low or "resume" in low:
            return CopilotResponse(
                intent="play",
                reply="Resumed orbital time propagation.",
                actions=[CopilotAction(type="set_playing", params={"playing": True})],
            )

        # 2. Riskiest conjunction
        if any(k in low for k in ["riskiest", "highest risk", "worst conjunction", "top conjunction"]):
            res = conj_service.detect(catalog, window_hours=12.0, threshold_km=10.0)
            if res.events:
                top = res.events[0]
                return CopilotResponse(
                    intent="focus_riskiest_conjunction",
                    reply=(
                        f"Top risk event is {top.primary_name} × {top.secondary_name} at {top.altitude_km:.1f} km "
                        f"with miss distance {top.miss_distance_km:.2f} km and P(collision) = {top.collision_probability:.2e} "
                        f"(TCA in {top.tca_hours:.1f}h). Focusing the 3D globe and uncertainty ellipsoids now."
                    ),
                    actions=[
                        CopilotAction(
                            type="focus_conjunction",
                            route="/conjunctions",
                            params={"conjunction": top.model_dump()},
                        )
                    ],
                )

        # 3. Simulate breakup / Kessler cascade
        if any(k in low for k in ["breakup", "kessler", "cascade", "fragmentation"]):
            alt_match = re.search(r"(\d{3,4})\s*km", low)
            alt = float(alt_match.group(1)) if alt_match else 800.0
            alt = min(1500.0, max(400.0, alt))
            frag_match = re.search(r"(\d{3,4})\s*fragment", low)
            frags = int(frag_match.group(1)) if frag_match else 1500
            return CopilotResponse(
                intent="launch_kessler",
                reply=(
                    f"Configuring Kessler Cascade Simulator at {alt:.0f} km with {frags:,} initial fragments "
                    "and triggering breakup propagation."
                ),
                actions=[
                    CopilotAction(
                        type="run_kessler",
                        route="/kessler",
                        params={"altitude_km": alt, "initial_fragments": frags, "auto_trigger": True},
                    )
                ],
            )

        # 4. Plan a new mission
        if any(k in low for k in ["plan", "sun-synchronous", "sso", "leo", "orbit for"]):
            alt_match = re.search(r"(\d{3,5})\s*km", low)
            mass_match = re.search(r"(\d{2,5})\s*kg", low)
            alt = float(alt_match.group(1)) if alt_match else 550.0
            mass = float(mass_match.group(1)) if mass_match else 400.0
            orbit_type = (
                "SSO"
                if ("sso" in low or "sun-synchronous" in low or "sun synchronous" in low)
                else "GEO"
                if "geo" in low
                else "MEO"
                if "meo" in low
                else "LEO"
            )
            inc = 97.6 if orbit_type == "SSO" else 0.1 if orbit_type == "GEO" else 55.0 if orbit_type == "MEO" else 51.6
            return CopilotResponse(
                intent="plan_mission",
                reply=(
                    f"Opened the Mission Planner for a {alt:.0f} km {orbit_type} mission ({mass:.0f} kg payload) "
                    "and started NSGA-II Pareto optimization."
                ),
                actions=[
                    CopilotAction(
                        type="run_planner",
                        route="/planner",
                        params={
                            "orbit_type": orbit_type,
                            "target_altitude_km": alt,
                            "target_inclination_deg": inc,
                            "payload_mass_kg": mass,
                            "auto_run": True,
                        },
                    )
                ],
            )

        # 5. Ground Station passes (check before satellite risk so "ISS pass over Bengaluru" hits passes)
        if any(k in low for k in ["pass", "station", "goldstone", "bengaluru", "visibility"]):
            use_blr = "bengaluru" in low or "bangalore" in low or "isro" in low
            st_name = "Bengaluru ISTRAC" if use_blr else "Goldstone DSN"
            lat, lon = (13.0339, 77.5131) if use_blr else (35.4267, -116.89)
            sat_id = "SAT-20580" if ("hubble" in low or "hst" in low) else "SAT-25544"
            sat_lbl = "HST (HUBBLE)" if sat_id == "SAT-20580" else "ISS (ZARYA)"
            pas = ground_pass_service.predict_passes(
                PassesRequest(satellite_id=sat_id, station_name=st_name, lat_deg=lat, lon_deg=lon),
                catalog,
            )
            nxt = pas.passes[0] if pas.passes else None
            msg_pass = (
                f"Next {sat_lbl} pass over {st_name} starts at {nxt.aos_utc[11:19]} UTC "
                f"(max elevation {nxt.max_elevation_deg:.1f}°, duration {nxt.duration_min:.1f} min)."
                if nxt
                else f"Checked 24h visibility for {sat_lbl} over {st_name}."
            )
            return CopilotResponse(
                intent="ground_passes",
                reply=msg_pass + " Opening Ground Stations & Passes.",
                actions=[CopilotAction(type="navigate", route="/stations", params={})],
            )

        # 6. ISS or named satellite risk lookup
        if "iss" in low or "zarya" in low or "hubble" in low or "hst" in low:
            target_key = "HST" if ("hubble" in low or "hst" in low) else "ISS"
            sat = next((o for o in catalog.objects if target_key in o.name.upper()), None)
            conj = conj_service.detect(catalog, window_hours=24.0, threshold_km=20.0)
            rel_events = [
                e for e in conj.events if sat and (e.primary_id == sat.id or e.secondary_id == sat.id)
            ]
            if sat:
                if rel_events:
                    top_e = rel_events[0]
                    reply = (
                        f"{sat.name} ({sat.altitude_km:.0f} km, inc {sat.inclination_deg:.1f}°) has {len(rel_events)} "
                        f"screened close approach(es) within 20 km over 24h; closest is {top_e.miss_distance_km:.2f} km "
                        f"with {top_e.secondary_name} (Pc = {top_e.collision_probability:.2e})."
                    )
                else:
                    reply = (
                        f"{sat.name} at {sat.altitude_km:.0f} km ({sat.inclination_deg:.1f}° inc) shows zero "
                        f"conjunctions inside 20 km over the next 24 hours. Ambient shell congestion score is "
                        f"{sat.risk_score:.1f}/100 ({sat.risk_level.upper()})."
                    )
                return CopilotResponse(
                    intent="inspect_satellite_risk",
                    reply=reply,
                    actions=[
                        CopilotAction(
                            type="focus_object",
                            route="/control",
                            params={"object_id": sat.id},
                        )
                    ],
                )

        # 6. Avoidance navigation
        if any(k in low for k in ["avoid", "maneuver", "rl", "ppo"]):
            return CopilotResponse(
                intent="open_avoidance",
                reply="Opening the Collision Avoidance Lab to compare classical minimum-Δv burns against the PPO RL agent.",
                actions=[CopilotAction(type="navigate", route="/avoid", params={})],
            )

        # 8. Space Weather status
        if any(k in low for k in ["weather", "solar", "storm", "kp", "f10.7"]):
            sw = space_weather_service.get_forecast(catalog, satellite_id="SAT-25544", storm_mode=True)
            return CopilotResponse(
                intent="space_weather",
                reply=(
                    f"Space weather forecast shows peak Kp {sw.peak_kp:.1f} and solar flux {sw.peak_f107:.0f} sfu "
                    f"(drag risk multiplier {sw.risk_multiplier:.2f}x). Opening the Space Weather Center."
                ),
                actions=[CopilotAction(type="navigate", route="/weather", params={})],
            )

        # 9. Constellation, Telemetry, or Safety Reports navigation
        if any(k in low for k in ["constellation", "walker", "coverage"]):
            return CopilotResponse(
                intent="open_constellation",
                reply="Opening the Walker Constellation Designer with colored orbital planes and inter-satellite links.",
                actions=[CopilotAction(type="navigate", route="/constellation", params={})],
            )

        if any(k in low for k in ["telemetry", "anomaly", "fault"]):
            return CopilotResponse(
                intent="open_telemetry",
                reply="Opening Live Telemetry & Anomaly Detection powered by IsolationForest and the PyTorch Autoencoder.",
                actions=[CopilotAction(type="navigate", route="/telemetry", params={})],
            )

        if any(k in low for k in ["report", "pdf", "saved mission"]):
            return CopilotResponse(
                intent="open_reports",
                reply="Opening Saved Missions & PDF Safety Reports.",
                actions=[CopilotAction(type="navigate", route="/missions", params={})],
            )

        # Optional LLM fallback if LLM_API_KEY is configured in .env (100% offline-safe otherwise)
        llm_resp = self._query_llm(msg, catalog, conj_service)
        if llm_resp is not None:
            return llm_resp

        return CopilotResponse(
            intent="help",
            used_llm=False,
            reply=(
                "Try commands like: 'Show the riskiest conjunction', 'Plan a 550 km sun-synchronous orbit for a 400 kg payload', "
                "'Simulate a breakup at 800 km', 'What is the risk of the ISS this week?', 'Check space weather', or 'Next ISS pass over Bengaluru'."
            ),
            actions=[],
        )


copilot_service = CopilotService()
