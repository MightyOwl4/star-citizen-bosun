"""push_screen guards: transferred orders stay transferred."""

from __future__ import annotations

import json

import httpx

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
)
from bosun.sync.refinery import push_screen

STATION = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"  # Ruin Station
TUNGSTEN = "60f116f4-0000-0000-0000-000000000000"


def ok(value, raw=""):
    return Field(value=value, raw=raw or str(value), conf=1.0, status=FieldStatus.OK)


def row(material_uuid: str, quality: int, yield_cscu: int) -> MaterialRow:
    return MaterialRow(
        material=ok(material_uuid),
        quality=ok(quality),
        yield_cscu=ok(yield_cscu),
        todo_cscu=ok(0),
        done_cscu=ok(yield_cscu),
    )


def panel(order_no: int, rows: list[MaterialRow]) -> WorkOrderPanel:
    return WorkOrderPanel(
        order_no=ok(order_no),
        rows=rows,
        total_yield_cscu=ok(float(sum(r.yield_cscu.value for r in rows))),
        time_remaining_s=ok(0),
        completed=True,
    )


def screen(*panels: WorkOrderPanel) -> RefineryScreen:
    return RefineryScreen(station=ok(STATION), panels=list(panels))


class FakeRest:
    """Minimal REST double recording writes; GET returns canned orders."""

    def __init__(self, transferred_order_numbers: list[int]):
        self.transferred = transferred_order_numbers
        self.order_posts: list[dict] = []
        self.yield_posts: list[dict] = []
        self._next_id = 100

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.method == "GET" and request.url.path.endswith("/refinery_orders"):
            body = [{"order_number": n} for n in self.transferred]
            return httpx.Response(200, json=body)
        payload = json.loads(request.content)
        if request.url.path.endswith("/refinery_orders"):
            self.order_posts.extend(payload)
            self._next_id += 1
            return httpx.Response(201, json=[{**payload[0], "id": self._next_id}])
        if request.url.path.endswith("/refinery_order_yields"):
            self.yield_posts.extend(payload)
            return httpx.Response(201, json=payload)
        raise AssertionError(f"unexpected request: {request.method} {request.url}")


def test_transferred_orders_are_skipped_on_recapture():
    rest = FakeRest(transferred_order_numbers=[1])
    counts = push_screen(
        screen(panel(1, [row(TUNGSTEN, 858, 253)]), panel(2, [row(TUNGSTEN, 902, 73)])),
        "https://x.test",
        "key",
        transport=httpx.MockTransport(rest.handler),
    )
    assert counts["orders"] == 1
    assert counts["skipped_transferred"] == 1
    assert [p["order_number"] for p in rest.order_posts] == [2]
    assert [y["quality"] for y in rest.yield_posts] == [902]


def test_upsert_payload_never_carries_status():
    rest = FakeRest(transferred_order_numbers=[])
    push_screen(
        screen(panel(1, [row(TUNGSTEN, 858, 253)])),
        "https://x.test",
        "key",
        transport=httpx.MockTransport(rest.handler),
    )
    assert rest.order_posts, "order should have been pushed"
    assert all("status" not in p for p in rest.order_posts)
