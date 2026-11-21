"""SQLite database engine and SQLModel table definitions."""
from __future__ import annotations

import os
from datetime import UTC, datetime
from pathlib import Path

from sqlmodel import Field, Session, SQLModel, create_engine, select

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "astraeus.db"
DB_PATH = Path(os.getenv("ASTRAEUS_DB_PATH", str(DEFAULT_DB_PATH)))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(f"sqlite:///{DB_PATH}", connect_args={"check_same_thread": False})


class SavedMission(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    orbit_type: str
    altitude_km: float
    inclination_deg: float
    launch_site: str
    payload_mass_kg: float
    cross_section_m2: float
    lifetime_years: float
    launch_window_utc: str
    risk_score: float
    delta_v_ms: float
    coverage_pct: float
    cost_million_usd: float
    orbital_lifetime_years: float
    deorbit_compliant_25yr: bool
    deorbit_burn_ms: float
    tags: str = ""
    summary_json: str = "{}"
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"))


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def seed_default_missions() -> None:
    """Seed two baseline reference missions if the SQLite table is empty."""
    with Session(engine) as session:
        existing = session.exec(select(SavedMission)).first()
        if existing is not None:
            return
        defaults = [
            SavedMission(
                name="Sentinel-6A Coastal SSO",
                orbit_type="SSO",
                altitude_km=585.0,
                inclination_deg=97.7,
                launch_site="VSFB",
                payload_mass_kg=440.0,
                cross_section_m2=4.4,
                lifetime_years=5.0,
                launch_window_utc="2026-12-17T08:15:00Z",
                risk_score=36.4,
                delta_v_ms=9642.0,
                coverage_pct=96.2,
                cost_million_usd=31.4,
                orbital_lifetime_years=14.2,
                deorbit_compliant_25yr=True,
                deorbit_burn_ms=116.8,
                tags="sso,earth-obs,baseline",
                summary_json='{"seeded":true}',
            ),
            SavedMission(
                name="Artemis Relay MEO",
                orbit_type="MEO",
                altitude_km=20180.0,
                inclination_deg=55.0,
                launch_site="KSC",
                payload_mass_kg=1200.0,
                cross_section_m2=8.5,
                lifetime_years=12.0,
                launch_window_utc="2026-12-18T14:30:00Z",
                risk_score=18.2,
                delta_v_ms=13820.0,
                coverage_pct=91.5,
                cost_million_usd=79.6,
                orbital_lifetime_years=1000.0,
                deorbit_compliant_25yr=True,
                deorbit_burn_ms=14.8,
                tags="meo,relay,navigation",
                summary_json='{"seeded":true}',
            ),
        ]
        session.add_all(defaults)
        session.commit()


def get_session():
    with Session(engine) as session:
        yield session
