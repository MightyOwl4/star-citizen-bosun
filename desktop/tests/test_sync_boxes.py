"""Box sync (042): the scanned pairs and payload, the before-fetch
filters, the diff, the build stamp rule, and the replace RPC on the
scan channel — all against a fake transport."""

from __future__ import annotations

import json

import httpx
import pytest

from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.extract.models import Field, FieldStatus, RefineryScreen
from bosun.sync.boxes import (
    box_total,
    build_newer,
    current_build,
    current_build_for,
    diff,
    fetch_before,
    missing_rows,
    patch_of,
    push_boxes,
    replace_scanned,
    scan_payload,
    scanned_pairs,
    tally,
)
from bosun.sync.client import rest_client
from bosun.sync.refinery import push_screen

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
COPPER = "0f7c2f1e-0000-0000-0000-000000000001"
LORVILLE = "a1b2c3d4-0000-0000-0000-000000000002"
USER = "e74d9c8c-0000-0000-0000-000000000000"


def ok(v):
    return Field(v, "" if v is None else str(v), 0.97, FieldStatus.OK if v is not None
                 else FieldStatus.MISSING, "rapidocr")


def box(material=IRON, quality=970, capacity=1, fill=1.0, count=1) -> BoxRead:
    return BoxRead(material=ok(material), quality=ok(quality), capacity=ok(capacity),
                   fill=ok(fill), count=ok(count))


def screen(*boxes, location=LORVILLE) -> BoxScreen:
    loc = Field(location, "LORVILLE", 1.0, FieldStatus.OK, "user") if location else None
    return BoxScreen(loc, "remembered" if location else "none", list(boxes))


class FakeRest:
    def __init__(self, holdings=None, hboxes=None, builds=None, pref=None, rpc_fail=False):
        self.holdings = holdings or []
        self.hboxes = hboxes or []
        self.builds = builds if builds is not None else [{"build": "4.10.3-LIVE.1"}]
        self.pref = pref
        self.rpc_fail = rpc_fail
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        assert request.headers.get("authorization") == "Bearer tok"
        path = request.url.path
        q = dict(request.url.params)
        if request.method == "GET" and path.endswith("/holdings"):
            return httpx.Response(200, json=self.holdings)
        if request.method == "GET" and path.endswith("/holding_boxes"):
            return httpx.Response(200, json=self.hboxes)
        if request.method == "GET" and path.endswith("/game_versions"):
            return httpx.Response(200, json=self.builds)
        if request.method == "GET" and path.endswith("/user_settings"):
            assert q["key"] == "eq.currentPatch"
            return httpx.Response(200, json=[{"value": self.pref}] if self.pref else [])
        if request.method == "POST" and path.endswith("/rpc/replace_scanned_boxes"):
            if self.rpc_fail:
                return httpx.Response(400, json={"message": "replace_scanned_boxes: empty scan"})
            body = json.loads(request.content)
            return httpx.Response(200, json=len(body["p_scan"]))
        return httpx.Response(404, json={"message": f"unexpected {request.method} {path}"})


def client(fake: FakeRest, channel="scan"):
    return rest_client("https://x.supabase.co", "anon", "tok", channel=channel,
                       transport=httpx.MockTransport(fake.handler))


# ---- scanned side -----------------------------------------------------------


def test_scanned_pairs_group_resolved_boxes_and_skip_unresolved():
    s = screen(box(), box(fill=0.5), box(quality=874), box(material=None))
    pairs = scanned_pairs(s)
    assert [(p, len(b)) for p, b in pairs.items()] == [((IRON, 970), 2), ((IRON, 874), 1)]


def test_scan_payload_shape_and_rounding():
    s = screen(box(fill=0.72249, count=3, capacity=4), box(quality=874, fill=1.0))
    assert scan_payload(s) == [
        {"material_uuid": IRON, "quality": 970,
         "boxes": [{"capacity": 4, "fill": 0.722, "count": 3}]},
        {"material_uuid": IRON, "quality": 874,
         "boxes": [{"capacity": 1, "fill": 1.0, "count": 1}]},
    ]


def test_scan_payload_refuses_what_the_server_would():
    with pytest.raises(ValueError, match="not a box size"):
        scan_payload(screen(box(capacity=None)))
    with pytest.raises(ValueError, match="does not fit"):
        scan_payload(screen(box(fill=1.2)))
    with pytest.raises(ValueError, match="does not fit"):
        scan_payload(screen(box(fill=None)))
    with pytest.raises(ValueError, match="count"):
        scan_payload(screen(box(count=0)))


# ---- before + diff ----------------------------------------------------------


