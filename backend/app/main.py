"""ASTRAEUS FastAPI Application Entrypoint."""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.ml.conjunction_risk import conjunction_risk_model
from app.ml.telemetry_anomaly import telemetry_service
from app.models.db import init_db, seed_default_missions
from app.routers import (
    avoid,
    cascade,
    conjunctions,
    constellation,
    copilot,
    missions,
    objects,
    plan,
    propagate,
    report,
    stations,
    telemetry,
    weather,
    ws,
)
from app.services.avoidance import avoidance_service
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_default_missions()
    catalog_service.load()
    conjunction_risk_model.load_or_train()
    avoidance_service.load_or_train_ppo()
    telemetry_service.ensure_trained()
    # Warm default conjunction cache in startup so /conjunctions and /ws/alerts are instant
    conjunction_service.detect(catalog=catalog_service, window_hours=12.0, threshold_km=10.0)
    yield


app = FastAPI(
    title="ASTRAEUS API",
    description="Backend API for AstraGuard: AI-Powered Space Mission Planning & Safety System",
    version="0.1.0",
    lifespan=lifespan,
)

cors_origins_env = os.getenv(
    "ASTRAEUS_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
origins = [o.strip() for o in cors_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(objects.router)
app.include_router(propagate.router)
app.include_router(conjunctions.router)
app.include_router(plan.router)
app.include_router(missions.router)
app.include_router(cascade.router)
app.include_router(avoid.router)
app.include_router(copilot.router)
app.include_router(weather.router)
app.include_router(constellation.router)
app.include_router(stations.router)
app.include_router(telemetry.router)
app.include_router(report.router)
app.include_router(ws.router)


@app.get("/health", tags=["Health"])
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "objects_loaded": len(catalog_service.objects),
        "epoch_utc": catalog_service.epoch_utc,
    }
