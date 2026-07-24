"""Pydantic schemas returned by the API."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class TrackPoint(BaseModel):
    """A single forecast (or best-track) position for a model, at one lead time."""

    tau: int = Field(..., description="Forecast lead time in hours from the model init time")
    lat: float
    lon: float
    valid_time: Optional[str] = Field(None, description="ISO8601 valid time for this point, if known")
    max_wind_kt: Optional[float] = None
    min_pressure_mb: Optional[float] = None
    storm_type: Optional[str] = Field(None, description="ATCF storm type code, e.g. HU, TS, TD, EX")
    radius_nm: Optional[float] = Field(None, description="Average 34-kt wind radius in nautical miles, if available")


class ModelTrack(BaseModel):
    """The full forecast track produced by a single objective/consensus model for one cycle."""

    model_id: str = Field(..., description="ATCF technique/model id, e.g. OFCL, AVNO, EMXI, HWRF")
    model_name: str = Field(..., description="Human readable model name")
    init_time: Optional[str] = Field(None, description="ISO8601 model initialization (cycle) time")
    is_official: bool = False
    is_consensus: bool = False
    points: list[TrackPoint]


class StormSummary(BaseModel):
    """Lightweight summary of an active storm, used for the storm picker."""

    atcf_id: str = Field(..., description="ATCF storm id, e.g. AL092026")
    name: str
    classification: Optional[str] = None
    intensity_kt: Optional[float] = None
    pressure_mb: Optional[float] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    movement_dir_deg: Optional[float] = None
    movement_speed_kt: Optional[float] = None
    last_update: Optional[str] = None
    basin: Optional[str] = None


class StormDetail(StormSummary):
    """Active storm plus every model track currently available for it."""

    tracks: list[ModelTrack] = []
    best_track: list[TrackPoint] = []
