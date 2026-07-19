"""Scan-log ledger (feature 009): migration v0→v1, event logging,
newest-first reads."""

from bosun.ledger.db import connect, log_scan, recent_scans, schema_version


def test_fresh_db_migrates_to_v1() -> None:
    conn = connect(":memory:")
    assert schema_version(conn) == 1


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
    assert raw.execute("SELECT version FROM schema_version").fetchone()[0] == 1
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
