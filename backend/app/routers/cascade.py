"""Kessler Syndrome cascade simulation router."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import CascadeRequest, CascadeResponse
from app.services.catalog import catalog_service
from app.services.kessler import kessler_service

router = APIRouter(prefix="/api", tags=["Kessler Cascade"])


@router.post("/cascade", response_model=CascadeResponse)
def simulate_cascade(payload: CascadeRequest) -> CascadeResponse:
    """Simulate orbital fragmentation breakup and secondary cascading collisions."""
    return kessler_service.simulate(payload, catalog_service)