def test_fetch_before_takes_every_material_pair_at_the_location():
    fake = FakeRest(
        holdings=[{"id": 7, "material_uuid": IRON, "quality": 970, "quantity": "2.000"},
                  {"id": 8, "material_uuid": IRON, "quality": 517, "quantity": "1.000"},
                  {"id": 9, "material_uuid": COPPER, "quality": None, "quantity": "3"}],
        hboxes=[{"holding_id": 7, "capacity_scu": "1", "fill_scu": "1.000", "count": 2,
                 "source": "scan"}],
    )
    with client(fake) as c:
        before = fetch_before(c, USER, LORVILLE)
    assert set(before) == {(IRON, 970), (IRON, 517)}  # the quality-less row is no pair
    assert before[(IRON, 970)].quantity == 2.0
    assert [(b.capacity, b.fill, b.count) for b in before[(IRON, 970)].boxes] == [(1, 1.0, 2)]
    assert before[(IRON, 517)].boxes == []
    hq = dict(fake.requests[0].url.params)
    assert hq["user_id"] == f"eq.{USER}" and hq["location_uuid"] == f"eq.{LORVILLE}"
    assert hq["unit"] == "eq.scu" and hq["material_uuid"] == "not.is.null"
    assert set(dict(fake.requests[1].url.params)["holding_id"][4:-1].split(",")) == {"7", "8"}


def test_diff_rows_before_scanned_delta_and_unknown_before():
    s = screen(box(fill=0.5), box(fill=0.8, count=2), box(quality=874))
    fake = FakeRest(holdings=[{"id": 7, "material_uuid": IRON, "quality": 970, "quantity": "2"}])
    with client(fake) as c:
        before = fetch_before(c, USER, LORVILLE)
    rows = diff(before, s)
    assert [(r.quality, r.before, r.scanned, r.delta) for r in rows] == [
        (970, 2.0, 2.1, 0.1), (874, None, 1.0, 1.0)]
    assert len(rows[0].boxes) == 2
    unknown = diff(None, s)
    assert [r.before for r in unknown] == [None, None]


# ---- build stamp ------------------------------------------------------------


def test_build_rule_follows_the_web():
    assert patch_of("4.10.3-LIVE.12660092") == "4.10" and patch_of("4.10") == "4.10"
    assert build_newer("4.10.3", "4.10.2-LIVE.1") and not build_newer("4.10", "4.10.2")
    assert not build_newer("junk", "4.10")
    # no preference: the snapshot
    assert current_build_for("4.10.2-LIVE.1", "") == "4.10.2-LIVE.1"
    # same patch, snapshot not behind: the precise snapshot build
    assert current_build_for("4.10.3-LIVE.9", "4.10.3") == "4.10.3-LIVE.9"
    # patch day: the snapshot lags, the preference wins
    assert current_build_for("4.10.2-LIVE.1", "4.10.3") == "4.10.3"
    assert current_build_for("4.9.0-LIVE.1", "4.10") == "4.10"


def test_current_build_reads_snapshot_and_preference():
    with client(FakeRest()) as c:
        assert current_build(c, USER) == "4.10.3-LIVE.1"
    with client(FakeRest(builds=[{"build": "4.10.2-LIVE.1"}], pref="4.10.3")) as c:
        assert current_build(c, USER) == "4.10.3"
    with client(FakeRest(builds=[])) as c, pytest.raises(ValueError, match="no game build"):
        current_build(c, USER)


# ---- replace ----------------------------------------------------------------


def test_replace_sends_one_rpc_on_the_scan_channel():
    fake = FakeRest()
    s = screen(box(fill=0.5), box(quality=874, capacity=4, fill=4, count=3))
    with client(fake) as c:
        assert replace_scanned(c, LORVILLE, "4.10.3-LIVE.1", s) == 2
    req = fake.requests[-1]
    assert req.headers["x-bosun-channel"] == "scan"
    body = json.loads(req.content)
    assert body["p_location_uuid"] == LORVILLE and body["p_recorded_build"] == "4.10.3-LIVE.1"
    assert body["p_scan"][1]["boxes"] == [{"capacity": 4, "fill": 4.0, "count": 3}]


def test_replace_sends_nothing_for_an_empty_scan_and_raises_on_failure():
    fake = FakeRest()
    with client(fake) as c, pytest.raises(ValueError, match="nothing scanned"):
        replace_scanned(c, LORVILLE, "b", screen(box(material=None)))
    assert fake.requests == []
    failing = FakeRest(rpc_fail=True)
    with client(failing) as c, pytest.raises(httpx.HTTPStatusError):
        replace_scanned(c, LORVILLE, "b", screen(box()))


def test_push_boxes_end_to_end_and_its_gates():
    fake = FakeRest(builds=[{"build": "4.10.2-LIVE.1"}], pref="4.10.3")  # patch day
    n, build = push_boxes(screen(box()), "https://x.supabase.co", "anon", "tok", USER,
                          transport=httpx.MockTransport(fake.handler))
    assert (n, build) == (1, "4.10.3")
    assert [r.url.path.rsplit("/", 1)[1] for r in fake.requests] == [
        "game_versions", "user_settings", "replace_scanned_boxes"]
    with pytest.raises(ValueError, match="location unresolved"):
        push_boxes(screen(box(), location=None), "u", "k", "tok", USER)
    with pytest.raises(ValueError, match="not signed in"):
        push_boxes(screen(box()), "u", "k", "", USER)


def test_refinery_push_still_refuses_without_a_token():
    with pytest.raises(ValueError, match="not signed in"):
        push_screen(RefineryScreen(station=ok(LORVILLE), panels=[]), "u", "k", "", "")


