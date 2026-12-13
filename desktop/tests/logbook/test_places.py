"""057: which Bosun location a game place code means, and how a
capture takes it."""
import json
from pathlib import Path

import httpx

from bosun.extract.models import Field, FieldStatus
from bosun.ledger.db import connect
from bosun.logbook import KINDS, places, store
from bosun.logbook.places import Places
from bosun.logbook.service import LogbookService
from bosun.sync.client import rest_client
from logbook import lines as L

LORVILLE = "aaaaaaaa-0000-4000-8000-000000000001"
RUIN = "aaaaaaaa-0000-4000-8000-000000000002"
ARC_L1 = "aaaaaaaa-0000-4000-8000-000000000003"
STATIONS = {"LORVILLE": LORVILLE, "RUIN STATION": RUIN, "ARC-L1 WIDE FOREST STATION": ARC_L1}


def test_curated_first_then_own_sightings_by_hits() -> None:
    p = Places(curated={"Stanton1_Lorville": LORVILLE},
               seen={"Stanton1_Lorville": {RUIN: 9}, "Some_Outpost": {RUIN: 3, ARC_L1: 1},
                     "Tied_Outpost": {RUIN: 2, ARC_L1: 2}})
    assert p.resolve("Stanton1_Lorville") == LORVILLE  # the curated list is the truth
    assert p.resolve("Some_Outpost") == RUIN
    assert p.resolve("Tied_Outpost") is None  # seen equally often: no answer
    assert p.resolve("Never_Seen") is None and p.resolve(None) is None
    assert p.resolve("#308639451") is None
    assert not p.wants_sighting("Stanton1_Lorville") and not p.wants_sighting("#1")
    assert p.wants_sighting("Some_Outpost")
    p.count("Tied_Outpost", ARC_L1)
    assert p.resolve("Tied_Outpost") == ARC_L1
    assert Places.from_dict(json.loads(json.dumps(p.to_dict()))) == p
    assert Places.from_dict(None) == Places()


def test_the_logbook_wins_and_a_differing_screen_is_kept_beside_it() -> None:
    assert places.located(None, None, STATIONS) is None
    f = places.located(None, RUIN, STATIONS)
    assert (f.value, f.raw, f.source, f.alt) == (RUIN, "RUIN STATION", "logbook", None)
    assert places.note(f) == "from the logbook"
    # the screen read the same place, or nothing it could resolve: no remark
    same = Field(RUIN, "RUIN STATI0N", 0.8, FieldStatus.SNAPPED, "rapidocr")
    assert places.located(same, RUIN, STATIONS).alt is None
    unread = Field(None, "R?IN", 0.3, FieldStatus.UNMATCHED, "rapidocr")
    assert places.located(unread, RUIN, STATIONS).alt is None
    # the screen read another place: the logbook still wins, and says so
    other = Field(LORVILLE, "LORVILLE", 0.9, FieldStatus.OK, "rapidocr")
    f = places.located(other, RUIN, STATIONS)
    assert f.value == RUIN and f.alt == ("LORVILLE", "screen")
    assert places.note(f) == "from the logbook — ⚠ the screen reads LORVILLE"
    # a place the vocabulary does not list cannot be pushed: no answer
    assert places.located(other, "bbbbbbbb-0000-4000-8000-000000000009", STATIONS) is None
    assert places.note(other) == "" and places.note(None) == ""


def server(calls: list) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/rest/v1")
        if path == "/rpc/logbook_place_seen":
            calls.append(json.loads(request.content))
            return httpx.Response(200, json=1)
        if path == "/game_versions":
            return httpx.Response(200, json=[{"id": 7}])
        if path == "/locations":
            assert request.url.params["game_version_id"] == "eq.7"
            return httpx.Response(200, json=[{"uuid": LORVILLE, "slug": "lorville"},
                                             {"uuid": RUIN, "slug": "ruin-station"}])
        if path == "/game_place_codes":
            return httpx.Response(200, json=[
                {"code": "Stanton1_Lorville", "location_slug": "lorville"},
                {"code": "RR_GONE", "location_slug": "not-in-this-build"}])
        if path == "/logbook_place_sightings":
            return httpx.Response(200, json=[
                {"code": "RR_ARC_L1", "location_uuid": ARC_L1, "hits": len(calls)}])
        return httpx.Response(404)
    return httpx.MockTransport(handler)


def test_fetch_ties_curated_codes_through_the_build_s_slugs() -> None:
    with rest_client("https://x.test", "anon", "t", transport=server([None, None])) as c:
        p = places.fetch(c)
    assert p.curated == {"Stanton1_Lorville": LORVILLE}
    assert p.seen == {"RR_ARC_L1": {ARC_L1: 2}}


def test_the_service_knows_where_the_player_stands_and_learns_from_a_confirm(
        tmp_path: Path) -> None:
    calls: list = []
    state = {"client": None}
    log = tmp_path / "Game.log"
    svc = LogbookService(tmp_path / "l.sqlite", KINDS, game_log_path=str(log),
                         reader_factory=lambda cb: None,
                         client_factory=lambda: state["client"])
    conn = connect(tmp_path / "l.sqlite")
    from bosun.logbook.sources.gamelog import LogFollower

    def write(*lines: str) -> None:
        with open(log, "ab") as f:
            f.write("\r\n".join([*lines, ""]).encode())

    write(L.LOGIN, L.ARRIVE)
    svc._follower = LogFollower(log, store.load_codes(conn))
    svc.places = Places(curated={"Stanton1_Lorville": LORVILLE})
    svc.step(conn)
    assert svc.here() == LORVILLE
    svc.place_confirmed(RUIN)  # the curated list ties Lorville: nothing to learn
    assert svc._sightings.empty()
    write(L.LEAVE)
    svc.step(conn)
    assert svc.here() is None  # in flight
    svc.place_confirmed(RUIN)
    assert svc._sightings.empty()
    # an untied code: nothing to offer until a capture is confirmed there
    write(L.ARRIVE_UNKNOWN, L.REQUEST_INVENTORY)
    svc.step(conn)
    assert svc.here() is None
    svc.place_confirmed(ARC_L1)
    assert svc.here() == ARC_L1  # at once, before anything is sent
    # signed out: the sighting waits and the lists are kept
    svc._sync_places(conn)
    assert calls == [] and svc._sightings.qsize() == 1
    assert store.kv_get(conn, "places")["seen"] == {"RR_ARC_L1": {ARC_L1: 1}}
    # signed in: sent, and both lists come back from the account
    state["client"] = rest_client("https://x.test", "anon", "t", transport=server(calls))
    svc._sync_places(conn)
    assert calls == [{"p_code": "RR_ARC_L1", "p_location": ARC_L1}]
    assert svc._sightings.empty() and svc.here() == ARC_L1
    assert Places.from_dict(store.kv_get(conn, "places")) == svc.places


def test_without_the_location_switch_there_is_no_place(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    log.write_bytes("\r\n".join([L.LOGIN, L.ARRIVE, ""]).encode())
    svc = LogbookService(tmp_path / "l.sqlite", frozenset({"purchase"}),
                         reader_factory=lambda cb: None)
    conn = connect(tmp_path / "l.sqlite")
    from bosun.logbook.sources.gamelog import LogFollower

    svc._follower = LogFollower(log, store.load_codes(conn))
    svc.places = Places(curated={"Stanton1_Lorville": LORVILLE})
    svc.step(conn)
    assert svc.here() is None
