"""Phase 6 backend tests: mission safety report JSON and ReportLab PDF generation."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_mission_safety_report_and_pdf() -> None:
    with TestClient(app) as client:
        req = {
            "mission_name": "AstraGuard Report Test",
            "orbit_type": "SSO",
            "altitude_km": 580.0,
            "inclination_deg": 97.7,
            "launch_site": "VSFB",
            "payload_mass_kg": 450.0,
            "cross_section_m2": 4.5,
            "lifetime_years": 5.0,
        }
        r_json = client.post("/api/report", json=req)
        assert r_json.status_code == 200
        data = r_json.json()
        assert data["mission_name"] == "AstraGuard Report Test"
        assert len(data["shap_drivers"]) == 5
        assert len(data["executive_summary"]) > 40

        r_pdf = client.post("/api/report/pdf", json=req)
        assert r_pdf.status_code == 200
        assert r_pdf.headers["content-type"] == "application/pdf"
        assert r_pdf.content.startswith(b"%PDF")
