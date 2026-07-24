"""Exercise the FastAPI routes end-to-end with the NHC calls monkeypatched,
since this sandbox can't reach ftp.nhc.noaa.gov. Run with: python test_api.py
"""
import gzip
import io
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.models import StormSummary
from test_atcf_parser import build_sample_deck

client = TestClient(app)

FAKE_SUMMARY = StormSummary(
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
)


def gzip_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as gz:
        gz.write(text.encode("utf-8"))
    return buf.getvalue()


def main():
    print("GET /api/health ->", client.get("/api/health").json())

    with patch("app.main.fetch_active_storms", new=AsyncMock(return_value=[FAKE_SUMMARY])):
        resp = client.get("/api/storms")
        print("GET /api/storms ->", resp.status_code, resp.json())
        assert resp.status_code == 200
        assert resp.json()[0]["atcf_id"] == "AL092026"

        # unknown storm -> 404
        resp = client.get("/api/storms/AL999999")
        print("GET /api/storms/AL999999 ->", resp.status_code)
        assert resp.status_code == 404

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

    print("\nAll API tests passed.")


if __name__ == "__main__":
    main()
