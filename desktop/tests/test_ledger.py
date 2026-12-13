"""Scan-log ledger (feature 009): migration v0→v1, event logging,
newest-first reads. Feature 041 adds v2 (capture_path, readers)."""

from bosun.ledger.db import SCHEMA_VERSION, connect, log_scan, recent_scans, schema_version


def test_fresh_db_migrates_to_current() -> None:
    conn = connect(":memory:")
    assert schema_version(conn) == SCHEMA_VERSION


def test_v0_db_migrates_forward() -> None:
    import sqlite3

    raw = sqlite3.connect(":memory:")
    raw.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)")
    raw.execute("INSERT INTO schema_version (version) VALUES (0)")
    raw.commit()
    # connect() must upgrade an existing v0 file in place
    # (simulated by running the migration body on the same handle)
    from bosun.ledger.db import _migrate

    _migrate(raw)
    raw.commit()
    assert raw.execute("SELECT version FROM schema_version").fetchone()[0] == SCHEMA_VERSION
    raw.execute("SELECT COUNT(*) FROM scan_events")  # table exists


def test_log_and_read_newest_first() -> None:
    conn = connect(":memory:")
    log_scan(conn, source="hotkey", outcome="parsed",
             station="Ruin Station", orders=3, yield_rows=7)
    log_scan(conn, source="file", outcome="pushed",
             station="Ruin Station", orders=3, yield_rows=7)
    log_scan(conn, source="file", outcome="error", detail="unreadable image: x.png")

    events = recent_scans(conn)
    assert [e["outcome"] for e in events] == ["error", "pushed", "parsed"]
    assert events[1]["source"] == "file"
    assert events[2]["orders"] == 3
    assert events[0]["detail"] == "unreadable image: x.png"
    assert events[0]["at"].endswith("+00:00")

    assert len(recent_scans(conn, limit=2)) == 2


def test_fresh_db_is_v2_with_capture_columns() -> None:
    conn = connect(":memory:")
    assert schema_version(conn) == SCHEMA_VERSION
    log_scan(conn, source="hotkey", outcome="parsed", station="Ruin Station",
             capture_path="C:/x/20261109-185635-hotkey.png",
             readers="ocr 1.9s · helper qwen3-vl:8b 2.4s · agreed 11 / disagreed 1")
    e = recent_scans(conn, 1)[0]
    assert e["capture_path"].endswith("hotkey.png")
    assert e["readers"].startswith("ocr 1.9s")


def test_v1_db_migrates_to_v2_keeping_rows() -> None:
    import sqlite3

    from bosun.ledger.db import _migrate

    raw = sqlite3.connect(":memory:")
    raw.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)")
    raw.execute("INSERT INTO schema_version (version) VALUES (0)")
    _migrate(raw)  # fresh code migrates 0 -> 2 in one go; emulate a v1 file
    raw.execute("UPDATE schema_version SET version = 1")
    raw.execute("ALTER TABLE scan_events DROP COLUMN capture_path")
    raw.execute("ALTER TABLE scan_events DROP COLUMN readers")
    raw.execute("DROP TABLE logbook_events")  # v3 (056), not there in a v1 file
    raw.execute("DROP TABLE logbook_kv")
    raw.execute(
        "INSERT INTO scan_events (at, source, station, orders, yield_rows, outcome, detail)"
        " VALUES ('2026-11-09T18:00:00+00:00', 'hotkey', 'Ruin', 1, 2, 'parsed', '')"
    )
    raw.commit()
    _migrate(raw)
    raw.commit()
    assert raw.execute("SELECT version FROM schema_version").fetchone()[0] == SCHEMA_VERSION
    rows = recent_scans(raw)
    assert len(rows) == 1
    assert rows[0]["capture_path"] == "" and rows[0]["readers"] == ""
