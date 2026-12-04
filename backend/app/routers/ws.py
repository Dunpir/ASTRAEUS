"""WebSocket endpoint for live conjunction alert feed."""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.avoidance import avoidance_service
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service

router = APIRouter(tags=["WebSockets"])


@router.websocket("/ws/alerts")
async def alerts_websocket(websocket: WebSocket) -> None:
    """Stream ranked conjunction alerts with live refresh ticks."""
    await websocket.accept()
    try:
        window = float(websocket.query_params.get("window", "12"))
        threshold = float(websocket.query_params.get("threshold", "10"))
        # Initial snapshot
        res = conjunction_service.detect(
            catalog=catalog_service,
            window_hours=window,
            threshold_km=threshold,
        )
        await websocket.send_json(
            {
                "type": "snapshot",
                "generated_at_utc": res.generated_at_utc,
                "total_events": res.total_events,
                "events": [e.model_dump() for e in res.events[:25]],
            }
        )

        tick = 0
        while True:
            await asyncio.sleep(5.0)
            tick += 1
            if res.events:
                # Emit heartbeat / incremental alert highlight to keep live stream responsive
                top_idx = tick % min(len(res.events), 8)
                await websocket.send_json(
                    {
                        "type": "pulse",
                        "tick": tick,
                        "highlighted_event_id": res.events[top_idx].id,
                        "total_events": res.total_events,
                    }
                )
    except WebSocketDisconnect:
        return


@router.websocket("/ws/rl/train")
async def rl_train_websocket(websocket: WebSocket) -> None:
    """Stream PPO retraining reward curve over WebSocket."""
    await websocket.accept()
    try:
        fuel_w = float(websocket.query_params.get("fuel_weight", "1.0"))
        clear_w = float(websocket.query_params.get("clearance_weight", "1.0"))
        dev_w = float(websocket.query_params.get("deviation_weight", "1.0"))
        for pt in avoidance_service.retrain_stream(
            total_timesteps=4096,
            fuel_weight=fuel_w,
            clearance_weight=clear_w,
            deviation_weight=dev_w,
        ):
            await websocket.send_json({"type": "progress", **pt.model_dump()})
            await asyncio.sleep(0.05)
        await websocket.send_json({"type": "complete"})
    except WebSocketDisconnect:
        return
