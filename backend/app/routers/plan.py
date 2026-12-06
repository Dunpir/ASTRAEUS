"""Multi-objective mission planning router."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import LaunchSiteInfo, MissionPlanRequest, MissionPlanResponse
from app.services.catalog import catalog_service
from app.services.planner import LAUNCH_SITES, mission_planner_service

router = APIRouter(prefix="/api", tags=["Mission Planner"])


@router.get("/launch-sites", response_model=list[LaunchSiteInfo])
def list_launch_sites() -> list[LaunchSiteInfo]:
    """Return 8 real global orbital launch sites with coordinates."""
    return LAUNCH_SITES


@router.post("/plan", response_model=MissionPlanResponse)
def optimize_mission(payload: MissionPlanRequest) -> MissionPlanResponse:
    """Evaluate candidate orbits & launch windows via NSGA-II multi-objective optimization."""
    return mission_planner_service.optimize(payload, catalog_service)
