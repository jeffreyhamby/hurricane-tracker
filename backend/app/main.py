"""Hurricane tracker API.

Endpoints:
  GET /api/health                     - liveness check
  GET /api/storms                     - active storms (summary list)
  GET /api/storms/{atcf_id}           - one storm + every model track + best track
  GET /api/storms/{atcf_id}/tracks    - just the model tracks (lighter payload)

All upstream NHC/ATCF data is cached briefly in-memory (see cache.py) so
repeated map interactions don't repeatedly hit NHC's servers.
"""
from __future__ import annotations

import logging
import os

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .atcf import fetch_a_deck_raw, parse_a_deck
from .cache import cache
from .models import StormDetail, StormSummary
from .nhc import fetch_active_storms

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("hurricane_tracker")

STORMS_TTL = float(os.getenv("STORMS_CACHE_TTL_SECONDS", "120"))
TRACKS_TTL = float(os.getenv("TRACKS_CACHE_TTL_SECONDS", "300"))

ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS", "http://localhost:4200,http://127.0.0.1:4200"
).split(",")

app = FastAPI(
    title="Hurricane Tracker API",
    description="Live tropical cyclone positions and multi-model forecast tracks, "
    "sourced from the National Hurricane Center / ATCF.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        headers={"User-Agent": "hurricane-tracker/1.0 (educational project)"}
    )


@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/api/storms", response_model=list[StormSummary])
async def list_storms() -> list[StormSummary]:
    async def _load() -> list[StormSummary]:
        async with get_http_client() as client:
            try:
                return await fetch_active_storms(client)
            except httpx.HTTPError as exc:
                logger.exception("Failed to fetch active storms")
                raise HTTPException(
                    status_code=502, detail=f"Could not reach NHC: {exc}"
                ) from exc

    return await cache.get_or_set("active_storms", STORMS_TTL, _load)


async def _load_storm_detail(atcf_id: str) -> StormDetail:
    atcf_id = atcf_id.upper()

    async with get_http_client() as client:
        try:
            summaries = await fetch_active_storms(client)
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502, detail=f"Could not reach NHC: {exc}"
            ) from exc

        summary = next((s for s in summaries if s.atcf_id == atcf_id), None)
        if summary is None:
            raise HTTPException(
                status_code=404,
                detail=f"'{atcf_id}' is not currently an active storm. "
                "Call GET /api/storms for valid ids.",
            )

        try:
            raw_deck = await fetch_a_deck_raw(client, atcf_id)
        except httpx.HTTPError as exc:
            logger.exception("Failed to fetch a-deck for %s", atcf_id)
            raise HTTPException(
                status_code=502,
                detail=f"Could not fetch model track data for {atcf_id}: {exc}",
            ) from exc

    tracks, best_track = parse_a_deck(raw_deck)

    return StormDetail(**summary.model_dump(), tracks=tracks, best_track=best_track)


@app.get("/api/storms/{atcf_id}", response_model=StormDetail)
async def get_storm(atcf_id: str) -> StormDetail:
    return await cache.get_or_set(
        f"storm_detail_{atcf_id.upper()}", TRACKS_TTL, lambda: _load_storm_detail(atcf_id)
    )


@app.get("/api/storms/{atcf_id}/tracks")
async def get_storm_tracks(atcf_id: str) -> dict:
    detail = await cache.get_or_set(
        f"storm_detail_{atcf_id.upper()}", TRACKS_TTL, lambda: _load_storm_detail(atcf_id)
    )
    return {
        "atcf_id": detail.atcf_id,
        "tracks": [t.model_dump() for t in detail.tracks],
        "best_track": [p.model_dump() for p in detail.best_track],
    }
