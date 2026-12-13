"""Local SQLite ledger.

Schema v1 (feature 009): scan_events — the in-app account of what was
scanned and what reached the server. Purely local observability; the
shared cross-app ledger schema still lands later and migrations grow
from here.

Schema v2 (feature 041): scan_events gains capture_path (the retained
image, see captures.py) and readers (a one-line account of who read
the capture and how the readings compared).
"""

from __future__ import annotations

import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

SCHEMA_VERSION = 4


def default_ledger_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "ledger.sqlite"


def connect(path: str | Path = ":memory:") -> sqlite3.Connection:
    if isinstance(path, Path):
        path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)"
    )
    if conn.execute("SELECT COUNT(*) FROM schema_version").fetchone()[0] == 0:
        conn.execute("INSERT INTO schema_version (version) VALUES (0)")
    _migrate(conn)
    conn.commit()
    return conn


def _migrate(conn: sqlite3.Connection) -> None:
    v = schema_version(conn)
    if v < 1:
        conn.execute(
            """
            CREATE TABLE scan_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                at TEXT NOT NULL,                -- ISO-8601 UTC
                source TEXT NOT NULL,            -- 'hotkey' | 'file' | 'sweep' (042)
                station TEXT NOT NULL DEFAULT '',
                orders INTEGER NOT NULL DEFAULT 0,
                yield_rows INTEGER NOT NULL DEFAULT 0,
                outcome TEXT NOT NULL,           -- parsed|pushed|dismissed|error
                detail TEXT NOT NULL DEFAULT ''
            )
            """
        )
        conn.execute("UPDATE schema_version SET version = 1")
    if v < 2:
        conn.execute(
            "ALTER TABLE scan_events ADD COLUMN capture_path TEXT NOT NULL DEFAULT ''"
        )
        conn.execute(
            "ALTER TABLE scan_events ADD COLUMN readers TEXT NOT NULL DEFAULT ''"
        )
        conn.execute("UPDATE schema_version SET version = 2")
    if v < 3:
        # the logbook (feature 056): what the game reported, kept here
        # for ever; sent_at NULL = not yet with the account
        conn.execute(
            """
            CREATE TABLE logbook_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                at TEXT NOT NULL,                -- the game's own UTC stamp
                kind TEXT NOT NULL,
                payload TEXT NOT NULL,           -- JSON
                event_key TEXT NOT NULL UNIQUE,
                source TEXT NOT NULL,            -- 'log' | 'telemetry' | 'import'
                sent_at TEXT                     -- ISO stamp | 'rejected' | NULL
            )
            """
        )
        conn.execute("CREATE INDEX logbook_events_unsent ON logbook_events (sent_at, at)")
        conn.execute("CREATE TABLE logbook_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        conn.execute("UPDATE schema_version SET version = 3")
    if v < 4:
        # the game's "refinery request" turned out to be an ore sale
        conn.execute("UPDATE logbook_events SET kind = 'ore_sale' WHERE kind = 'refinery_order'")
        conn.execute("UPDATE schema_version SET version = 4")


def schema_version(conn: sqlite3.Connection) -> int:
    return conn.execute("SELECT version FROM schema_version").fetchone()[0]


def log_scan(
    conn: sqlite3.Connection,
    *,
    source: str,
    outcome: str,
    station: str = "",
    orders: int = 0,
    yield_rows: int = 0,
    detail: str = "",
    capture_path: str = "",
    readers: str = "",
) -> None:
    conn.execute(
        "INSERT INTO scan_events"
        " (at, source, station, orders, yield_rows, outcome, detail, capture_path, readers)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            datetime.now(UTC).isoformat(timespec="seconds"),
            source,
            station,
            orders,
            yield_rows,
            outcome,
            detail,
            capture_path,
            readers,
        ),
    )
    conn.commit()


def recent_scans(conn: sqlite3.Connection, limit: int = 50) -> list[dict]:
    rows = conn.execute(
        "SELECT at, source, station, orders, yield_rows, outcome, detail,"
        " capture_path, readers"
        " FROM scan_events ORDER BY id DESC LIMIT ?",
        (limit,),
    ).fetchall()
    keys = ("at", "source", "station", "orders", "yield_rows", "outcome", "detail",
            "capture_path", "readers")
    return [dict(zip(keys, r, strict=True)) for r in rows]
