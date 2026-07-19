"""Push a validated RefineryScreen to the shared database.

Identity model (00017, learned from live data loss): the terminal
RENUMBERS work orders when earlier ones are collected, so the screen's
order number is display info, not identity. A captured panel is matched
to existing orders by its content fingerprint — the set of
(material, quality) yield keys, which is stable for a physical order:

- fingerprint matches a TRANSFERRED order      -> skip (already banked)
- fingerprint matches a live order             -> update it (adopt the
  panel's number; merge yield rows — scrolled-in rows accumulate)
- same number but ZERO content overlap         -> different physical
  order that inherited the number -> new record, never a merge
- no match at all                              -> new record

Pushes run as the signed-in user (feature 006): access token in the
Authorization header, rows keyed to their auth id — RLS enforces both.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import httpx

from bosun.extract.models import RefineryScreen, WorkOrderPanel

Key = tuple[str, int]


def _panel_keys(panel: WorkOrderPanel) -> dict[Key, dict]:
    """Resolved yield rows keyed by (material_uuid, quality)."""
    rows: dict[Key, dict] = {}
    for r in panel.rows:
        if r.material.value is None or r.quality.value is None or r.yield_cscu.value is None:
            continue
        rows[(r.material.value, r.quality.value)] = {
            "material_uuid": r.material.value,
            "quality": r.quality.value,
            "yield_cscu": r.yield_cscu.value,
            "done_cscu": r.done_cscu.value,
        }
    return rows


def _match(
    panel_no: int | None,
    keys: set[Key],
    orders: list[dict],
    fingerprints: dict[int, set[Key]],
) -> dict | None:
    """Best existing order for this panel, or None for a new record.

    ALL orders compete by absolute key overlap (winner takes the
    panel) — thresholds alone misfired live: a scroll capture shared
    one (Riccite, q325) key with a small transferred order (ratio 0.5)
    and lost its true live match (overlap 3, but ratio 3/7). Rules:
    - live match: overlap >= 2, or >= 1 with the same number, or
      ratio >= 0.5 (single-row orders)
    - transferred match: ratio >= 0.75 — a genuinely recaptured
      transferred order shows its FULL final row set, so near-total
      overlap; a shared tier constant between different orders won't
      reach it
    """
    best, best_score = None, (0, False)
    for order in orders:
        fp = fingerprints.get(order["id"], set())
        overlap = len(keys & fp)
        transferred = order["status"] == "transferred"
        same_no = (
            not transferred
            and panel_no is not None
            and order["order_number"] == panel_no
        )
        if same_no and overlap == 0 and keys and fp:
            continue  # the number was inherited by a different order
        ratio = overlap / min(len(keys), len(fp)) if keys and fp else 0.0
        if transferred:
            accept = ratio >= 0.75
        else:
            accept = overlap >= 2 or (same_no and overlap >= 1) or ratio >= 0.5
        if accept and (overlap, same_no) > best_score:
            best, best_score = order, (overlap, same_no)
    return best


def push_screen(
    screen: RefineryScreen,
    supabase_url: str,
    supabase_key: str,
    auth_token: str,
    user_id: str,
    captured_at: datetime | None = None,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, int]:
    if screen.station.value is None:
        raise ValueError("station unresolved — cannot push")
    if not auth_token or not user_id:
        raise ValueError("not signed in — run: uv run python -m bosun.login")
    captured_at = captured_at or datetime.now(tz=UTC)
    counts = {"orders": 0, "yields": 0, "skipped_rows": 0, "skipped_transferred": 0}
    headers = {
        "apikey": supabase_key,
        "authorization": f"Bearer {auth_token}",
        "content-type": "application/json",
        "prefer": "resolution=merge-duplicates,return=representation",
    }
    with httpx.Client(
        base_url=f"{supabase_url}/rest/v1", headers=headers, timeout=30, transport=transport
    ) as c:
        resp = c.get(
            "/refinery_orders",
            params={
                "user_id": f"eq.{user_id}",
                "location_uuid": f"eq.{screen.station.value}",
                "select": "id,order_number,status",
            },
        )
        resp.raise_for_status()
        existing = resp.json()
        fingerprints: dict[int, set[Key]] = {o["id"]: set() for o in existing}
        if existing:
            yr = c.get(
                "/refinery_order_yields",
                params={
                    "order_id": f"in.({','.join(str(o['id']) for o in existing)})",
                    "select": "order_id,material_uuid,quality",
                },
            )
            yr.raise_for_status()
            for row in yr.json():
                fingerprints[row["order_id"]].add((row["material_uuid"], row["quality"]))
        for panel in screen.panels:
            rows = _panel_keys(panel)
            counts["skipped_rows"] += len(panel.rows) - len(rows)
            if not rows:
                continue  # nothing resolved — identity unknowable, skip
            keys = set(rows)
            matched = _match(panel.order_no.value, keys, existing, fingerprints)
            if matched is not None and matched["status"] == "transferred":
                counts["skipped_transferred"] += 1
                continue
            eta = None
            if panel.completed:
                eta = captured_at.isoformat()  # ready to collect NOW
            elif panel.time_remaining_s.value is not None:
                eta = (captured_at + timedelta(seconds=panel.time_remaining_s.value)).isoformat()
            body = {
                "captured_at": captured_at.isoformat(),
                "eta": eta,
                "updated_at": captured_at.isoformat(),
            }
            if panel.order_no.value is not None:
                body["order_number"] = panel.order_no.value

            if matched is not None:
                order_id = matched["id"]
                pr = c.patch(f"/refinery_orders?id=eq.{order_id}", json=body)
                pr.raise_for_status()
            else:
                if panel.order_no.value is None:
                    # brand-new order needs at least its number
                    counts["skipped_rows"] += len(rows)
                    continue
                pr = c.post(
                    "/refinery_orders",
                    json=[{
                        "user_id": user_id,
                        "location_uuid": screen.station.value,
                        **body,
                    }],
                )
                pr.raise_for_status()
                order_id = pr.json()[0]["id"]
            counts["orders"] += 1

            yp = c.post(
                "/refinery_order_yields",
                params={"on_conflict": "order_id,material_uuid,quality"},
                json=[{"order_id": order_id, **r} for r in rows.values()],
            )
            yp.raise_for_status()
            counts["yields"] += len(rows)
    return counts
