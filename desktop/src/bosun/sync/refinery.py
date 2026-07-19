"""Push a validated RefineryScreen to the shared database.

Identity model (00017, learned from live data loss): the terminal
RENUMBERS work orders when earlier ones are collected, so the screen's
order number is display info, not identity. A captured panel is matched
to existing orders by its content fingerprint — the (material, quality)
yield buckets AND their yield values, both fixed for a physical order
(YIELD is set at order creation; only TO DO/DONE move):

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
    """Resolved yield rows keyed by (material_uuid, quality), in
    on-screen order (insertion order carries the terminal's row
    sequence into `position`)."""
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


def _accept_score(
    panel_no: int | None,
    rows: dict[Key, int | None],
    order: dict,
    fp: dict[Key, int | None],
) -> tuple[int, bool] | None:
    """(overlap, same_number) when this order is an acceptable match
    for the panel, else None.

    Rules, each learned from live data loss:
    - yield VALUES are part of identity (user rule 2026-07-19): an
      order's YIELD column is fixed at setup — only TO DO/DONE move —
      and the operator reviews values before push. A shared
      (material, quality) bucket whose yields DISAGREE is proof of a
      DIFFERENT physical order: hard reject, no merge.
    - live match: overlap >= 2, or >= 1 with the same number, or a
      single-key side fully contained (single-row orders / one-row
      partial scrolls). A bare ratio >= 0.5 misfired live: a 7-row
      order sharing ONE tier bucket (Stileron q330) with a 2-row order
      hit 1/2 = 0.5 and swallowed it — small fingerprints need full
      overlap-2 evidence.
    - transferred match: ratio >= 0.75 — a genuinely recaptured
      transferred order shows its FULL final row set, so near-total
      overlap; a shared tier constant between different orders won't
      reach it.
    """
    shared = rows.keys() & fp.keys()
    for k in shared:
        if rows[k] is not None and fp[k] is not None and rows[k] != fp[k]:
            return None  # same bucket, different yield -> different order
    overlap = len(shared)
    transferred = order["status"] == "transferred"
    same_no = (
        not transferred
        and panel_no is not None
        and order["order_number"] == panel_no
    )
    if same_no and overlap == 0 and rows and fp:
        return None  # the number was inherited by a different order
    if transferred:
        ratio = overlap / min(len(rows), len(fp)) if rows and fp else 0.0
        accept = ratio >= 0.75
    else:
        accept = (
            overlap >= 2
            or (same_no and overlap >= 1)
            or (overlap >= 1 and min(len(rows), len(fp)) == 1)
        )
    return (overlap, same_no) if accept else None


def _assign(
    panels: list[tuple[int | None, dict[Key, int | None]]],
    orders: list[dict],
    fingerprints: dict[int, dict[Key, int | None]],
) -> dict[int, dict]:
    """Panel index -> matched order, each order claimed at most ONCE.

    Panels on one screen are distinct physical orders by definition —
    greedy per-panel matching let two panels merge into the same
    record live (a big order sharing one tier bucket with its small
    neighbour). Best evidence claims first, globally.
    """
    candidates: list[tuple[tuple[int, bool], int, dict]] = []
    for i, (panel_no, rows) in enumerate(panels):
        for order in orders:
            score = _accept_score(
                panel_no, rows, order, fingerprints.get(order["id"], {})
            )
            if score is not None:
                candidates.append((score, i, order))
    candidates.sort(key=lambda c: c[0], reverse=True)
    assignment: dict[int, dict] = {}
    claimed: set[int] = set()
    for _score, i, order in candidates:
        if i in assignment or order["id"] in claimed:
            continue
        assignment[i] = order
        claimed.add(order["id"])
    return assignment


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
        fingerprints: dict[int, dict[Key, int | None]] = {o["id"]: {} for o in existing}
        positions: dict[int, dict[Key, int | None]] = {o["id"]: {} for o in existing}
        if existing:
            yr = c.get(
                "/refinery_order_yields",
                params={
                    "order_id": f"in.({','.join(str(o['id']) for o in existing)})",
                    "select": "order_id,material_uuid,quality,yield_cscu,position",
                },
            )
            yr.raise_for_status()
            for row in yr.json():
                key = (row["material_uuid"], row["quality"])
                fingerprints[row["order_id"]][key] = row.get("yield_cscu")
                positions[row["order_id"]][key] = row.get("position")
        resolved: list[tuple[WorkOrderPanel, dict[Key, dict]]] = []
        for panel in screen.panels:
            rows = _panel_keys(panel)
            counts["skipped_rows"] += len(panel.rows) - len(rows)
            if not rows:
                continue  # nothing resolved — identity unknowable, skip
            resolved.append((panel, rows))
        assignment = _assign(
            [
                (panel.order_no.value, {k: r["yield_cscu"] for k, r in rows.items()})
                for panel, rows in resolved
            ],
            existing,
            fingerprints,
        )
        for i, (panel, rows) in enumerate(resolved):
            matched = assignment.get(i)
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

            known = positions.get(order_id, {})
            taken = [p for p in known.values() if p is not None]
            next_pos = (max(taken) + 1) if taken else 0
            payload = []
            for key, r in rows.items():
                entry = {"order_id": order_id, **r}
                if key in known:
                    if known[key] is not None:
                        entry["position"] = known[key]  # keep terminal slot
                else:
                    entry["position"] = next_pos
                    next_pos += 1
                payload.append(entry)
            yp = c.post(
                "/refinery_order_yields",
                params={"on_conflict": "order_id,material_uuid,quality"},
                json=payload,
            )
            yp.raise_for_status()
            counts["yields"] += len(rows)
    return counts
