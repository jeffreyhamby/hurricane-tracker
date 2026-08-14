"""Quick sanity check for app.ibtracs.fetch_active_typhoons_and_cyclones's
parsing logic, using a synthetic CSV shaped like the real IBTrACS ACTIVE
file (including its units row, which must be skipped).
Run with: python test_ibtracs_parser.py
"""
import asyncio
from unittest.mock import AsyncMock, MagicMock

from app.ibtracs import fetch_active_typhoons_and_cyclones

HEADER = "SID,BASIN,NAME,ISO_TIME,LAT,LON,WMO_WIND,WMO_PRES,NATURE"
UNITS_ROW = ",,,,degrees_north,degrees_east,kts,mb,"

ROWS = [
    # A Western Pacific typhoon - three positions over time (should become
    # a track-history entry, category "typhoon").
    "2026236N14142,WP,KROVANH,2026-08-20 00:00:00,14.1,142.3,35,1000,TS",
    "2026236N14142,WP,KROVANH,2026-08-20 06:00:00,14.5,141.0,55,990,TS",
    "2026236N14142,WP,KROVANH,2026-08-20 12:00:00,15.0,139.5,80,970,TY",
    # A North Indian Ocean cyclone (category "cyclone").
    "2026228N10088,NI,ASNA,2026-08-24 00:00:00,10.2,88.1,45,995,TS",
    "2026228N10088,NI,ASNA,2026-08-24 12:00:00,11.0,86.5,60,985,TS",
    # An Atlantic storm - must be filtered out entirely since NHC already
    # covers this basin with far better (model-guidance) data.
    "2026230N20080,NA,IGNOREME,2026-08-25 00:00:00,20.0,-80.0,50,990,TS",
]


def build_csv() -> str:
    return "\n".join([HEADER, UNITS_ROW, *ROWS])


async def main():
    fake_response = MagicMock()
    fake_response.text = build_csv()
    fake_response.raise_for_status = MagicMock()

    fake_client = MagicMock()
    fake_client.get = AsyncMock(return_value=fake_response)

    summaries, details = await fetch_active_typhoons_and_cyclones(fake_client)

    print(f"Parsed {len(summaries)} summaries, {len(details)} detail entries\n")
    for s in summaries:
        print(f"- {s.atcf_id:16s} {s.name:10s} category={s.category:8s} basin={s.basin} "
              f"lat={s.lat} lon={s.lon} wind={s.intensity_kt} has_model_guidance={s.has_model_guidance}")

    # --- assertions ---
    assert len(summaries) == 2, "NA storm must be filtered out"
    by_id = {s.atcf_id: s for s in summaries}

    assert "2026230N20080" not in by_id, "Atlantic storm leaked through"

    typhoon = by_id["2026236N14142"]
    assert typhoon.category == "typhoon"
    assert typhoon.has_model_guidance is False
    assert typhoon.name == "KROVANH"
    # Should reflect the LATEST row, not the first.
    assert typhoon.intensity_kt == 80
    assert typhoon.lat == 15.0

    cyclone = by_id["2026228N10088"]
    assert cyclone.category == "cyclone"
    assert cyclone.basin == "NI"

    typhoon_detail = details["2026236N14142"]
    assert len(typhoon_detail.tracks) == 0, "no public model guidance for these basins"
    assert len(typhoon_detail.best_track) == 3
    assert typhoon_detail.best_track[0].valid_time == "2026-08-20T00:00:00Z"
    assert typhoon_detail.best_track[-1].max_wind_kt == 80

    print("\nAll assertions passed.")


if __name__ == "__main__":
    asyncio.run(main())
