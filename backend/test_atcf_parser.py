"""Quick sanity check for app.atcf.parse_a_deck using synthetic a-deck lines
that follow the real ATCF column layout. Run with: python test_atcf_parser.py
"""
from app.atcf import parse_a_deck


def line(tech, tau, date, lat, lon, vmax, mslp, ty="HU", name="MILTON"):
    fields = ["AL", "09", date, "03", tech, str(tau), lat, lon, str(vmax), str(mslp), ty]
    fields += [""] * (27 - len(fields))
    fields.append(name)
    return ", ".join(fields)


def build_sample_deck() -> str:
    lines = []
    # OFCL official forecast, one cycle, taus 0..72
    for tau, lat, lon, vmax in [
        (0, "251N", "0840W", 65),
        (12, "255N", "0855W", 75),
        (24, "260N", "0870W", 90),
        (48, "268N", "0900W", 110),
        (72, "275N", "0930W", 95),
    ]:
        lines.append(line("OFCL", tau, "2026091500", lat, lon, vmax, 985))

    # AVNO (GFS), same cycle
    for tau, lat, lon, vmax in [
        (0, "251N", "0840W", 65),
        (24, "262N", "0865W", 88),
        (48, "270N", "0895W", 105),
        (72, "280N", "0925W", 92),
    ]:
        lines.append(line("AVNO", tau, "2026091500", lat, lon, vmax, 988))

    # An older AVNO cycle that should be superseded by the latest one above
    for tau, lat, lon, vmax in [(0, "248N", "0835W", 60)]:
        lines.append(line("AVNO", tau, "2026091412", lat, lon, vmax, 990))

    # EMXI (ECMWF), same latest cycle
    for tau, lat, lon, vmax in [
        (0, "251N", "0840W", 65),
        (24, "263N", "0868W", 92),
        (48, "272N", "0898W", 108),
    ]:
        lines.append(line("EMXI", tau, "2026091500", lat, lon, vmax, 984))

    # CARQ best-track / current position history across several cycles
    for date, lat, lon, vmax in [
        ("2026091412", "245N", "0820W", 55),
        ("2026091418", "248N", "0830W", 60),
        ("2026091500", "251N", "0840W", 65),
    ]:
        lines.append(line("CARQ", 0, date, lat, lon, vmax, 992, ty="TS"))

    return "\n".join(lines)


def main():
    tracks, best_track = parse_a_deck(build_sample_deck())

    print(f"Parsed {len(tracks)} model tracks, {len(best_track)} best-track points\n")

    for t in tracks:
        print(
            f"- {t.model_id:6s} ({t.model_name:30s}) official={t.is_official} "
            f"consensus={t.is_consensus} init={t.init_time} points={len(t.points)}"
        )
        for p in t.points:
            print(f"    tau={p.tau:>3} lat={p.lat:.1f} lon={p.lon:.1f} "
                  f"wind={p.max_wind_kt} mslp={p.min_pressure_mb} valid={p.valid_time}")

    print("\nBest track (observed history):")
    for p in best_track:
        print(f"    valid={p.valid_time} lat={p.lat:.1f} lon={p.lon:.1f} wind={p.max_wind_kt}")

    # --- assertions ---
    assert len(tracks) == 3, "expected OFCL, AVNO, EMXI"
    by_id = {t.model_id: t for t in tracks}

    assert by_id["OFCL"].is_official is True
    assert by_id["OFCL"].points[0].lat == 25.1
    assert by_id["OFCL"].points[0].lon == -84.0, "West longitude must be negative"
    assert len(by_id["OFCL"].points) == 5

    # Superseded older AVNO cycle must NOT appear; only latest cycle (4 points) kept
    assert len(by_id["AVNO"].points) == 4
    assert all(p.tau != 0 or p.lat == 25.1 for p in by_id["AVNO"].points)

    assert len(best_track) == 3
    assert best_track[0].valid_time.startswith("2026-09-14T12:00")
    assert best_track[-1].lat == 25.1

    print("\nAll assertions passed.")


if __name__ == "__main__":
    main()
