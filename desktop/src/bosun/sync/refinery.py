"""Push a validated RefineryScreen to the shared database.

Orders upsert by (user, location, order_number); yield rows MERGE by
(order, material, quality) — repeated captures accumulate scrolled-in
rows instead of clobbering them. Already-transferred orders are skipped
entirely (recapture must not resurrect them). Dev session user until
OAuth (T12).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import httpx

from bosun.extract.models import RefineryScreen

DEV_USER_ID = "00000000-0000-4000-8000-000000000001"


def push_screen(
    screen: RefineryScreen,
    supabase_url: str,
    supabase_key: str,
    captured_at: datetime | None = None,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, int]:
    if screen.station.value is None:
        raise ValueError("station unresolved — cannot push")
    captured_at = captured_at or datetime.now(tz=UTC)
    counts = {"orders": 0, "yields": 0, "skipped_rows": 0, "skipped_transferred": 0}
    headers = {
        "apikey": supabase_key,
        "content-type": "application/json",
        "prefer": "resolution=merge-duplicates,return=representation",
    }
    with httpx.Client(
        base_url=f"{supabase_url}/rest/v1", headers=headers, timeout=30, transport=transport
    ) as c:
        # Guard: a terminal keeps showing orders the user already
        # transferred in the web app — recapturing must not resurrect
        # them to 'processing' (double-transfer would double holdings).
        tr = c.get(
            "/refinery_orders",
            params={
                "user_id": f"eq.{DEV_USER_ID}",
                "location_uuid": f"eq.{screen.station.value}",
                "status": "eq.transferred",
                "select": "order_number",
            },
        )
        tr.raise_for_status()
        transferred = {row["order_number"] for row in tr.json()}
        for panel in screen.panels:
            if panel.order_no.value is None:
                counts["skipped_rows"] += len(panel.rows)
                continue
            if panel.order_no.value in transferred:
                counts["skipped_transferred"] += 1
                continue
            eta = None
            if panel.completed:
                eta = captured_at.isoformat()  # ready to collect NOW
            elif panel.time_remaining_s.value is not None:
                eta = (captured_at + timedelta(seconds=panel.time_remaining_s.value)).isoformat()
            resp = c.post(
                "/refinery_orders",
                params={"on_conflict": "user_id,location_uuid,order_number"},
                # no "status" key: inserts take the column default
                # ('processing'); upserts must never overwrite it
                json=[{
                    "user_id": DEV_USER_ID,
                    "location_uuid": screen.station.value,
                    "order_number": panel.order_no.value,
                    "captured_at": captured_at.isoformat(),
                    "eta": eta,
                    "updated_at": captured_at.isoformat(),
                }],
            )
            resp.raise_for_status()
            order_id = resp.json()[0]["id"]
            counts["orders"] += 1

            rows = []
            for r in panel.rows:
                incomplete = (
                    r.material.value is None
                    or r.quality.value is None
                    or r.yield_cscu.value is None
                )
                if incomplete:
                    counts["skipped_rows"] += 1
                    continue
                rows.append({
                    "order_id": order_id,
                    "material_uuid": r.material.value,
                    "quality": r.quality.value,
                    "yield_cscu": r.yield_cscu.value,
                    "done_cscu": r.done_cscu.value,
                })
            if rows:
                yr = c.post(
                    "/refinery_order_yields",
                    params={"on_conflict": "order_id,material_uuid,quality"},
                    json=rows,
                )
                yr.raise_for_status()
                counts["yields"] += len(rows)
    return counts
