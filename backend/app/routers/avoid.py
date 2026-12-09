"""Collision avoidance classical solver, PPO RL agent, and live training stream."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import AvoidanceRequest, ManeuverResult, RLTrainPoint, RLTrainRequest
from app.services.avoidance import avoidance_service
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service

router = APIRouter(prefix="/api", tags=["Collision Avoidance"])


@router.post("/avoid/classical", response_model=ManeuverResult)
def avoid_classical(payload: AvoidanceRequest) -> ManeuverResult:
    """Compute minimum delta-v classical collision avoidance maneuver."""
    return avoidance_service.solve_classical(payload, conjunction_service, catalog_service)


@router.post("/avoid/rl", response_model=ManeuverResult)
def avoid_rl(payload: AvoidanceRequest) -> ManeuverResult:
    """Synthesize avoidance maneuver using pre-trained PPO Reinforcement Learning agent."""
    return avoidance_service.solve_rl(payload, conjunction_service, catalog_service)


@router.post("/rl/train", response_model=list[RLTrainPoint])
def train_rl_agent(payload: RLTrainRequest | None = None) -> list[RLTrainPoint]:
    """Retrain PPO agent on CPU with optional reward weights and return learning curve."""
    req = payload or RLTrainRequest()
    return list(
        avoidance_service.retrain_stream(
            total_timesteps=req.total_timesteps,
            fuel_weight=req.fuel_weight,
            clearance_weight=req.clearance_weight,
            deviation_weight=req.deviation_weight,
        )
    )
