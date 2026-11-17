"""push_screen: content-fingerprint identity (00017) + dialog edits."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import httpx

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
)
from bosun.sync.refinery import push_screen

RECENT = datetime.now(tz=UTC).isoformat()
STALE = (datetime.now(tz=UTC) - timedelta(days=10)).isoformat()

STATION = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"  # Ruin Station
TUNGSTEN = "60f116f4-0000-0000-0000-000000000000"
USER = "e74d9c8c-0000-0000-0000-000000000000"  # signed-in auth id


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


def panel(
    order_no: int, rows: list[MaterialRow], remaining_s: int | None = None
) -> WorkOrderPanel:
    """A COMPLETED panel by default; `remaining_s` makes it a cooking one."""
    return WorkOrderPanel(
        order_no=ok(order_no),
        rows=rows,
        total_yield_cscu=ok(float(sum(r.yield_cscu.value for r in rows))),
        time_remaining_s=ok(remaining_s or 0),
        completed=remaining_s is None,
    )


def screen(*panels: WorkOrderPanel) -> RefineryScreen:
    return RefineryScreen(station=ok(STATION), panels=list(panels))


class FakeRest:
    """REST double: canned orders/yields on GET, records all writes."""

    def __init__(self, orders=None, yields=None):
        self.orders = orders or []  # [{id, order_number, status}]
        self.yields = yields or []  # [{order_id, material_uuid, quality}]
        self.order_posts: list[dict] = []
        self.order_patches: list[tuple[str, dict]] = []
        self.yield_posts: list[dict] = []
        self._next_id = 100

    def handler(self, request: httpx.Request) -> httpx.Response:
        # every request must run as the signed-in user (feature 006)
        assert request.headers.get("authorization") == "Bearer tok"
        path = request.url.path
        if request.method == "GET" and path.endswith("/refinery_orders"):
            return httpx.Response(200, json=self.orders)
        if request.method == "GET" and path.endswith("/refinery_order_yields"):
            return httpx.Response(200, json=self.yields)
        if request.method == "PATCH" and path.endswith("/refinery_orders"):
            self.order_patches.append(
                (str(request.url.params.get("id")), json.loads(request.content))
            )
            return httpx.Response(200, json=[])
        payload = json.loads(request.content)
        if path.endswith("/refinery_orders"):
            self.order_posts.extend(payload)
            self._next_id += 1
            return httpx.Response(201, json=[{**payload[0], "id": self._next_id}])
        if path.endswith("/refinery_order_yields"):
            self.yield_posts.extend(payload)
            return httpx.Response(201, json=payload)
        raise AssertionError(f"unexpected request: {request.method} {request.url}")


def push(rest: FakeRest, s: RefineryScreen, captured_at: datetime | None = None) -> dict[str, int]:
    return push_screen(s, "https://x.test", "key", auth_token="tok", user_id=USER,
                       captured_at=captured_at, transport=httpx.MockTransport(rest.handler))


def test_transferred_content_is_skipped_on_recapture():
    # exact identity: full row set, every yield present and equal
    rest = FakeRest(
        orders=[{"id": 1, "order_number": 1, "status": "transferred", "updated_at": RECENT}],
        yields=[{"order_id": 1, "material_uuid": TUNGSTEN, "quality": 858,
                 "yield_cscu": 253}],
    )
    counts = push(rest, screen(
        panel(1, [row(TUNGSTEN, 858, 253)]),   # same content — banked already
        panel(2, [row(TUNGSTEN, 902, 73)]),    # genuinely new
    ))
    assert counts["skipped_transferred"] == 1
    assert counts["orders"] == 1
    assert [p["order_number"] for p in rest.order_posts] == [2]


def test_transferred_skip_requires_exact_identity():
    # user rule 2026-07-21: past orders must not prevent current ones.
    # Same regional ore at the same quality code recurs constantly —
    # partial overlap or a missing stored yield is NOT a recapture.
    rest = FakeRest(
        orders=[
            {"id": 1, "order_number": 3, "status": "transferred", "updated_at": RECENT},
            {"id": 2, "order_number": 4, "status": "transferred", "updated_at": RECENT},
        ],
        yields=[
            # id 1: same bucket as the new order but different yield
            {"order_id": 1, "material_uuid": TUNGSTEN, "quality": 858,
             "yield_cscu": 1124},
            # id 2: same bucket, yield unknown (None) — identity unprovable
            {"order_id": 2, "material_uuid": TUNGSTEN, "quality": 902},
        ],
    )
    counts = push(rest, screen(
        panel(1, [row(TUNGSTEN, 858, 1650)]),  # new job, recurring ore code
        panel(2, [row(TUNGSTEN, 902, 73)]),    # yield mismatch unprovable
    ))
    assert counts["skipped_transferred"] == 0
    assert counts["orders"] == 2


def test_stale_transferred_orders_cannot_block_new_captures():
    # user rule 2026-07-21: a single-ore high-Q miner reproduces exact
    # fingerprints eventually — transferred orders outside the 3-day
    # window are history, not recapture candidates
    rest = FakeRest(
        orders=[{"id": 1, "order_number": 1, "status": "transferred",
                 "updated_at": STALE}],
        yields=[{"order_id": 1, "material_uuid": TUNGSTEN, "quality": 858,
                 "yield_cscu": 253}],
    )
    counts = push(rest, screen(panel(1, [row(TUNGSTEN, 858, 253)])))
    assert counts["skipped_transferred"] == 0
    assert counts["orders"] == 1


def test_renumbered_order_matches_by_content():
    # physical order was #4; after collections the terminal shows #2 —
    # the fingerprint identifies it and the record adopts the number
    rest = FakeRest(
        orders=[{"id": 9, "order_number": 4, "status": "processing"}],
        yields=[{"order_id": 9, "material_uuid": TUNGSTEN, "quality": 858}],
    )
    counts = push(rest, screen(panel(2, [row(TUNGSTEN, 858, 253)])))
    assert counts["orders"] == 1
    assert rest.order_posts == []  # updated, not duplicated
    assert rest.order_patches[0][0] == "eq.9"
    assert rest.order_patches[0][1]["order_number"] == 2
    assert rest.yield_posts[0]["order_id"] == 9


def test_same_number_disjoint_content_is_a_new_order():
    # the dangerous live case: a NEW order inherited number 2 — zero
    # yield-key overlap with the old record means no merge, new row
    rest = FakeRest(
        orders=[{"id": 2, "order_number": 2, "status": "processing"}],
        yields=[{"order_id": 2, "material_uuid": TUNGSTEN, "quality": 858}],
    )
    counts = push(rest, screen(panel(2, [row(TUNGSTEN, 902, 73)])))
    assert counts["orders"] == 1
    assert rest.order_patches == []  # old record untouched
    assert [p["order_number"] for p in rest.order_posts] == [2]
    assert rest.yield_posts[0]["order_id"] == 101  # the new record's id


def test_order_payload_never_carries_status():
    rest = FakeRest()
    push(rest, screen(panel(1, [row(TUNGSTEN, 858, 253)])))
    assert rest.order_posts, "order should have been pushed"
    assert all("status" not in p for p in rest.order_posts)


class FakeItem:
    def __init__(self, t):
        self._t = t

    def text(self):
        return self._t


class FakeTable:
    def __init__(self, grid):
        self._grid = grid

    def item(self, r, c):
        return FakeItem(self._grid[r][c])

    def rowCount(self):  # noqa: N802 (Qt API)
        return len(self._grid)

    def columnCount(self):  # noqa: N802 (Qt API)
        return 6


def test_dialog_edits_apply_material_and_order(vocab):
    from bosun.ui.confirm import _apply_edits

    s = screen(panel(1, [row(TUNGSTEN, 858, 253)]))
    p = s.panels[0]
    p.order_no = Field(None, "", 0.0, FieldStatus.MISSING)
    r0 = p.rows[0]
    r0.material = Field(None, "TUNGSTEN.", 0.4, FieldStatus.UNMATCHED)
    _apply_edits(s, FakeTable([["4", "TUNGSTEN", "858", "253", "249", "4"]]), vocab)
    assert p.order_no.value == 4
    assert r0.material.value is not None  # re-resolved against vocab
    assert r0.quality.value == 858


def test_dialog_order_edit_on_any_row_applies(vocab):
    # users type the order number wherever the cursor is — a value on
    # the panel's SECOND row must still reach the push
    from bosun.ui.confirm import _apply_edits

    s = screen(panel(1, [row(TUNGSTEN, 858, 253), row(TUNGSTEN, 902, 73)]))
    p = s.panels[0]
    p.order_no = Field(None, "", 0.0, FieldStatus.MISSING)
    _apply_edits(s, FakeTable([
        ["", "TUNGSTEN", "858", "253", "249", "4"],
        ["4", "TUNGSTEN", "902", "73", "73", "1"],
    ]), vocab)
    assert p.order_no.value == 4


def test_dialog_blocks_garbage_before_the_push(vocab):
    # the corruption gate: typed q1500, off-tier qualities, and leftover
    # OCR digit-garbage must never reach the ledger
    from bosun.ui.confirm import _table_problems

    bad = FakeTable([
        ["1", "TUNGSTEN", "1500", "253", "249", "4"],     # beyond any tier
        ["1", "TUNGSTEN", "859", "73", "73", "1"],        # not a TUNGSTEN tier
        ["0", "TUNGSTEN", "858", "2530249", "", ""],      # order 0 + fine yield
        ["1", "MYSTERYORE", "999", "73", "73", "1"],      # unknown material: range only
        ["1", "TUNGSTEN", "858", "302 73 73", "", ""],    # OCR junk in yield
    ])
    problems = {(r, c) for r, c, _ in _table_problems(bad, vocab)}
    assert (0, 2) in problems
    assert (1, 2) in problems
    assert (2, 0) in problems
    assert (2, 3) not in problems  # digits are digits, even big ones, for yield
    assert (3, 2) not in problems  # 999 within range, material unknown
    assert (4, 3) in problems

    clean = FakeTable([["1", "TUNGSTEN", "858", "253", "249", "4"]])
    assert _table_problems(clean, vocab) == []


def test_scroll_capture_beats_transferred_key_collision():
    # live regression (2026-07-19): scroll-2 of the big processing
    # order shared ONE (material, quality) key with a small transferred
    # order (ratio 0.5) and was wrongly skipped as "already banked".
    # Winner-takes-all overlap must hand it to the live order.
    M = [f"00000000-0000-0000-0000-00000000000{i}" for i in range(1, 7)]
    rest = FakeRest(
        orders=[
            {"id": 3, "order_number": 3, "status": "transferred", "updated_at": RECENT},
            {"id": 9, "order_number": 4, "status": "processing"},
        ],
        yields=[
            {"order_id": 3, "material_uuid": M[0], "quality": 330},
            {"order_id": 3, "material_uuid": M[1], "quality": 325},  # collides
            {"order_id": 9, "material_uuid": M[2], "quality": 886},
            {"order_id": 9, "material_uuid": M[3], "quality": 880},
            {"order_id": 9, "material_uuid": M[4], "quality": 510},
            {"order_id": 9, "material_uuid": M[0], "quality": 330},
        ],
    )
    counts = push(rest, screen(panel(2, [  # terminal renumbered 4 -> 2
        row(M[2], 886, 38), row(M[3], 880, 53), row(M[4], 510, 56),
        row(M[1], 325, 533), row(M[5], 896, 22),  # scroll-2 newcomers
    ])))
    assert counts["skipped_transferred"] == 0
    assert counts["orders"] == 1
    assert rest.order_posts == []               # no duplicate created
    assert rest.order_patches[0][0] == "eq.9"   # live order took the panel
    assert {y["quality"] for y in rest.yield_posts} == {886, 880, 510, 325, 896}


RICCITE = "aaaa0000-0000-0000-0000-000000000000"
STILERON = "8cd317a3-0000-0000-0000-000000000000"
TARANITE = "bbbb0000-0000-0000-0000-000000000000"
CORUNDUM = "cccc0000-0000-0000-0000-000000000000"
TIN = "dddd0000-0000-0000-0000-000000000000"
LARANITE = "eeee0000-0000-0000-0000-000000000000"


def test_shared_tier_bucket_does_not_swallow_small_order():
    # LIVE CORRUPTION (2026-07-19): the big order #4 shares ONE bucket
    # (Stileron q330) with the small 2-row order #3 — ratio hit 0.5 and
    # #4's panel swallowed #3's record. Small fingerprints need real
    # overlap evidence: #4 must become a NEW order, #3 stays intact.
    rest = FakeRest(
        orders=[{"id": 3, "order_number": 3, "status": "processing"}],
        yields=[
            {"order_id": 3, "material_uuid": STILERON, "quality": 330},
            {"order_id": 3, "material_uuid": RICCITE, "quality": 325},
        ],
    )
    counts = push(rest, screen(panel(4, [
        row(STILERON, 330, 986), row(STILERON, 681, 288), row(CORUNDUM, 665, 136),
        row(CORUNDUM, 793, 86), row(CORUNDUM, 886, 38), row(TIN, 880, 53),
        row(LARANITE, 510, 56),
    ])))
    assert counts["orders"] == 1
    assert rest.order_patches == []          # order 3 untouched
    assert [p["order_number"] for p in rest.order_posts] == [4]


def test_panels_of_one_screen_claim_distinct_orders():
    # Exclusivity: panels on one screen are distinct physical orders —
    # even when a big panel would (weakly) match a small order that its
    # neighbour panel matches exactly, each DB order is claimed once.
    rest = FakeRest(
        orders=[
            {"id": 2, "order_number": 2, "status": "processing"},
            {"id": 3, "order_number": 3, "status": "processing"},
        ],
        yields=[
            {"order_id": 2, "material_uuid": STILERON, "quality": 517},
            {"order_id": 2, "material_uuid": STILERON, "quality": 681},
            {"order_id": 2, "material_uuid": TARANITE, "quality": 646},
            {"order_id": 3, "material_uuid": STILERON, "quality": 330},
            {"order_id": 3, "material_uuid": RICCITE, "quality": 325},
        ],
    )
    counts = push(rest, screen(
        panel(2, [row(STILERON, 517, 215), row(STILERON, 681, 76), row(TARANITE, 646, 33)]),
        panel(3, [row(STILERON, 330, 1124), row(RICCITE, 325, 1129)]),
        panel(4, [
            row(STILERON, 330, 986), row(STILERON, 681, 288), row(CORUNDUM, 665, 136),
            row(CORUNDUM, 793, 86), row(CORUNDUM, 886, 38), row(TIN, 880, 53),
            row(LARANITE, 510, 56),
        ]),
    ))
    assert counts["orders"] == 3
    patched = sorted(p[0] for p in rest.order_patches)
    assert patched == ["eq.2", "eq.3"]       # exact matches merge in place
    assert [p["order_number"] for p in rest.order_posts] == [4]  # 4 is NEW


def test_refinery_clock_decides_between_content_twins():
    # 2026-11-17: order #3 (Stileron q330) still cooking; two finished
    # orders collected, so the terminal renumbers it #1 — and a NEW
    # #3 with the very same single row and yield lands behind it. Both
    # panels match the old record; the inherited number points at the
    # wrong one. The stored ETA (1h43m out) picks the real continuation.
    now = datetime(2026, 11, 17, 12, 0, tzinfo=UTC)
    rest = FakeRest(
        orders=[{
            "id": 7, "order_number": 3, "status": "processing",
            "eta": (now + timedelta(hours=1, minutes=43)).isoformat(),
        }],
        yields=[{"order_id": 7, "material_uuid": STILERON, "quality": 330, "yield_cscu": 1713}],
    )
    counts = push(rest, screen(
        panel(1, [row(STILERON, 330, 1713)], remaining_s=(1 * 60 + 43) * 60 + 20),
        panel(3, [row(STILERON, 330, 1713)], remaining_s=(16 * 60 + 57) * 60),
    ), captured_at=now)
    assert counts["orders"] == 2
    assert rest.order_patches == [("eq.7", {
        "captured_at": now.isoformat(),
        "eta": (now + timedelta(hours=1, minutes=43, seconds=20)).isoformat(),
        "updated_at": now.isoformat(),
        "order_number": 1,                                      # adopted
    })]
    assert [p["order_number"] for p in rest.order_posts] == [3]  # the twin is NEW
    assert [y["order_id"] for y in rest.yield_posts] == [7, 101]


def test_refinery_clock_ready_panel_agrees_with_any_past_eta():
    # a READY panel shows no timer; it is the continuation of a record
    # whose ETA has passed, however long ago — the cooking twin is new
    now = datetime(2026, 11, 17, 12, 0, tzinfo=UTC)
    rest = FakeRest(
        orders=[{
            "id": 7, "order_number": 2, "status": "processing",
            "eta": (now - timedelta(hours=5)).isoformat(),
        }],
        yields=[{"order_id": 7, "material_uuid": STILERON, "quality": 330, "yield_cscu": 1713}],
    )
    push(rest, screen(
        panel(2, [row(STILERON, 330, 1713)], remaining_s=3 * 3600),  # same number, cooking
        panel(1, [row(STILERON, 330, 1713)]),                        # ready
    ), captured_at=now)
    assert [p[0] for p in rest.order_patches] == ["eq.7"]
    assert rest.order_patches[0][1]["order_number"] == 1
    assert [p["order_number"] for p in rest.order_posts] == [2]


def test_without_an_eta_the_number_still_breaks_the_tie():
    # legacy records (eta null) fall back to the on-screen number
    now = datetime(2026, 11, 17, 12, 0, tzinfo=UTC)
    rest = FakeRest(
        orders=[{"id": 7, "order_number": 3, "status": "processing", "eta": None}],
        yields=[{"order_id": 7, "material_uuid": STILERON, "quality": 330, "yield_cscu": 1713}],
    )
    push(rest, screen(
        panel(1, [row(STILERON, 330, 1713)], remaining_s=6000),
        panel(3, [row(STILERON, 330, 1713)], remaining_s=60000),
    ), captured_at=now)
    assert rest.order_patches[0][1]["order_number"] == 3
    assert [p["order_number"] for p in rest.order_posts] == [1]


def test_yield_value_conflict_is_a_hard_reject():
    # user rule (2026-07-19): the operator reviews values before push,
    # and YIELD is fixed at order setup — a shared q-bucket whose
    # yields disagree (q330: 1124 vs 986) is a DIFFERENT physical
    # order. Even overlap 2 (accept territory) must not merge.
    rest = FakeRest(
        orders=[{"id": 3, "order_number": 3, "status": "processing"}],
        yields=[
            {"order_id": 3, "material_uuid": STILERON, "quality": 330, "yield_cscu": 1124},
            {"order_id": 3, "material_uuid": RICCITE, "quality": 325, "yield_cscu": 1129},
        ],
    )
    counts = push(rest, screen(panel(4, [
        row(STILERON, 330, 986), row(RICCITE, 325, 533),
    ])))
    assert counts["orders"] == 1
    assert rest.order_patches == []                          # no merge
    assert [p["order_number"] for p in rest.order_posts] == [4]


def test_yield_positions_mirror_screen_order_and_merges_append():
    # new order: positions follow the SCREEN row order (not quality)
    rest = FakeRest()
    push(rest, screen(panel(1, [row(TUNGSTEN, 902, 73), row(TUNGSTEN, 858, 253)])))
    assert [(y["quality"], y["position"]) for y in rest.yield_posts] == [(902, 0), (858, 1)]

    # merge: existing rows keep their terminal slot, newcomers append
    rest = FakeRest(
        orders=[{"id": 9, "order_number": 1, "status": "processing"}],
        yields=[{"order_id": 9, "material_uuid": TUNGSTEN, "quality": 902,
                 "yield_cscu": 73, "position": 0}],
    )
    push(rest, screen(panel(1, [row(TUNGSTEN, 902, 73), row(TUNGSTEN, 858, 253)])))
    by_quality = {y["quality"]: y.get("position") for y in rest.yield_posts}
    assert by_quality == {902: 0, 858: 1}
