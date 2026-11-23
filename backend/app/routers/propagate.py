"""SGP4 orbit propagation endpoint."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import (
    CompactPropagateResponse,
    PropagateRequest,
    PropagateResponse,
)
from app.services.catalog import catalog_service
from app.services.propagator import propagation_service

router = APIRouter(prefix="/api", tags=["Propagation"])


@router.post("/propagate", response_model=PropagateResponse | CompactPropagateResponse)
def propagate_orbits(
    payload: PropagateRequest,
) -> PropagateResponse | CompactPropagateResponse:
    """Propagate requested orbital objects (or full catalog) across a UTC time window via SGP4."""
    return propagation_service.propagate(
        catalog=catalog_service,
        object_ids=payload.object_ids,
        start_utc=payload.start_utc,
        duration_minutes=payload.duration_minutes,
        step_seconds=payload.step_seconds,
        compact=payload.compact,
    )
