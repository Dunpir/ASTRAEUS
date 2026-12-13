"""Live spacecraft telemetry WebSocket stream and fault injection endpoint."""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.ml.telemetry_anomaly import telemetry_service
from app.models.schemas import TelemetryFaultRequest, TelemetrySample

router = APIRouter(prefix="/api", tags=["Telemetry"])


@router.post("/telemetry/fault")
def inject_telemetry_fault(payload: TelemetryFaultRequest) -> dict[str, str]:
    """Inject or clear a simulated spacecraft subsystem fault."""
    telemetry_service.set_fault(payload.fault_type)
    return {"active_fault": payload.fault_type}


@router.get("/telemetry/snapshot", response_model=list[TelemetrySample])
def get_telemetry_snapshot() -> list[TelemetrySample]:
    """Return a batch of recent scored telemetry samples."""
    return [telemetry_service.next_sample() for _ in range(12)]


@router.websocket("/telemetry/stream")
async def telemetry_stream(websocket: WebSocket) -> None:
    """Stream real-time 5-channel telemetry with IsolationForest + Autoencoder anomaly scores."""
    await websocket.accept()
    try:
        while True:
            sample = telemetry_service.next_sample()
            await websocket.send_json(sample.model_dump())
            await asyncio.sleep(0.75)
    except WebSocketDisconnect:
        return
