"""Fetch currently-active typhoons and cyclones from NOAA's IBTrACS.

Source: NOAA/NCEI International Best Track Archive for Climate Stewardship
(IBTrACS) "ACTIVE" list - the same global best-track dataset NHC's own
Atlantic/Pacific data eventually feeds into, just scoped down to whatever
storms are active right now, worldwide.

  https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ACTIVE.list.v04r01.csv

Why this instead of JTWC directly: JTWC (the US agency responsible for
typhoons and Indian Ocean/Southern Hemisphere cyclones) does maintain a
multi-model forecast repository like NHC's ATCF a-decks, but - per JTWC's
own documentation - that data is not publicly available in real time due
to data-sharing agreements with the contributing weather-model providers.
Their only public products are free-text warning bulletins, not a
machine-readable forecast feed. IBTrACS is the best public substitute:
official, global, but track-history only (no forecast models) and updated
a few times a week rather than continuously - see NOTES below and the
`has_model_guidance` / `category` fields on StormSummary.

NOTE: IBTrACS is explicitly NOT intended by NOAA for real-time
life-safety decisions - it's a research/climate-stewardship product.
For that reason this module is only used for basins NHC doesn't cover.
"""
from __future__ import annotations

import csv
import io
from collections import defaultdict

import httpx

from .models import StormDetail, StormSummary, TrackPoint

IBTRACS_ACTIVE_URL = (
    "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs"
    "/v04r01/access/csv/ibtracs.ACTIVE.list.v04r01.csv"
)

# NA (North Atlantic) and EP (Eastern/Central Pacific) are NHC's own area of
# responsibility and are already covered - in far more detail - by nhc.py /
# atcf.py. We only pull the basins NHC doesn't handle.
BASIN_TO_CATEGORY = {
    "WP": "typhoon",  # Western North Pacific
    "NI": "cyclone",  # North Indian Ocean (Bay of Bengal / Arabian Sea)
    "SI": "cyclone",  # South Indian Ocean
    "SP": "cyclone",  # South Pacific
    "SA": "cyclone",  # South Atlantic (rare, but IBTrACS tracks it)
}


def _to_float(value: str | None) -> float | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    try:
        return float(value)
    except ValueError:
        return None


async def fetch_active_typhoons_and_cyclones(
    client: httpx.AsyncClient,
) -> tuple[list[StormSummary], dict[str, StormDetail]]:
    """Returns (summaries for the storm picker, full detail keyed by SID).

    Detail is computed here (not lazily per-request) since we already have
    to download and group the whole CSV to build the summaries - there's no
    cheaper "just get one storm" request against this dataset.
    """
    resp = await client.get(IBTRACS_ACTIVE_URL, timeout=30.0)
    resp.raise_for_status()

    # IBTrACS CSV has a units row immediately after the header, which isn't
    # data and must be skipped or every column parses as garbage.
    lines = resp.text.splitlines()
    if len(lines) < 3:
        return [], {}
    reader = csv.DictReader([lines[0], *lines[2:]])

    rows_by_sid: dict[str, list[dict]] = defaultdict(list)
    for row in reader:
        basin = (row.get("BASIN") or "").strip()
        if basin not in BASIN_TO_CATEGORY:
            continue
        sid = (row.get("SID") or "").strip()
        if not sid:
            continue
        rows_by_sid[sid].append(row)

    summaries: list[StormSummary] = []
    details: dict[str, StormDetail] = {}

    for sid, rows in rows_by_sid.items():
        rows.sort(key=lambda r: r.get("ISO_TIME", ""))
        latest = rows[-1]
        basin = (latest.get("BASIN") or "").strip()
        category = BASIN_TO_CATEGORY.get(basin, "cyclone")
        name = (latest.get("NAME") or sid).strip() or sid
        if name.upper() == "NOT_NAMED":
            name = f"Unnamed ({sid})"

        points: list[TrackPoint] = []
        for row in rows:
            lat = _to_float(row.get("LAT"))
            lon = _to_float(row.get("LON"))
            if lat is None or lon is None:
                continue
            points.append(
                TrackPoint(
                    tau=0,
                    lat=lat,
                    lon=lon,
                    valid_time=_to_iso(row.get("ISO_TIME")),
                    max_wind_kt=_to_float(row.get("WMO_WIND")),
                    min_pressure_mb=_to_float(row.get("WMO_PRES")),
                    storm_type=(row.get("NATURE") or "").strip() or None,
                )
            )

        if not points:
            continue

        summary = StormSummary(
            atcf_id=sid,
            name=name,
            classification=(latest.get("NATURE") or "").strip() or None,
            intensity_kt=points[-1].max_wind_kt,
            pressure_mb=points[-1].min_pressure_mb,
            lat=points[-1].lat,
            lon=points[-1].lon,
            movement_dir_deg=None,
            movement_speed_kt=None,
            last_update=points[-1].valid_time,
            basin=basin,
            category=category,
            has_model_guidance=False,
        )
        summaries.append(summary)
        details[sid] = StormDetail(**summary.model_dump(), tracks=[], best_track=points)

    return summaries, details


def _to_iso(value: str | None) -> str | None:
    """IBTrACS ISO_TIME is already 'YYYY-MM-DD HH:MM:SS' UTC - just needs
    the space turned into a 'T' to be strictly ISO8601."""
    if not value:
        return None
    value = value.strip()
    if not value:
        return None
    return value.replace(" ", "T") + ("Z" if not value.endswith("Z") else "")
