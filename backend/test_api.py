"""Exercise the FastAPI routes end-to-end with the NHC/IBTrACS calls
monkeypatched, since this sandbox can't reach ftp.nhc.noaa.gov or
ncei.noaa.gov. Run with: python test_api.py
"""
import gzip
import io
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.models import StormDetail, StormSummary, TrackPoint
from test_atcf_parser import build_sample_deck

client = TestClient(app)

FAKE_HURRICANE = StormSummary(
    atcf_id="AL092026",
    name="MILTON",
    classification="HU",
    intensity_kt=65,
    pressure_mb=985,
    lat=25.1,
    lon=-84.0,
    movement_dir_deg=310,
    movement_speed_kt=12,
    last_update="2026-09-15T00:00:00Z",
    basin="AL",
    category="hurricane",
    has_model_guidance=True,
)

FAKE_TYPHOON_SUMMARY = StormSummary(
    atcf_id="2026236N14142",
    name="KROVANH",
    classification="TY",
    intensity_kt=80,
    pressure_mb=970,
    lat=15.0,
    lon=139.5,
    last_update="2026-08-20T12:00:00Z",
    basin="WP",
    category="typhoon",
    has_model_guidance=False,
)
FAKE_TYPHOON_DETAIL = StormDetail(
    **FAKE_TYPHOON_SUMMARY.model_dump(),
    tracks=[],
    best_track=[
        TrackPoint(tau=0, lat=14.1, lon=142.3, valid_time="2026-08-20T00:00:00Z", max_wind_kt=35),
        TrackPoint(tau=0, lat=15.0, lon=139.5, valid_time="2026-08-20T12:00:00Z", max_wind_kt=80),
    ],
)


def gzip_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as gz:
        gz.write(text.encode("utf-8"))
    return buf.getvalue()


def main():
    print("GET /api/health ->", client.get("/api/health").json())

    with (
        patch("app.main.fetch_active_storms", new=AsyncMock(return_value=[FAKE_HURRICANE])),
        patch(
            "app.main.fetch_active_typhoons_and_cyclones",
            new=AsyncMock(
                return_value=([FAKE_TYPHOON_SUMMARY], {"2026236N14142": FAKE_TYPHOON_DETAIL})
            ),
        ),
    ):
        # Merged listing: hurricane + typhoon together.
        resp = client.get("/api/storms")
        print("GET /api/storms ->", resp.status_code, [s["atcf_id"] for s in resp.json()])
        assert resp.status_code == 200
        ids = {s["atcf_id"] for s in resp.json()}
        assert ids == {"AL092026", "2026236N14142"}
        by_id = {s["atcf_id"]: s for s in resp.json()}
        assert by_id["AL092026"]["category"] == "hurricane"
        assert by_id["AL092026"]["has_model_guidance"] is True
        assert by_id["2026236N14142"]["category"] == "typhoon"
        assert by_id["2026236N14142"]["has_model_guidance"] is False

        # unknown storm -> 404
        resp = client.get("/api/storms/AL999999")
        print("GET /api/storms/AL999999 ->", resp.status_code)
        assert resp.status_code == 404

        # Hurricane detail still goes through the ATCF a-deck path.
        with patch(
            "app.main.fetch_a_deck_raw",
            new=AsyncMock(return_value=build_sample_deck()),
        ):
            resp = client.get("/api/storms/AL092026")
            print("GET /api/storms/AL092026 ->", resp.status_code)
            body = resp.json()
            assert resp.status_code == 200
            assert body["name"] == "MILTON"
            assert len(body["tracks"]) == 3
            assert len(body["best_track"]) == 3
            print(f"  tracks: {[t['model_id'] for t in body['tracks']]}")

            resp2 = client.get("/api/storms/AL092026/tracks")
            assert resp2.status_code == 200
            assert len(resp2.json()["tracks"]) == 3
            print("GET /api/storms/AL092026/tracks -> ok, cache path exercised")

        # Typhoon detail comes straight from the pre-computed IBTrACS dict -
        # no model tracks, just track history.
        resp = client.get("/api/storms/2026236N14142")
        print("GET /api/storms/2026236N14142 ->", resp.status_code)
        body = resp.json()
        assert resp.status_code == 200
        assert body["name"] == "KROVANH"
        assert body["category"] == "typhoon"
        assert body["tracks"] == []
        assert len(body["best_track"]) == 2

    print("\nAll API tests passed.")


if __name__ == "__main__":
    main()
