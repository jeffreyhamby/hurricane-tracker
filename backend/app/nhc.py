"""Fetch the list of currently active storms from NHC.

Source: https://www.nhc.noaa.gov/CurrentStorms.json
This is the same feed that drives the "Active Storms" panel on
nhc.noaa.gov, and it's kept intentionally small/high-level - just enough
to populate a storm picker. Track detail comes from atcf.py instead.
"""
from __future__ import annotations

import httpx

from .models import StormSummary

CURRENT_STORMS_URL = "https://www.nhc.noaa.gov/CurrentStorms.json"


def _first(d: dict, *keys: str):
    for k in keys:
        if k in d and d[k] not in (None, ""):
            return d[k]
    return None


def _to_float(value) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


async def fetch_active_storms(client: httpx.AsyncClient) -> list[StormSummary]:
    resp = await client.get(CURRENT_STORMS_URL, timeout=15.0)
    resp.raise_for_status()
    data = resp.json()

    raw_storms = data.get("activeStorms", []) if isinstance(data, dict) else []
    storms: list[StormSummary] = []

    for raw in raw_storms:
        atcf_id = _first(raw, "id", "atcfId", "atcf_id", "binNumber")
        if not atcf_id:
            continue
        name = _first(raw, "name", "tcName") or atcf_id

        storms.append(
            StormSummary(
                atcf_id=str(atcf_id).upper(),
                name=str(name),
                classification=_first(raw, "classification", "tcType"),
                intensity_kt=_to_float(_first(raw, "intensity", "maxWind")),
                pressure_mb=_to_float(_first(raw, "pressure", "minPressure")),
                lat=_to_float(_first(raw, "latitudeNumeric", "latitude")),
                lon=_to_float(_first(raw, "longitudeNumeric", "longitude")),
                movement_dir_deg=_to_float(_first(raw, "movementDirNumeric", "movementDir")),
                movement_speed_kt=_to_float(_first(raw, "movementSpeedNumeric", "movementSpeed")),
                last_update=_first(raw, "lastUpdate"),
                basin=_first(raw, "basin"),
                category="hurricane",
                has_model_guidance=True,
            )
        )

    return storms
