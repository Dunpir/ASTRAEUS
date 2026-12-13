"""Ground station pass prediction endpoint."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import PassesRequest, PassesResponse
from app.services.catalog import catalog_service
from app.services.passes import ground_pass_service

router = APIRouter(prefix="/api", tags=["Ground Stations"])


@router.post("/passes", response_model=PassesResponse)
def predict_passes(payload: PassesRequest) -> PassesResponse:
    """Compute satellite AOS/LOS visibility windows and polar sky tracks."""
    return ground_pass_service.predict_passes(payload, catalog_service)
