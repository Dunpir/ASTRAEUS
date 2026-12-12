"""Space weather forecast and atmospheric drag decay endpoint."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.models.schemas import SpaceWeatherResponse
from app.services.catalog import catalog_service
from app.services.spaceweather import space_weather_service

router = APIRouter(prefix="/api", tags=["Space Weather"])


@router.get("/spaceweather", response_model=SpaceWeatherResponse)
def get_space_weather(
    satellite_id: Annotated[str, Query()] = "SAT-25544",
    storm_mode: Annotated[bool, Query()] = True,
) -> SpaceWeatherResponse:
    """Return F10.7/Kp timeline, storm alert status, and 30-day orbital decay curves."""
    return space_weather_service.get_forecast(
        catalog=catalog_service,
        satellite_id=satellite_id,
        storm_mode=storm_mode,
    )
