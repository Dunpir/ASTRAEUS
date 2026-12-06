"""Phase 3 backend tests: NSGA-II mission planner and SQLite missions CRUD."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_mission_planner_and_crud() -> None:
    with TestClient(app) as client:
        sites = client.get("/api/launch-sites")
        assert sites.status_code == 200
        assert len(sites.json()) == 8

        plan_res = client.post(
            "/api/plan",
            json={
                "mission_name": "Sentinel-Next Test",
                "orbit_type": "SSO",
                "target_altitude_km": 560.0,
                "target_inclination_deg": 97.6,
                "launch_site_id": "VSFB",
                "payload_mass_kg": 400.0,
                "cross_section_m2": 4.2,
                "design_lifetime_years": 5.0,
                "launch_start_date": "2026-12-16",
                "launch_end_date": "2026-12-22",
            },
        )
        assert plan_res.status_code == 200
        plan = plan_res.json()
        assert plan["evaluated_candidates"] >= 300
        assert len(plan["pareto_front"]) >= 5
        assert len(plan["risk_breakdown"]) == 5
        assert len(plan["launch_heatmap"]) == 7 * 8
        rec = plan["recommended"]
        assert len(rec["orbit_eci_points"]) >= 60

        # CRUD create -> list -> patch -> delete
        create_res = client.post(
            "/api/missions",
            json={
                "name": "Sentinel-Next Test",
                "orbit_type": "SSO",
                "altitude_km": rec["altitude_km"],
                "inclination_deg": rec["inclination_deg"],
                "launch_site": "VSFB",
                "payload_mass_kg": 400.0,
                "cross_section_m2": 4.2,
                "lifetime_years": 5.0,
                "launch_window_utc": rec["launch_window_utc"],
                "risk_score": rec["risk_score"],
                "delta_v_ms": rec["delta_v_ms"],
                "coverage_pct": rec["coverage_pct"],
                "cost_million_usd": rec["cost_million_usd"],
                "orbital_lifetime_years": rec["orbital_lifetime_years"],
                "deorbit_compliant_25yr": rec["deorbit_compliant_25yr"],
                "deorbit_burn_ms": rec["deorbit_burn_ms"],
                "tags": "sso,test",
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()
        mid = created["id"]

        list_res = client.get("/api/missions?search=Sentinel-Next")
        assert list_res.status_code == 200
        assert any(m["id"] == mid for m in list_res.json())

        patch_res = client.patch(f"/api/missions/{mid}", json={"tags": "sso,verified"})
        assert patch_res.status_code == 200
        assert patch_res.json()["tags"] == "sso,verified"

        del_res = client.delete(f"/api/missions/{mid}")
        assert del_res.status_code == 200
        assert del_res.json()["deleted"] is True
