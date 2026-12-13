"""Sending the logbook to the player's account: unsent events, oldest
first, in batches through the `logbook_append` door — the only write
the server offers. A resend is a no-op there, so "sent" is marked only
after a 2xx and nothing is lost to a dropped connection.
"""

from __future__ import annotations

import logging
import sqlite3

import httpx

from bosun.logbook import store

log = logging.getLogger("bosun.logbook")

BATCH = 200
MAX_BATCHES = 25  # per call: an import drains over several rounds


def _body(rows: list[dict]) -> dict:
    return {"p_events": [
        {"key": r["key"], "kind": r["kind"], "at": r["at"], "payload": r["payload"]} for r in rows
    ]}


def push_once(conn: sqlite3.Connection, client: httpx.Client) -> int:
    """Send what is waiting; returns how many events the server took
    over. Raises httpx.HTTPError when the server cannot be reached or
    refuses the caller (signed out) — the caller waits and retries."""
    done = 0
    for _ in range(MAX_BATCHES):
        rows = store.unsent(conn, BATCH)
        if not rows:
            break
        resp = client.post("/rpc/logbook_append", json=_body(rows))
        if resp.status_code == 400 and len(rows) > 1:
            # one bad event must not hold the rest back: singly
            for r in rows:
                one = client.post("/rpc/logbook_append", json=_body([r]))
                if one.status_code == 400:
                    log.warning("logbook: the server refused a %s event of %s: %s",
                                r["kind"], r["at"], one.text[:200])
                    store.mark(conn, [r["id"]], "rejected")
                else:
                    one.raise_for_status()
                    store.mark(conn, [r["id"]])
                    done += 1
            continue
        if resp.status_code == 400:
            log.warning("logbook: the server refused a %s event of %s: %s",
                        rows[0]["kind"], rows[0]["at"], resp.text[:200])
            store.mark(conn, [rows[0]["id"]], "rejected")
            continue
        resp.raise_for_status()
        store.mark(conn, [r["id"] for r in rows])
        done += len(rows)
        if len(rows) < BATCH:
            break
    return done