def test_missing_rows_are_the_scanned_materials_unscanned_qualities():
    """The first production scan (2026-11-14) met a ghosted pair the
    kiosk no longer showed; a material the scan never met is not offered
    at all (a kiosk filtered to one ore hides the others)."""
    s = screen(box(quality=970))
    fake = FakeRest(
        holdings=[{"id": 7, "material_uuid": IRON, "quality": 970, "quantity": "1"},
                  {"id": 8, "material_uuid": IRON, "quality": 667, "quantity": "0.5"},
                  {"id": 9, "material_uuid": COPPER, "quality": 855, "quantity": "3"}],
        hboxes=[{"holding_id": 8, "capacity_scu": "1", "fill_scu": "0.500", "count": 1,
                 "source": "scan"}],
    )
    with client(fake) as c:
        before = fetch_before(c, USER, LORVILLE)
    rows = missing_rows(before, s)
    assert [(r.material, r.quality, r.quantity) for r in rows] == [(IRON, 667, 0.5)]
    assert [(b.capacity, b.fill, b.count) for b in rows[0].boxes] == [(1, 0.5, 1)]
    assert missing_rows(None, s) == [] and missing_rows({}, s) == []


def test_replace_sends_the_ticked_deletions_and_push_passes_them_through():
    fake = FakeRest()
    with client(fake) as c:
        replace_scanned(c, LORVILLE, "b", screen(box()), delete=[(IRON, 667)])
    body = json.loads(fake.requests[-1].content)
    assert body["p_delete"] == [{"material_uuid": IRON, "quality": 667}]
    fake = FakeRest()
    with client(fake) as c:
        replace_scanned(c, LORVILLE, "b", screen(box()))
    assert "p_delete" not in json.loads(fake.requests[-1].content)
    fake = FakeRest()
    push_boxes(screen(box()), "https://x.supabase.co", "anon", "tok", USER,
               transport=httpx.MockTransport(fake.handler), delete=[(IRON, 667)])
    rpc = [r for r in fake.requests if r.url.path.endswith("/replace_scanned_boxes")][-1]
    assert json.loads(rpc.content)["p_delete"] == [{"material_uuid": IRON, "quality": 667}]


def test_pieces_total_by_count_and_push_as_a_quantity_without_boxes():
    """Field 2026-11-14 (Aphorite, 13 and 67 pieces): a gem's read is a
    0.001 SCU box stacked X13; the ledger holds 13."""
    gems = [box(quality=348, capacity=0.001, fill=0.001, count=13)]
    assert box_total(gems) == 13
    assert scan_payload(screen(*gems, box(quality=970))) == [
        {"material_uuid": IRON, "quality": 348, "quantity": 13, "boxes": []},
        {"material_uuid": IRON, "quality": 970,
         "boxes": [{"capacity": 1, "fill": 1.0, "count": 1}]},
    ]
    with pytest.raises(ValueError, match="pieces and boxes"):
        scan_payload(screen(gems[0], box(quality=348)))
    with pytest.raises(ValueError, match="count"):
        scan_payload(screen(box(quality=348, capacity=0.001, fill=0.001, count=0)))


def test_a_push_failure_says_what_the_server_said():
    """Field 2026-11-14: prod a migration behind the app answered 400
    "a scanned pair needs at least one box"; the dialog showed httpx's
    generic line. The RAISE text is the error."""
    def refusing(request):
        return httpx.Response(400, json={"code": "P0001", "message":
                              "replace_scanned_boxes: a scanned pair needs at least one box"})
    c = rest_client("https://x.supabase.co", "anon", "tok", channel="scan",
                    transport=httpx.MockTransport(refusing))
    with c, pytest.raises(httpx.HTTPStatusError,
                          match="400 from replace_scanned_boxes: .*at least one box"):
        replace_scanned(c, LORVILLE, "b", screen(box()))


def test_the_tally_says_pieces_for_gems():
    """User 2026-11-14: the tray said "80 boxes" of Aphorite gems."""
    gem = box(quality=348, capacity=0.001, fill=0.001, count=13)
    more = box(quality=523, capacity=0.001, fill=0.001, count=67)
    assert tally([box(count=3), box(count=1)]) == "4 boxes"
    assert tally([gem, more]) == "80 pieces"
    assert tally([box(), gem]) == "1 box, 13 pieces"
    assert tally([]) == "0 boxes"


def test_an_eighth_scu_box_pushes_as_a_box_with_its_fill():
    """Field 2026-12-29: two eighth-SCU boxes, 0.014 and 0.009 SCU."""
    a, b = box(capacity=0.125, fill=0.014), box(capacity=0.125, fill=0.009)
    assert not a.pieces and box_total([a, b]) == 0.023
    assert tally([a, b]) == "2 boxes"
    [pair] = scan_payload(screen(a, b))
    assert pair["boxes"] == [{"capacity": 0.125, "fill": 0.014, "count": 1},
                             {"capacity": 0.125, "fill": 0.009, "count": 1}]
    assert scan_payload(screen(box(capacity=4, fill=4.0)))[0][
        "boxes"][0]["capacity"] == 4
