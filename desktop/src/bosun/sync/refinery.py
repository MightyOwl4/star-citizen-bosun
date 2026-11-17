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
- two panels of one screen claim the same live record (a new order
  that is content-identical to one still cooking, 2026-11-17)
  -> the refinery clock decides: the panel whose remaining time
  lands on the record's stored ETA is the continuation; the order
  number is only the tiebreak after that (numbers are inherited)

Pushes run as the signed-in user (feature 006): access token in the
Authorization header, rows keyed to their auth id — RLS enforces both.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import httpx

from bosun.extract.models import RefineryScreen, WorkOrderPanel
from bosun.sync.client import LOGIN_HINT, rest_client

Key = tuple[str, int]

# the refinery clock runs in real time, so a live record's stored ETA
# and a panel's remaining time agree to the minute on a true
# recapture; this is the slack for OCR and minute rounding
ETA_TOLERANCE = timedelta(minutes=10)


def _eta_agrees(
    order_eta: str | None, captured_at: datetime, remaining_s: int | None
) -> bool:
    """Does the panel's remaining time land on the record's ETA?
    A READY panel (remaining 0) agrees with any ETA already in the
    past — the order finished whenever it finished."""
    if order_eta is None or remaining_s is None:
        return False
    try:
        stored = datetime.fromisoformat(order_eta)
    except ValueError:
        return False
    if stored.tzinfo is None:
        stored = stored.replace(tzinfo=UTC)
    if remaining_s <= 0:
        return stored <= captured_at + ETA_TOLERANCE
    expected = captured_at + timedelta(seconds=remaining_s)
    return abs(expected - stored) <= ETA_TOLERANCE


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
    remaining_s: int | None = None,
    captured_at: datetime | None = None,
) -> tuple[int, bool, bool] | None:
    """(overlap, eta_agrees, same_number) when this order is an
    acceptable match for the panel, else None.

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
    - transferred match: EXACT identity only (user rule 2026-07-21:
      "past orders should not prevent current ones"). The operator
      re-refines the same regional ores at recurring quality codes, so
      partial overlap against history is routine, not evidence. Skip
      only when the full row sets coincide with every yield present
      and equal on both sides — a rare false NEW order is a visible
      duplicate the operator deletes; a false skip is silent data
      loss. (Ratio >= 0.75 misfired live 2026-07-20: two new orders
      were swallowed by the weekend's transferred ones.)
    - the score ranks the ETA agreement ABOVE the number: when two
      panels compete for one live record (a new order identical in
      content to one still cooking) the terminal has renumbered the
      old one, so the inherited number points at the wrong panel;
      the refinery clock does not lie. Neither term ever rejects —
      a misread timer is noise, not evidence.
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
    eta_ok = (
        not transferred
        and captured_at is not None
        and _eta_agrees(order.get("eta"), captured_at, remaining_s)
    )
    if transferred:
        accept = (
            len(rows) > 0
            and rows.keys() == fp.keys()
            and all(
                rows[k] is not None and fp[k] is not None and rows[k] == fp[k]
                for k in rows
            )
        )
    else:
        accept = (
            overlap >= 2
            or (same_no and overlap >= 1)
            or (overlap >= 1 and min(len(rows), len(fp)) == 1)
        )
    return (overlap, eta_ok, same_no) if accept else None


def _assign(
    panels: list[tuple[int | None, dict[Key, int | None], int | None]],
    orders: list[dict],
    fingerprints: dict[int, dict[Key, int | None]],
    captured_at: datetime | None = None,
) -> dict[int, dict]:
    """Panel index -> matched order, each order claimed at most ONCE.

    Panels on one screen are distinct physical orders by definition —
    greedy per-panel matching let two panels merge into the same
    record live (a big order sharing one tier bucket with its small
    neighbour). Best evidence claims first, globally: overlap, then
    the refinery clock (remaining time vs the stored ETA), then the
    on-screen number.
    """
    candidates: list[tuple[tuple[int, bool, bool], int, dict]] = []
    for i, (panel_no, rows, remaining_s) in enumerate(panels):
        for order in orders:
            score = _accept_score(
                panel_no,
                rows,
                order,
                fingerprints.get(order["id"], {}),
                remaining_s,
                captured_at,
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


# transferred orders older than this can't block a new capture
TRANSFERRED_MATCH_WINDOW = timedelta(days=3)


def _panel_desc(panel: WorkOrderPanel) -> str:
    """Human-readable payload line for the scan log (witch-hunting)."""
    def fv(f) -> str:  # noqa: ANN001 — Field[T]
        return str(f.value) if f.value is not None else f"?{f.raw!r}"

    rows = ", ".join(
        f"{r.material.raw or '?'} q{fv(r.quality)} y{fv(r.yield_cscu)}/d{fv(r.done_cscu)}"
        for r in panel.rows
    )
    return f"WO{panel.order_no.value if panel.order_no.value is not None else '?'}: [{rows}]"


def push_screen(
    screen: RefineryScreen,
    supabase_url: str,
    supabase_key: str,
    auth_token: str,
    user_id: str,
    captured_at: datetime | None = None,
    transport: httpx.BaseTransport | None = None,
    debug_log: list[str] | None = None,
) -> dict[str, int]:
    if screen.station.value is None:
        raise ValueError("station unresolved — cannot push")
    if not auth_token or not user_id:
        raise ValueError(LOGIN_HINT)
    captured_at = captured_at or datetime.now(tz=UTC)
    counts = {"orders": 0, "yields": 0, "skipped_rows": 0, "skipped_transferred": 0}
    with rest_client(supabase_url, supabase_key, auth_token, transport=transport) as c:
        resp = c.get(
            "/refinery_orders",
            params={
                "user_id": f"eq.{user_id}",
                "location_uuid": f"eq.{screen.station.value}",
                "select": "id,order_number,status,updated_at,eta",
            },
        )
        resp.raise_for_status()
        # Transferred orders are only relevant as recapture guards for
        # a short while (user rule 2026-07-21): a single-ore high-Q
        # miner WILL reproduce an exact fingerprint eventually, and
        # comparing against months-old history is meaningless. Live
        # orders (pending/processing/ready) always participate.
        cutoff = captured_at - TRANSFERRED_MATCH_WINDOW
        existing = [
            o
            for o in resp.json()
            if o["status"] != "transferred"
            or (
                o.get("updated_at") is not None
                and datetime.fromisoformat(o["updated_at"]) >= cutoff
            )
        ]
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
        log = debug_log if debug_log is not None else []
        resolved: list[tuple[WorkOrderPanel, dict[Key, dict]]] = []
        for panel in screen.panels:
            rows = _panel_keys(panel)
            counts["skipped_rows"] += len(panel.rows) - len(rows)
            if not rows:
                log.append(f"{_panel_desc(panel)} → skipped, no resolvable rows")
                continue  # nothing resolved — identity unknowable, skip
            resolved.append((panel, rows))
        assignment = _assign(
            [
                (
                    panel.order_no.value,
                    {k: r["yield_cscu"] for k, r in rows.items()},
                    0 if panel.completed else panel.time_remaining_s.value,
                )
                for panel, rows in resolved
            ],
            existing,
            fingerprints,
            captured_at,
        )
        for i, (panel, rows) in enumerate(resolved):
            matched = assignment.get(i)
            if matched is not None and matched["status"] == "transferred":
                counts["skipped_transferred"] += 1
                log.append(
                    f"{_panel_desc(panel)} → SKIPPED: matched transferred "
                    f"order #{matched['order_number']} (id {matched['id']})"
                )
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
                    log.append(f"{_panel_desc(panel)} → skipped, order number unreadable")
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
            log.append(
                f"{_panel_desc(panel)} → "
                + (
                    f"merged into order #{matched['order_number']} (id {order_id})"
                    if matched is not None
                    else f"new order (id {order_id})"
                )
            )
    return counts
