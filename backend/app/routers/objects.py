"""Catalog objects endpoint."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.models.schemas import CatalogResponse, ObjectCategory
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service
from app.services.propagator import propagation_service

router = APIRouter(prefix="/api", tags=["Catalog"])


@router.post("/objects/sync-tle")
def sync_live_tles() -> dict[str, object]:
    """Attempt live CelesTrak GP TLE sync and invalidate propagation/conjunction caches."""
    res = catalog_service.sync_live_tles()
    if res.get("synced"):
        propagation_service.clear_cache()
        conjunction_service.clear_cache()
    return res


@router.get("/objects", response_model=CatalogResponse)
def get_objects(
    category: Annotated[
        ObjectCategory | None, Query(description="Filter by satellite or debris")
    ] = None,
    search: Annotated[str | None, Query(description="Search name or NORAD ID")] = None,
    limit: Annotated[int | None, Query(ge=1, le=5000)] = None,
) -> CatalogResponse:
    """Return tracked orbital catalog (real satellites + synthetic debris)."""
    objs = catalog_service.objects
    if category is not None:
        objs = [o for o in objs if o.category == category]
    if search:
        q = search.strip().lower()
        objs = [
            o
            for o in objs
            if q in o.name.lower() or q in str(o.norad_id) or q in o.id.lower()
        ]
    if limit is not None:
        objs = objs[:limit]

    sat_count = sum(1 for o in objs if o.category == "satellite")
    deb_count = sum(1 for o in objs if o.category == "debris")
    return CatalogResponse(
        satellites_count=sat_count,
        debris_count=deb_count,
        total_count=len(objs),
        epoch_utc=catalog_service.epoch_utc,
        objects=objs,
    )
