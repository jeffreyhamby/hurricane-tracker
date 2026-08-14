"""Hurricane tracker API.

Endpoints:
  GET /api/health                     - liveness check
  GET /api/storms                     - active storms across all categories (summary list)
  GET /api/storms/{id}                - one storm + model tracks (hurricanes) or track
                                         history (typhoons/cyclones) + best track
  GET /api/storms/{id}/tracks         - just the tracks (lighter payload)

Two upstream sources are merged for /api/storms:
  - NHC/ATCF (nhc.py, atcf.py): Atlantic/E-Pacific/C-Pacific hurricanes, with
    full multi-model forecast guidance.
  - IBTrACS (ibtracs.py): Western Pacific typhoons and Indian Ocean/Southern
    Hemisphere cyclones. Track history only - see ibtracs.py for why full
    model guidance isn't available for these basins.

All upstream data is cached briefly in-memory (see cache.py) so repeated
map interactions don't repeatedly hit these servers.
"""
from __future__ import annotations

import logging
import os

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .atcf import fetch_a_deck_raw, parse_a_deck
from .cache import cache
from .ibtracs import fetch_active_typhoons_and_cyclones
from .models import StormDetail, StormSummary
from .nhc import fetch_active_storms

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("hurricane_tracker")

STORMS_TTL = float(os.getenv("STORMS_CACHE_TTL_SECONDS", "120"))
TRACKS_TTL = float(os.getenv("TRACKS_CACHE_TTL_SECONDS", "300"))
# IBTrACS itself only updates a few times a week, so there's no need to
# poll it as aggressively as NHC's near-realtime feeds.
IBTRACS_TTL = float(os.getenv("IBTRACS_CACHE_TTL_SECONDS", "1800"))

ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS", "http://localhost:4200,http://127.0.0.1:4200"
).split(",")

app = FastAPI(
    title="Hurricane Tracker API",
    description="Live tropical cyclone positions and forecast tracks, sourced from "
    "the National Hurricane Center / ATCF (hurricanes) and NOAA IBTrACS "
    "(typhoons and cyclones).",
    version="1.1.0",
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


async def _load_hurricanes() -> list[StormSummary]:
    async with get_http_client() as client:
        try:
            return await fetch_active_storms(client)
        except httpx.HTTPError as exc:
            logger.exception("Failed to fetch active storms from NHC")
            raise HTTPException(
                status_code=502, detail=f"Could not reach NHC: {exc}"
            ) from exc


async def _load_ibtracs() -> tuple[list[StormSummary], dict[str, StormDetail]]:
    async def _load() -> tuple[list[StormSummary], dict[str, StormDetail]]:
        async with get_http_client() as client:
            try:
                return await fetch_active_typhoons_and_cyclones(client)
            except httpx.HTTPError:
                # Degrade gracefully: if IBTrACS is unreachable, typhoons and
                # cyclones just don't show up - hurricanes (the primary,
                # better-supported data source) should still work fine.
                logger.exception("Failed to fetch IBTrACS active list; continuing without it")
                return [], {}

    return await cache.get_or_set("ibtracs_active", IBTRACS_TTL, _load)


@app.get("/api/storms", response_model=list[StormSummary])
async def list_storms() -> list[StormSummary]:
    hurricanes = await cache.get_or_set("active_storms", STORMS_TTL, _load_hurricanes)
    typhoons_and_cyclones, _ = await _load_ibtracs()
    return [*hurricanes, *typhoons_and_cyclones]


async def _load_hurricane_detail(atcf_id: str, summary: StormSummary) -> StormDetail:
    async with get_http_client() as client:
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


async def _load_storm_detail(storm_id: str) -> StormDetail:
    storm_id = storm_id.upper()

    hurricanes = await cache.get_or_set("active_storms", STORMS_TTL, _load_hurricanes)
    hurricane_summary = next((s for s in hurricanes if s.atcf_id == storm_id), None)
    if hurricane_summary is not None:
        return await _load_hurricane_detail(storm_id, hurricane_summary)

    _, ibtracs_details = await _load_ibtracs()
    detail = ibtracs_details.get(storm_id)
    if detail is not None:
        return detail

    raise HTTPException(
        status_code=404,
        detail=f"'{storm_id}' is not currently an active storm. "
        "Call GET /api/storms for valid ids.",
    )


@app.get("/api/storms/{storm_id}", response_model=StormDetail)
async def get_storm(storm_id: str) -> StormDetail:
    return await cache.get_or_set(
        f"storm_detail_{storm_id.upper()}", TRACKS_TTL, lambda: _load_storm_detail(storm_id)
    )


@app.get("/api/storms/{storm_id}/tracks")
async def get_storm_tracks(storm_id: str) -> dict:
    detail = await cache.get_or_set(
        f"storm_detail_{storm_id.upper()}", TRACKS_TTL, lambda: _load_storm_detail(storm_id)
    )
    return {
        "atcf_id": detail.atcf_id,
        "tracks": [t.model_dump() for t in detail.tracks],
        "best_track": [p.model_dump() for p in detail.best_track],
    }
