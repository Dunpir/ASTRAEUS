"""Walker Delta/Star constellation designer endpoint."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import ConstellationRequest, ConstellationResponse
from app.services.catalog import catalog_service
from app.services.constellation import constellation_service

router = APIRouter(prefix="/api", tags=["Constellations"])


@router.post("/constellation", response_model=ConstellationResponse)
def design_constellation(payload: ConstellationRequest) -> ConstellationResponse:
    """Generate Walker constellation geometry, ISLs, coverage, and debris exposure."""
    return constellation_service.design(payload, catalog_service)
