"""SQLite-backed CRUD endpoints for saved missions."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from app.models.db import SavedMission, get_session
from app.models.schemas import SavedMissionCreate, SavedMissionUpdate

router = APIRouter(prefix="/api/missions", tags=["Missions"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=list[SavedMission])
def list_missions(
    session: SessionDep,
    search: Annotated[str | None, Query()] = None,
    tag: Annotated[str | None, Query()] = None,
) -> list[SavedMission]:
    stmt = select(SavedMission).order_by(SavedMission.id.desc())
    rows = list(session.exec(stmt).all())
    if search:
        q = search.strip().lower()
        rows = [
            r
            for r in rows
            if q in r.name.lower() or q in r.orbit_type.lower() or q in r.launch_site.lower()
        ]
    if tag:
        t = tag.strip().lower()
        rows = [r for r in rows if t in r.tags.lower()]
    return rows


@router.post("", response_model=SavedMission, status_code=201)
def create_mission(payload: SavedMissionCreate, session: SessionDep) -> SavedMission:
    row = SavedMission(**payload.model_dump())
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


@router.get("/{mission_id}", response_model=SavedMission)
def get_mission(mission_id: int, session: SessionDep) -> SavedMission:
    row = session.get(SavedMission, mission_id)
    if not row:
        raise HTTPException(status_code=404, detail="Mission not found")
    return row


@router.patch("/{mission_id}", response_model=SavedMission)
def update_mission(
    mission_id: int, payload: SavedMissionUpdate, session: SessionDep
) -> SavedMission:
    row = session.get(SavedMission, mission_id)
    if not row:
        raise HTTPException(status_code=404, detail="Mission not found")
    if payload.name is not None:
        row.name = payload.name
    if payload.tags is not None:
        row.tags = payload.tags
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


@router.delete("/{mission_id}")
def delete_mission(mission_id: int, session: SessionDep) -> dict[str, bool]:
    row = session.get(SavedMission, mission_id)
    if not row:
        raise HTTPException(status_code=404, detail="Mission not found")
    session.delete(row)
    session.commit()
    return {"deleted": True}
