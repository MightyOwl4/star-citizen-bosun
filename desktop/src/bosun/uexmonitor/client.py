"""The two reads the monitor makes, both of the signed-in player's own
rows (RLS: owner only). Nothing is written: a hit is marked seen by
the website's tab, when the player looks at it.
"""

from __future__ import annotations

import httpx

WATCH_COLS = "id,name,words,quality_min,quality_max,expires_at"
HIT_COLS = "id,watch_id,listing_id,title,operation,quality,price,unit,currency,location,found_at"
LIMIT = 200  # a watch keeps 200 hits at most; more than that in a minute is noise


def fetch_watches(client: httpx.Client) -> list[dict]:
    resp = client.get("/uex_watches", params={"select": WATCH_COLS, "order": "id.asc"})
    resp.raise_for_status()
    return resp.json()


def fetch_unseen(client: httpx.Client, *, after_id: int | None, since: str | None) -> list[dict]:
    """Hits the player has not looked at, oldest first: those after
    `after_id`, or — the first read after a start — those found since
    `since` (an ISO time), so a restart does not repeat old news."""
    params = {"select": HIT_COLS, "seen_at": "is.null", "order": "id.asc", "limit": str(LIMIT)}
    if after_id is not None:
        params["id"] = f"gt.{after_id}"
    elif since is not None:
        params["found_at"] = f"gte.{since}"
    resp = client.get("/uex_watch_hits", params=params)
    resp.raise_for_status()
    return resp.json()
