"""The local logbook: two tables in the ledger's SQLite file. Kept
for ever on this machine (the server keeps 90 days); cleared only by
the player.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime, timedelta

from bosun.logbook.parse import Event

# the server refuses anything older than 90 days; stay a day inside it
SEND_WINDOW_DAYS = 89


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def add_events(conn: sqlite3.Connection, events: list[Event], source: str) -> list[Event]:
    """Store what is new; returns the new ones (a re-read adds nothing)."""
    fresh: list[Event] = []
    for e in events:
        cur = conn.execute(
            "INSERT OR IGNORE INTO logbook_events (at, kind, payload, event_key, source) "
            "VALUES (?, ?, ?, ?, ?)",
            (e.at, e.kind, json.dumps(e.payload, sort_keys=True), e.key, source),
        )
        if cur.rowcount:
            fresh.append(e)
    if events:
        conn.commit()
    return fresh


def _send_floor(now: datetime | None = None) -> str:
    floor = (now or datetime.now(UTC)) - timedelta(days=SEND_WINDOW_DAYS)
    return floor.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def unsent(conn: sqlite3.Connection, limit: int = 200, now: datetime | None = None) -> list[dict]:
    """Oldest first, inside the server's window; older ones stay local."""
    rows = conn.execute(
        "SELECT id, at, kind, payload, event_key FROM logbook_events "
        "WHERE sent_at IS NULL AND at >= ? ORDER BY at, id LIMIT ?",
        (_send_floor(now), limit),
    ).fetchall()
    return [{"id": r[0], "at": r[1], "kind": r[2], "payload": json.loads(r[3]), "key": r[4]}
            for r in rows]


def mark(conn: sqlite3.Connection, ids: list[int], state: str | None = None) -> None:
    """`state` None = sent now; 'rejected' = the server refused it for good."""
    stamp = state or now_iso()
    conn.executemany("UPDATE logbook_events SET sent_at = ? WHERE id = ?",
                     [(stamp, i) for i in ids])
    conn.commit()


def counts(conn: sqlite3.Connection, now: datetime | None = None) -> dict[str, int]:
    """`unsent` is what will still be sent; `local_only` what never will
    be — older than the server's window (an import of old sessions
    leaves thousands, and they used to be shown as "waiting")."""
    total, waiting, old = conn.execute(
        "SELECT COUNT(*), COALESCE(SUM(sent_at IS NULL AND at >= ?1), 0), "
        "COALESCE(SUM(sent_at IS NULL AND at < ?1), 0) FROM logbook_events",
        (_send_floor(now),)).fetchone()
    return {"total": total, "unsent": waiting, "local_only": old}


def last_at(conn: sqlite3.Connection, source: str) -> str | None:
    row = conn.execute(
        "SELECT MAX(at) FROM logbook_events WHERE source = ?", (source,)).fetchone()
    return row[0]


def clear(conn: sqlite3.Connection) -> None:
    conn.execute("DELETE FROM logbook_events")
    conn.execute("DELETE FROM logbook_kv")
    conn.commit()


# ---- small persisted facts (learned location codes, last balance,
# which old logs were imported) -----------------------------------------

def kv_get(conn: sqlite3.Connection, key: str, default=None):
    row = conn.execute("SELECT value FROM logbook_kv WHERE key = ?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def kv_set(conn: sqlite3.Connection, key: str, value) -> None:
    conn.execute(
        "INSERT INTO logbook_kv (key, value) VALUES (?, ?) "
        "ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        (key, json.dumps(value)),
    )
    conn.commit()


# the pairs measured in the research sessions; more are learned as the
# player opens a location's inventory
SEED_CODES: dict[int, str] = {
    1510935576: "RR_CRU_L1",
    308639451: "RR_HUR_LEO",
    2026442305: "RR_P6_LEO",
    639835600: "RR_JP_PyroStanton",
    1547955914: "RR_JP_StantonPyro",
    4005457614: "Stanton1_Lorville",
}


def load_codes(conn: sqlite3.Connection) -> dict[int, str]:
    learned = kv_get(conn, "codes", {}) or {}
    return {**SEED_CODES, **{int(k): v for k, v in learned.items()}}


def save_codes(conn: sqlite3.Connection, learned: dict[int, str]) -> None:
    if not learned:
        return
    have = kv_get(conn, "codes", {}) or {}
    have.update({str(k): v for k, v in learned.items()})
    kv_set(conn, "codes", have)
