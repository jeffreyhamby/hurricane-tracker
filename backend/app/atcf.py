"""Fetch and parse ATCF 'a-deck' objective aid files from NHC.

The a-deck files (https://ftp.nhc.noaa.gov/atcf/aid_public/) contain, for
every forecast cycle of a storm, one line per contributing model/technique
(GFS, ECMWF, HWRF, the NHC official forecast, consensus aids, ...) and one
line per forecast lead time (TAU) for that model. This is exactly the
"spaghetti model" data every hurricane site draws on the map - we just
parse it directly instead of scraping an image.

Format reference: National Hurricane Center / NRL ATCF file format
(https://ftp.nhc.noaa.gov/atcf/docs/atcf-formats.pdf), "a-deck" (aid) records.
"""
from __future__ import annotations

import gzip
import io
from datetime import datetime, timezone

import httpx

from .models import ModelTrack, TrackPoint

ATCF_BASE_URL = "https://ftp.nhc.noaa.gov/atcf/aid_public"

# Human-friendly names for the most common ATCF technique ids.
# Anything not in this map is shown using its raw ATCF id, so no model is
# ever silently dropped just because it's missing from this table.
MODEL_NAMES: dict[str, str] = {
    "OFCL": "NHC Official Forecast",
    "OFCI": "NHC Official Forecast (interpolated)",
    "CARQ": "Current / Best Track (observed)",
    "AVNO": "GFS",
    "AVNI": "GFS (interpolated)",
    "GFSO": "GFS",
    "GFSI": "GFS (interpolated)",
    "EMX": "ECMWF",
    "EMXI": "ECMWF (interpolated)",
    "ECMW": "ECMWF",
    "UKM": "UKMET",
    "UKMI": "UKMET (interpolated)",
    "UKX": "UKMET",
    "UKXI": "UKMET (interpolated)",
    "CMC": "CMC (Canadian)",
    "CMCI": "CMC (Canadian, interpolated)",
    "NVGM": "NAVGEM",
    "NVGI": "NAVGEM (interpolated)",
    "HWRF": "HWRF",
    "HMON": "HMON",
    "COTC": "COAMPS-TC",
    "CTCX": "COAMPS-TC",
    "TVCN": "TVCN Consensus",
    "TVCE": "TVCE Early Consensus",
    "TVCC": "TVCC Corrected Consensus",
    "GFEX": "GFS Ensemble Mean",
    "AEMN": "GEFS Ensemble Mean",
    "EEMN": "ECMWF Ensemble Mean",
    "FSSE": "FSU Superensemble",
    "HCCA": "HFIP Corrected Consensus",
    "IVCN": "Intensity Consensus",
    "DSHP": "SHIPS (statistical intensity)",
    "LGEM": "LGEM (statistical intensity)",
}

# Techniques that represent the official forecast / best-track line rather
# than an independent numerical model, so the frontend can style them
# distinctly (thicker line, always-on, etc).
OFFICIAL_TECHS = {"OFCL", "OFCI"}
BEST_TRACK_TECHS = {"CARQ"}
CONSENSUS_TECHS = {
    "TVCN",
    "TVCE",
    "TVCC",
    "GFEX",
    "AEMN",
    "EEMN",
    "FSSE",
    "HCCA",
    "IVCN",
}


def model_name_for(tech: str) -> str:
    return MODEL_NAMES.get(tech, tech)


def _parse_latlon(raw: str, positive: str) -> float | None:
    """Parse an ATCF lat/lon field like '251N' or '0800W' into signed degrees."""
    raw = raw.strip()
    if not raw:
        return None
    sign_char = raw[-1].upper()
    digits = raw[:-1]
    if not digits.isdigit():
        return None
    value = int(digits) / 10.0
    if sign_char not in (positive, _opposite(positive)):
        return None
    return value if sign_char == positive else -value


def _opposite(hemi: str) -> str:
    return {"N": "S", "S": "N", "E": "W", "W": "E"}[hemi]


def atcf_id_to_deck_id(atcf_id: str) -> str:
    """Convert an id like 'AL092026' (from CurrentStorms.json) to the
    lowercase 'al092026' form used in ATCF deck filenames."""
    return atcf_id.strip().lower()


async def fetch_a_deck_raw(client: httpx.AsyncClient, atcf_id: str) -> str:
    deck_id = atcf_id_to_deck_id(atcf_id)
    url = f"{ATCF_BASE_URL}/a{deck_id}.dat.gz"
    resp = await client.get(url, timeout=20.0)
    resp.raise_for_status()
    with gzip.GzipFile(fileobj=io.BytesIO(resp.content)) as gz:
        return gz.read().decode("utf-8", errors="ignore")


