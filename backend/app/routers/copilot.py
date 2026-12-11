"""AI Mission Copilot natural language command & Neerja TTS endpoints."""
from __future__ import annotations

from collections import OrderedDict

import edge_tts
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.models.schemas import CopilotRequest, CopilotResponse
from app.services.catalog import catalog_service
from app.services.conjunctions import conjunction_service
from app.services.copilot import copilot_service

router = APIRouter(prefix="/api", tags=["AI Copilot"])

NEERJA_VOICE = "en-IN-NeerjaNeural"
MAX_TTS_CACHE = 48
_tts_cache: OrderedDict[str, bytes] = OrderedDict()


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


@router.post("/copilot", response_model=CopilotResponse)
def query_copilot(payload: CopilotRequest) -> CopilotResponse:
    """Parse mission command and return plain-English answer + UI actions."""
    return copilot_service.handle(payload, catalog_service, conjunction_service)


@router.post("/copilot/tts")
async def synthesize_neerja_voice(payload: TtsRequest) -> Response:
    """Synthesize Copilot reply audio using free Microsoft Edge Neerja (en-IN-NeerjaNeural) voice."""
    key = payload.text.strip()
    if key in _tts_cache:
        _tts_cache.move_to_end(key)
        return Response(
            content=_tts_cache[key],
            media_type="audio/mpeg",
            headers={"X-TTS-Voice": NEERJA_VOICE, "X-TTS-Cache": "HIT"},
        )

    try:
        communicate = edge_tts.Communicate(key, NEERJA_VOICE, rate="+4%")
        chunks: list[bytes] = []
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise RuntimeError("Empty audio stream returned")
        _tts_cache[key] = audio_bytes
        if len(_tts_cache) > MAX_TTS_CACHE:
            _tts_cache.popitem(last=False)
        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers={"X-TTS-Voice": NEERJA_VOICE, "X-TTS-Cache": "MISS"},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Neerja online TTS unavailable ({exc}); client will use local Web Speech fallback.",
        ) from exc
