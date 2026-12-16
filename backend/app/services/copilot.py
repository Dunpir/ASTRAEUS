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

    def _find_matching_object(self, low: str, catalog: CatalogService):
        """Match any satellite or debris object by NORAD ID, alias, or name substring."""
        aliases = {
            "iss": "ISS (ZARYA)",
            "zarya": "ISS (ZARYA)",
            "space station": "ISS (ZARYA)",
            "hubble": "HST (HUBBLE)",
            "hst": "HST (HUBBLE)",
            "tiangong": "CSS (TIANHE)",
            "tianhe": "CSS (TIANHE)",
            "css": "CSS (TIANHE)",
        }
        for alias, target_name in aliases.items():
            if re.search(rf"\b{re.escape(alias)}\b", low):
                hit = next((o for o in catalog.objects if target_name in o.name.upper()), None)
                if hit:
                    return hit

        norad_match = re.search(r"\b(\d{4,6})\b", low)
        if norad_match:
            nid = int(norad_match.group(1))
            hit = next((o for o in catalog.objects if o.norad_id == nid), None)
            if hit:
                return hit

        # Clean command verbs & generic filler words to extract object query
        cleaned = re.sub(
            r"\b(please|can you|ai|copilot|neerja|focus on|focus|track|follow|select|zoom to|zoom in on|zoom on|locate|find|show|view|the|a|an|on|to|in|satellite|sat|spacecraft|object)\b",
            " ",
            low,
        )
        tokens = [t for t in re.split(r"[\s\-_/]+", cleaned) if len(t) >= 2]
        if not tokens:
            return None

        best_obj = None
        best_score = 0
        wants_debris = "debris" in low
        for obj in catalog.objects:
            if not wants_debris and obj.category != "satellite":
                continue
            name_low = obj.name.lower()
            score = sum(2 if t in name_low else 0 for t in tokens)
            if score > 0 and " ".join(tokens) in name_low:
                score += 4
            if score > best_score:
                best_score = score
                best_obj = obj
        return best_obj if best_score >= 2 else None

    def _match_layer_toggle(self, low: str) -> CopilotResponse | None:
        """Handle enable/disable/show/hide/turn on/turn off commands across all 9 3D globe layers."""
        has_on = any(w in low for w in ["enable", "show", "turn on", "activate", "switch on", "display", "restore"])
        has_off = any(w in low for w in ["disable", "hide", "turn off", "deactivate", "switch off", "remove"])
        is_night_kw = any(k in low for k in ["night mode", "day/night", "terminator", "daylight"])
        if not (has_on or has_off or is_night_kw):
            return None

        turn_on = False if has_off else True
        if is_night_kw and ("daylight" in low or "off" in low):
            turn_on = False

        if "all layer" in low or "everything" in low:
            all_keys = [
                "satellites",
                "debris",
                "orbits",
                "groundStations",
                "dayNight",
                "clouds",
                "labels",
            ]
            return CopilotResponse(
                intent="toggle_all_layers",
                reply=f"{'Enabled' if turn_on else 'Disabled'} all standard 3D globe visibility layers.",
                actions=[
                    CopilotAction(type="set_layer", route="/control", params={"layer": k, "value": turn_on})
                    for k in all_keys
                ],
            )

        layer_table: list[tuple[str, list[str], str]] = [
            ("allOrbits", ["all orbit", "all orbits"], "all satellite orbit trails"),
            ("groundStations", ["ground station", "ground stations", "stations"], "ground stations"),
            ("riskShells", ["risk shell", "risk shells", "congestion shell", "shells"], "debris congestion risk shells"),
            ("dayNight", ["day/night", "day night", "night mode", "terminator", "city lights"], "Earth day/night terminator"),
            ("debris", ["debris", "rubble", "junk", "fragments"], "3,000 orbital debris objects"),
            ("satellites", ["satellites", "satellite", "sats", "spacecraft"], "active satellites"),
            ("orbits", ["orbit lines", "orbit trail", "orbits", "orbit", "trail"], "selected orbit trail"),
            ("clouds", ["clouds", "cloud"], "Earth cloud layer"),
            ("labels", ["labels", "label", "tags", "names"], "3D viewport labels"),
        ]
        # Avoid intercepting "focus/show satellite <name>" as toggling satellites layer unless plural/enable/disable
        for key, keywords, desc in layer_table:
            if any(kw in low for kw in keywords):
                if key == "satellites" and not any(w in low for w in ["satellites", "enable", "disable", "hide", "turn on", "turn off"]):
                    continue
                return CopilotResponse(
                    intent=f"toggle_{key}",
                    reply=f"{'Enabled' if turn_on else 'Disabled'} {desc} on the 3D globe.",
                    actions=[CopilotAction(type="set_layer", params={"layer": key, "value": turn_on})],
                )
        return None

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
            "clouds",
            "labels",
            "shell",
            "starlink",
            "gps",
            "noaa",
            "terra",
            "satellites",
            "light mode",
            "dark mode",
            "focus",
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
        matched_sat = self._find_matching_object(msg.lower(), catalog)
        matched_hint = (
            f" User likely refers to {matched_sat.name} (id={matched_sat.id}, NORAD={matched_sat.norad_id})."
            if matched_sat
            else ""
        )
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
            f"Live state: {len(catalog.objects)} tracked objects (ISS=SAT-25544, Hubble=SAT-20580).{matched_hint} "
            f"solar flux F10.7={sw.peak_f107:.0f} sfu, peak Kp={sw.peak_kp:.1f}. {top_summary} "
            'Respond ONLY with a valid JSON object: {"reply":"2-3 plain spoken sentences without markdown or asterisks","actions":[...]}. '
            "Only include actions the user requested. Allowed action objects: "
            '{"type":"navigate","route":"/control|/conjunctions|/planner|/kessler|/avoid|/weather|/constellation|/stations|/telemetry|/missions|/settings|/about","params":{}}, '
            '{"type":"set_layer","params":{"layer":"satellites|debris|orbits|allOrbits|groundStations|riskShells|dayNight|clouds|labels","value":true}}, '
            '{"type":"set_debris_filter","params":{"majorOnly":true}}, '
            '{"type":"set_speed","params":{"speed":1|10|100|1000|10000}}, '
            '{"type":"set_playing","params":{"playing":true}}, '
            '{"type":"set_theme","params":{"mode":"light|dark"}}, '
            '{"type":"focus_object","route":"/control","params":{"object_id":"SAT-25544"}}, '
            '{"type":"focus_ground_station","route":"/control","params":{"name":"Bengaluru ISTRAC","lat":13.0339,"lon":77.5131}}, '
            '{"type":"stop_tracking","params":{}}, '
            '{"type":"start_tour","params":{}}, '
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
            "set_debris_filter",
            "set_speed",
            "set_playing",
            "set_theme",
            "set_direction",
            "jump_to_now",
            "focus_object",
            "focus_ground_station",
            "stop_tracking",
            "start_tour",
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

        # 1. Layer toggles (enable/disable/show/hide across all 9 3D globe layers), Theme & Time controls
        if "light mode" in low or "day theme" in low or "light theme" in low:
            return CopilotResponse(
                intent="set_theme",
                reply="Switched mission control interface to Daylight Brief Light Mode.",
                actions=[CopilotAction(type="set_theme", params={"mode": "light"})],
            )
        if "dark mode" in low or "dark theme" in low:
            return CopilotResponse(
                intent="set_theme",
                reply="Switched mission control interface back to NASA Obsidian Dark Mode.",
                actions=[CopilotAction(type="set_theme", params={"mode": "dark"})],
            )

        if "stop tracking" in low or "focus earth" in low or "unfocus" in low:
            return CopilotResponse(
                intent="stop_tracking",
                reply="Released satellite lock and centered the camera back on Earth.",
                actions=[CopilotAction(type="stop_tracking", params={})],
            )

        if "evaluator tour" in low or "start tour" in low or "guided tour" in low:
            return CopilotResponse(
                intent="start_tour",
                reply="Starting the 5-stop narrated Evaluator Tour across ASTRAEUS.",
                actions=[CopilotAction(type="start_tour", params={})],
            )

        # Major / large debris filter ("show only major debris", "hide small debris", "show all debris")
        if any(
            kw in low
            for kw in [
                "major debris",
                "big debris",
                "large debris",
                "small debris",
                "minor debris",
                "all debris",
                "debris filter",
            ]
        ):
            want_all = any(
                w in low for w in ["all debris", "show small", "include small", "disable major", "reset debris"]
            )
            major_only = not want_all
            return CopilotResponse(
                intent="filter_major_debris",
                reply=(
                    "Filtered debris to show only major high-RCS objects (and hid small fragments) for a cleaner 3D view."
                    if major_only
                    else "Restored all 3,000 orbital debris objects including small fragments."
                ),
                actions=[
                    CopilotAction(type="set_layer", params={"layer": "debris", "value": True}),
                    CopilotAction(
                        type="set_debris_filter",
                        route="/control",
                        params={"majorOnly": major_only},
                    ),
                ],
            )

        layer_resp = self._match_layer_toggle(low)
        if layer_resp is not None:
            return layer_resp

        speed_match = re.search(r"\b(1|10|100|1000|10000)\s*x?\b", low)
        if ("speed" in low or "set speed" in low) and speed_match:
            sp = int(speed_match.group(1))
            return CopilotResponse(
                intent="set_speed",
                reply=f"Set orbital simulation speed to {sp}x real time.",
                actions=[CopilotAction(type="set_speed", params={"speed": sp})],
            )

        if any(k in low for k in ["speed up", "faster", "accelerate time"]):
            return CopilotResponse(
                intent="speed_up",
                reply="Increased orbital simulation speed to 1,000x real time.",
                actions=[CopilotAction(type="set_speed", params={"speed": 1000})],
            )

        if any(k in low for k in ["slow down", "slower"]):
            return CopilotResponse(
                intent="slow_down",
                reply="Slowed orbital simulation speed to 10x real time.",
                actions=[CopilotAction(type="set_speed", params={"speed": 10})],
            )

        if "reverse" in low or "rewind" in low:
            return CopilotResponse(
                intent="reverse_time",
                reply="Reversed orbital time propagation direction.",
                actions=[CopilotAction(type="set_direction", params={"direction": -1})],
            )

        if "jump to now" in low or "reset time" in low:
            return CopilotResponse(
                intent="jump_to_now",
                reply="Reset simulation clock back to epoch start.",
                actions=[CopilotAction(type="jump_to_now", params={})],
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

        # Ground station globe rotation ("go to Goldstone station", "focus on Bengaluru station", "rotate to Svalbard")
        if "pass" not in low and "visibility" not in low:
            preset_stations = [
                ("goldstone", "Goldstone DSN", 35.4267, -116.89),
                ("madrid", "Madrid DSN", 40.4314, -4.248),
                ("canberra", "Canberra DSN", -35.4014, 148.9817),
                ("svalbard", "Svalbard (SvalSat)", 78.2298, 15.4078),
                ("kourou", "Kourou", 5.236, -52.768),
                ("bengaluru", "Bengaluru ISTRAC", 13.0339, 77.5131),
                ("bangalore", "Bengaluru ISTRAC", 13.0339, 77.5131),
                ("kiruna", "Kiruna", 67.8571, 20.9643),
                ("vandenberg", "Vandenberg SFB", 34.742, -120.5724),
                ("usuda", "Usuda Deep Space", 36.133, 138.362),
                ("punta arenas", "Punta Arenas", -52.936, -70.858),
            ]
            for kw, st_name, st_lat, st_lon in preset_stations:
                if kw in low:
                    return CopilotResponse(
                        intent="focus_ground_station",
                        reply=f"Rotating the 3D globe directly to {st_name} ({st_lat:.2f}°, {st_lon:.2f}°).",
                        actions=[
                            CopilotAction(
                                type="focus_ground_station",
                                route="/control",
                                params={"name": st_name, "lat": st_lat, "lon": st_lon},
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

        # 6. Focus / track any named satellite or NORAD object (e.g. "focus on ISS", "track NOAA 20", "zoom to Starlink")
        if any(v in low for v in ["focus", "track", "follow", "select", "zoom", "locate", "find"]) or any(
            k in low for k in ["iss", "zarya", "hubble", "hst"]
        ):
            sat = self._find_matching_object(low, catalog)
            if sat:
                conj = conj_service.detect(catalog, window_hours=24.0, threshold_km=20.0)
                rel_events = [
                    e for e in conj.events if e.primary_id == sat.id or e.secondary_id == sat.id
                ]
                if "risk" in low or "conjunction" in low or "week" in low:
                    if rel_events:
                        top_e = rel_events[0]
                        reply = (
                            f"{sat.name} ({sat.altitude_km:.0f} km, inc {sat.inclination_deg:.1f}°) has {len(rel_events)} "
                            f"screened close approach(es) within 20 km over 24h; closest is {top_e.miss_distance_km:.2f} km "
                            f"with {top_e.secondary_name} (Pc = {top_e.collision_probability:.2e}). Focusing camera now."
                        )
                    else:
                        reply = (
                            f"{sat.name} at {sat.altitude_km:.0f} km ({sat.inclination_deg:.1f}° inc) shows zero "
                            f"conjunctions inside 20 km over the next 24 hours. Focusing camera on {sat.name}."
                        )
                else:
                    reply = (
                        f"Selected {sat.name} (NORAD #{sat.norad_id}) at {sat.altitude_km:.0f} km altitude "
                        f"and {sat.inclination_deg:.1f}° inclination. Focusing the 3D camera and following its orbit."
                    )
                return CopilotResponse(
                    intent="focus_satellite",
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

        # Generic page navigation shortcuts
        nav_routes = [
            (["mission control", "3d globe", "globe view", "open control"], "/control", "3D Mission Control"),
            (["conjunction", "close approach"], "/conjunctions", "Conjunction Risk & ML"),
            (["settings", "preferences", "about us"], "/settings", "Settings & About Us"),
            (["about page", "model card", "architecture"], "/about", "About & Model Cards"),
        ]
        if any(v in low for v in ["open ", "go to ", "switch to ", "show page", "navigate"]):
            for kws, route, label in nav_routes:
                if any(kw in low for kw in kws):
                    return CopilotResponse(
                        intent="navigate_page",
                        reply=f"Opening {label}.",
                        actions=[CopilotAction(type="navigate", route=route, params={})],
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