def parse_a_deck(raw_text: str) -> tuple[list[ModelTrack], list[TrackPoint]]:
    """Parse raw a-deck text into (model forecast tracks, best-track history).

    Only the *latest available cycle* for each technique is kept for the
    forecast tracks, since that's what you want superimposed "right now" -
    older cycles are still in the file but would just clutter the map.
    Best-track (CARQ, TAU=0) points are kept across all cycles so we can
    draw the storm's recent observed path.
    """
    # tech -> list of raw rows (dicts)
    rows_by_tech: dict[str, list[dict]] = {}

    for line in raw_text.splitlines():
        if not line.strip():
            continue
        fields = [f.strip() for f in line.split(",")]
        if len(fields) < 8:
            continue
        try:
            basin = fields[0]
            cy = fields[1]
            date_str = fields[2]
            tech = fields[4]
            tau = int(fields[5]) if fields[5] else 0
            lat = _parse_latlon(fields[6], "N")
            lon = _parse_latlon(fields[7], "E")
            vmax = float(fields[8]) if len(fields) > 8 and fields[8] else None
            mslp = float(fields[9]) if len(fields) > 9 and fields[9] else None
            storm_type = fields[10] if len(fields) > 10 else None
            # Wind radii: fields 11–16 may appear on separate lines per wind threshold
            rad_kt = int(fields[11]) if len(fields) > 11 and fields[11] else None
            rad1 = float(fields[13]) if len(fields) > 13 and fields[13] else None
            rad2 = float(fields[14]) if len(fields) > 14 and fields[14] else None
            rad3 = float(fields[15]) if len(fields) > 15 and fields[15] else None
            rad4 = float(fields[16]) if len(fields) > 16 and fields[16] else None
            storm_name = fields[27].strip() if len(fields) > 27 else None
        except (ValueError, IndexError):
            continue

        if lat is None or lon is None:
            continue

        rows_by_tech.setdefault(tech, []).append(
            {
                "basin": basin,
                "cy": cy,
                "date": date_str,
                "tau": tau,
                "lat": lat,
                "lon": lon,
                "vmax": vmax,
                "mslp": mslp,
                "storm_type": storm_type,
                "storm_name": storm_name,
                "rad_kt": rad_kt,
                "rad1": rad1,
                "rad2": rad2,
                "rad3": rad3,
                "rad4": rad4,
            }
        )

    forecast_tracks: list[ModelTrack] = []
    best_track_points: list[TrackPoint] = []

    for tech, rows in rows_by_tech.items():
        if tech in BEST_TRACK_TECHS:
            # Best-track / current position history: one point per cycle (tau==0),
            # sorted chronologically, deduplicated by date.
            seen_dates: set[str] = set()
            zero_tau_rows = sorted(
                (r for r in rows if r["tau"] == 0), key=lambda r: r["date"]
            )
            for r in zero_tau_rows:
                if r["date"] in seen_dates:
                    continue
                seen_dates.add(r["date"])
                best_track_points.append(
                    TrackPoint(
                        tau=0,
                        lat=r["lat"],
                        lon=r["lon"],
                        valid_time=_to_iso(r["date"]),
                        max_wind_kt=r["vmax"],
                        min_pressure_mb=r["mslp"],
                        storm_type=r["storm_type"],
                    )
                )
            continue

        latest_date = max(r["date"] for r in rows)
        latest_rows = [r for r in rows if r["date"] == latest_date]
        latest_rows.sort(key=lambda r: r["tau"])

        # Group by tau — each lead time can appear on multiple rows (one per wind
        # threshold: 34, 50, 64 kt) carrying different radius quadrant values.
        rows_by_tau: dict[int, list[dict]] = {}
        for r in latest_rows:
            rows_by_tau.setdefault(r["tau"], []).append(r)

        points: list[TrackPoint] = []
        for tau in sorted(rows_by_tau.keys()):
            primary = rows_by_tau[tau][0]
            points.append(
                TrackPoint(
                    tau=tau,
                    lat=primary["lat"],
                    lon=primary["lon"],
                    valid_time=_to_iso(latest_date, hours_offset=tau),
                    max_wind_kt=primary["vmax"],
                    min_pressure_mb=primary["mslp"],
                    storm_type=primary["storm_type"],
                    radius_nm=_extract_radius(rows_by_tau[tau]),
                )
            )

        if not points:
            continue

        forecast_tracks.append(
            ModelTrack(
                model_id=tech,
                model_name=model_name_for(tech),
                init_time=_to_iso(latest_date),
                is_official=tech in OFFICIAL_TECHS,
                is_consensus=tech in CONSENSUS_TECHS,
                points=points,
            )
        )

    # Official forecast and biggest consensus models first, then alphabetical.
    def sort_key(t: ModelTrack) -> tuple[int, str]:
        if t.is_official:
            return (0, t.model_id)
        if t.is_consensus:
            return (1, t.model_id)
        return (2, t.model_id)

    forecast_tracks.sort(key=sort_key)
    return forecast_tracks, best_track_points


def _extract_radius(rows: list[dict]) -> float | None:
    """Return the average 34-kt wind radius (nm) from a group of rows sharing
    the same tau.  Falls back to the 50-kt or 64-kt threshold if 34 kt is
    absent.  Returns None when no usable radius data is present."""
    for threshold in (34, 50, 64):
        for r in rows:
            if r.get("rad_kt") != threshold:
                continue
            valid = [v for k in ("rad1", "rad2", "rad3", "rad4")
                     if (v := r.get(k)) is not None and v > 0]
            if valid:
                return round(sum(valid) / len(valid), 1)
    return None


def _to_iso(date_str: str, hours_offset: int = 0) -> str | None:
    """ATCF date fields are YYYYMMDDHH (UTC). Convert to ISO8601, optionally
    offsetting by a forecast lead time in hours."""
    try:
        dt = datetime.strptime(date_str, "%Y%m%d%H").replace(tzinfo=timezone.utc)
    except ValueError:
        return None
    if hours_offset:
        from datetime import timedelta

        dt = dt + timedelta(hours=hours_offset)
    return dt.isoformat()
