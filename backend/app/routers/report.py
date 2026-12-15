"""Mission Safety Report generation endpoints."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlmodel import Session

from app.models.db import get_session
from app.models.schemas import ReportPayloadResponse, ReportRequest
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service
from app.services.report import report_service

router = APIRouter(prefix="/api", tags=["Reports"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.post("/report", response_model=ReportPayloadResponse)
def generate_report_payload(payload: ReportRequest, session: SessionDep) -> ReportPayloadResponse:
    """Compile structured mission safety report data for frontend PDF export or inspection."""
    return report_service.build_payload(payload, catalog_service, conjunction_service, session)


@router.post("/report/pdf")
def generate_report_pdf(payload: ReportRequest, session: SessionDep) -> Response:
    """Generate and stream a downloadable PDF Mission Safety Report via ReportLab."""
    data = report_service.build_payload(payload, catalog_service, conjunction_service, session)
    pdf_bytes = report_service.render_pdf_bytes(data)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{data.report_id}.pdf"'},
    )
