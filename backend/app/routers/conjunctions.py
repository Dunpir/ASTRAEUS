"""Conjunction detection, ML model card, and Monte Carlo endpoints."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.ml.conjunction_risk import conjunction_risk_model
from app.models.schemas import (
    ConjunctionListResponse,
    MonteCarloRequest,
    MonteCarloResponse,
)
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service

router = APIRouter(prefix="/api", tags=["Conjunctions & Risk ML"])


@router.get("/conjunctions", response_model=ConjunctionListResponse)
def get_conjunctions(
    window: Annotated[float, Query(ge=1.0, le=72.0, description="Screening window in hours")] = 12.0,
    threshold: Annotated[float, Query(ge=0.5, le=100.0, description="Miss distance threshold in km")] = 10.0,
) -> ConjunctionListResponse:
    """Screen catalog for close approaches within threshold using KD-tree + ML risk + SHAP."""
    return conjunction_service.detect(
        catalog=catalog_service,
        window_hours=window,
        threshold_km=threshold,
    )


@router.get("/conjunctions/model-card")
def get_conjunction_model_card() -> dict:
    """Return evaluation metrics and feature metadata for the conjunction GBDT model."""
    if not conjunction_risk_model.metrics:
        conjunction_risk_model.load_or_train()
    return conjunction_risk_model.metrics


@router.post("/montecarlo", response_model=MonteCarloResponse)
def run_monte_carlo(payload: MonteCarloRequest) -> MonteCarloResponse:
    """Sample perturbed relative state vectors and return collision probability CI + histogram."""
    if not conjunction_service._event_by_id and payload.conjunction_id:
        conjunction_service.detect(catalog=catalog_service)
    return conjunction_service.run_monte_carlo(payload)
