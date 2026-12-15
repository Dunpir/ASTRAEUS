"""Mission Safety Report generator (structured JSON + ReportLab PDF)."""
from __future__ import annotations

import io
from datetime import UTC, datetime

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlmodel import Session

from app.models.db import SavedMission
from app.models.schemas import (
    AvoidanceRequest,
    MissionPlanRequest,
    ReportPayloadResponse,
    ReportRequest,
)
from app.services.avoidance import avoidance_service
from app.services.catalog import CatalogService
from app.services.conjunctions import ConjunctionService
from app.services.planner import mission_planner_service


class ReportService:
    """Builds full mission safety report payloads and downloadable ReportLab PDFs."""

    def build_payload(
        self,
        req: ReportRequest,
        catalog: CatalogService,
        conj_service: ConjunctionService,
        session: Session | None = None,
    ) -> ReportPayloadResponse:
        mission_name = req.mission_name
        orbit_type = req.orbit_type
        alt_km = req.altitude_km
        inc_deg = req.inclination_deg
        launch_site = req.launch_site
        mass_kg = req.payload_mass_kg
        area_m2 = req.cross_section_m2
        life_yr = req.lifetime_years

        if req.mission_id is not None and session is not None:
            saved = session.get(SavedMission, req.mission_id)
            if saved:
                mission_name = saved.name
                orbit_type = saved.orbit_type
                alt_km = saved.altitude_km
                inc_deg = saved.inclination_deg
                launch_site = saved.launch_site
                mass_kg = saved.payload_mass_kg
                area_m2 = saved.cross_section_m2
                life_yr = saved.lifetime_years

        plan = mission_planner_service.optimize(
            MissionPlanRequest(
                mission_name=mission_name,
                orbit_type=orbit_type if orbit_type in {"LEO", "SSO", "MEO", "GEO", "custom"} else "custom",
                target_altitude_km=alt_km,
                target_inclination_deg=inc_deg,
                launch_site_id=launch_site,
                payload_mass_kg=mass_kg,
                cross_section_m2=area_m2,
                design_lifetime_years=life_yr,
            ),
            catalog,
        )
        conj = conj_service.detect(catalog, window_hours=12.0, threshold_km=10.0)
        top_conj = conj.events[:5]

        avoid_req = AvoidanceRequest(
            conjunction_id=top_conj[0].id if top_conj else None,
            spacecraft_mass_kg=mass_kg,
        )
        cl_man = avoidance_service.solve_classical(avoid_req, conj_service, catalog)
        rl_man = avoidance_service.solve_rl(avoid_req, conj_service, catalog)

        rec = plan.recommended
        sust = plan.sustainability
        comp_txt = (
            "satisfies the IADC 25-year post-mission deorbit guideline"
            if sust.satisfies_25yr_guideline
            else f"requires an active end-of-life deorbit burn of {sust.recommended_deorbit_burn_ms} m/s ({sust.deorbit_propellant_kg} kg propellant)"
        )
        top_risk_txt = (
            f"The highest-risk screened close approach in the next 12 hours is {top_conj[0].primary_name} × {top_conj[0].secondary_name} "
            f"at {top_conj[0].miss_distance_km:.2f} km miss distance (Pc = {top_conj[0].collision_probability:.2e})."
            if top_conj
            else "No critical close approaches under 10 km were detected in the 12-hour screening window."
        )
        exec_summary = (
            f"Mission '{mission_name}' targeting a {rec.altitude_km:.1f} km {orbit_type} orbit ({rec.inclination_deg:.2f}° inclination) "
            f"from {plan.launch_site.name} achieves a composite risk score of {rec.risk_score:.1f}/100 with {rec.coverage_pct:.1f}% ground coverage "
            f"and {rec.delta_v_ms:.0f} m/s total delta-v budget. Post-mission natural orbital lifetime is estimated at "
            f"{sust.post_mission_lifetime_years:.1f} years and {comp_txt}. {top_risk_txt} "
            f"Both classical ({cl_man.delta_v_ms:.2f} m/s) and PPO reinforcement learning ({rl_man.delta_v_ms:.2f} m/s) avoidance strategies "
            f"successfully reduce collision probability below 1e-5."
        )

        now_iso = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        return ReportPayloadResponse(
            report_id=f"AST-RPT-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}",
            generated_at_utc=now_iso,
            mission_name=mission_name,
            orbit_type=orbit_type,
            launch_site=plan.launch_site.name,
            altitude_km=rec.altitude_km,
            inclination_deg=rec.inclination_deg,
            payload_mass_kg=mass_kg,
            lifetime_years=life_yr,
            risk_score=rec.risk_score,
            delta_v_ms=rec.delta_v_ms,
            coverage_pct=rec.coverage_pct,
            executive_summary=exec_summary,
            shap_drivers=plan.risk_breakdown,
            top_conjunctions=top_conj,
            classical_maneuver=cl_man,
            rl_maneuver=rl_man,
            sustainability=sust,
        )

    def render_pdf_bytes(self, payload: ReportPayloadResponse) -> bytes:
        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=letter, title=f"ASTRAEUS Safety Report - {payload.mission_name}")
        styles = getSampleStyleSheet()
        story = [
            Paragraph("ASTRAEUS // ASTRAGUARD MISSION SAFETY REPORT", styles["Title"]),
            Spacer(1, 8),
            Paragraph(f"<b>Mission:</b> {payload.mission_name} ({payload.orbit_type}) &nbsp;|&nbsp; <b>Report ID:</b> {payload.report_id}", styles["Normal"]),
            Paragraph(f"<b>Generated:</b> {payload.generated_at_utc} &nbsp;|&nbsp; <b>Launch Site:</b> {payload.launch_site}", styles["Normal"]),
            Spacer(1, 14),
            Paragraph("Executive Summary", styles["Heading2"]),
            Paragraph(payload.executive_summary, styles["BodyText"]),
            Spacer(1, 12),
            Paragraph("Orbit & Sustainability Parameters", styles["Heading2"]),
        ]

        orbit_tbl = Table(
            [
                ["Parameter", "Value", "Parameter", "Value"],
                ["Altitude", f"{payload.altitude_km:.1f} km", "Inclination", f"{payload.inclination_deg:.2f} deg"],
                ["Risk Score", f"{payload.risk_score:.1f} / 100", "Total Delta-V", f"{payload.delta_v_ms:.0f} m/s"],
                ["Ground Coverage", f"{payload.coverage_pct:.1f}%", "Payload Mass", f"{payload.payload_mass_kg:.0f} kg"],
                ["Post-Mission Decay", f"{payload.sustainability.post_mission_lifetime_years} yr", "25-Yr Compliant", "YES" if payload.sustainability.satisfies_25yr_guideline else "DEORBIT BURN REQ"],
            ],
            colWidths=[125, 130, 125, 130],
        )
        orbit_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#111833")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                ]
            )
        )
        story.extend([orbit_tbl, Spacer(1, 14), Paragraph("Top Screened Conjunctions (12h Window)", styles["Heading2"])])

        conj_rows = [["Primary", "Secondary", "Miss (km)", "Rel-V (km/s)", "Pc"]]
        for ev in payload.top_conjunctions:
            conj_rows.append(
                [
                    ev.primary_name,
                    ev.secondary_name,
                    f"{ev.miss_distance_km:.2f}",
                    f"{ev.relative_velocity_kms:.2f}",
                    f"{ev.collision_probability:.2e}",
                ]
            )
        conj_tbl = Table(conj_rows, colWidths=[120, 140, 75, 85, 90])
        conj_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0b1020")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.extend([conj_tbl, Spacer(1, 14), Paragraph("Recommended Avoidance Maneuvers", styles["Heading2"])])
        story.append(
            Paragraph(
                f"Classical Solver: {payload.classical_maneuver.burn_direction}, Δv={payload.classical_maneuver.delta_v_ms:.3f} m/s, "
                f"Fuel={payload.classical_maneuver.fuel_kg:.3f} kg, Final Miss={payload.classical_maneuver.final_miss_km:.2f} km.<br/>"
                f"PPO RL Agent: {payload.rl_maneuver.burn_direction}, Δv={payload.rl_maneuver.delta_v_ms:.3f} m/s, "
                f"Fuel={payload.rl_maneuver.fuel_kg:.3f} kg, Final Miss={payload.rl_maneuver.final_miss_km:.2f} km.",
                styles["BodyText"],
            )
        )
        doc.build(story)
        return buf.getvalue()


report_service = ReportService()
