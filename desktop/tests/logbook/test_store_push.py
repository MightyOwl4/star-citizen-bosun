import json
from datetime import UTC, datetime, timedelta

import httpx

from bosun.ledger.db import connect
from bosun.logbook import store
from bosun.logbook.parse import Event
from bosun.logbook.push import push_once
from bosun.sync.client import rest_client


def iso(days_ago: float = 0.0) -> str:
    t = datetime.now(UTC) - timedelta(days=days_ago)
    return t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def ev(i: int, kind: str = "cargo_left", days_ago: float = 0.0) -> Event:
    return Event(iso(days_ago), kind, {"tiles": i})


def client_for(handler) -> httpx.Client:
    return rest_client("https://x.test", "anon", "token", transport=httpx.MockTransport(handler))


def test_a_reread_adds_nothing() -> None:
    conn = connect(":memory:")
    events = [ev(1), ev(2)]
    assert len(store.add_events(conn, events, "log")) == 2
    assert store.add_events(conn, events, "import") == []
    assert store.counts(conn) == {"total": 2, "unsent": 2, "local_only": 0}


def test_events_past_the_servers_window_stay_local() -> None:
    conn = connect(":memory:")
    store.add_events(conn, [ev(1, days_ago=120), ev(2, days_ago=1)], "import")
    waiting = store.unsent(conn)
    assert [r["payload"]["tiles"] for r in waiting] == [2]


def test_codes_are_seeded_and_learned_ones_persist() -> None:
    conn = connect(":memory:")
    assert store.load_codes(conn)[2026442305] == "RR_P6_LEO"
    store.save_codes(conn, {777: "RR_ARC_L1"})
    store.save_codes(conn, {888: "RR_MIC_L1"})
    codes = store.load_codes(conn)
    assert codes[777] == "RR_ARC_L1" and codes[888] == "RR_MIC_L1"


def test_clear_empties_events_and_facts() -> None:
    conn = connect(":memory:")
    store.add_events(conn, [ev(1)], "log")
    store.kv_set(conn, "balance", 5)
    store.clear(conn)
    assert store.counts(conn)["total"] == 0 and store.kv_get(conn, "balance") is None


def test_push_sends_batches_through_the_door_and_marks_them() -> None:
    conn = connect(":memory:")
    store.add_events(conn, [ev(i) for i in range(450)], "log")
    calls: list[list[dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/rest/v1/rpc/logbook_append"
        assert request.headers["authorization"] == "Bearer token"
        calls.append(json.loads(request.content)["p_events"])
        return httpx.Response(200, json=len(calls[-1]))

    with client_for(handler) as c:
        assert push_once(conn, c) == 450
    assert [len(b) for b in calls] == [200, 200, 50]
    assert set(calls[0][0]) == {"key", "kind", "at", "payload"}
    assert store.counts(conn)["unsent"] == 0
    with client_for(handler) as c:
        assert push_once(conn, c) == 0
    assert len(calls) == 3


def test_a_failed_push_loses_nothing() -> None:
    conn = connect(":memory:")
    store.add_events(conn, [ev(1), ev(2)], "log")
    with client_for(lambda r: httpx.Response(503)) as c:
        try:
            push_once(conn, c)
            raise AssertionError("expected an error")
        except httpx.HTTPStatusError:
            pass
    assert store.counts(conn)["unsent"] == 2


def test_one_refused_event_does_not_hold_the_rest_back() -> None:
    conn = connect(":memory:")
    store.add_events(conn, [ev(1), ev(2), ev(3)], "log")

    def handler(request: httpx.Request) -> httpx.Response:
        batch = json.loads(request.content)["p_events"]
        if any(e["payload"]["tiles"] == 2 for e in batch):
            return httpx.Response(400, json={"message": "logbook: an event is malformed"})
        return httpx.Response(200, json=len(batch))

    with client_for(handler) as c:
        assert push_once(conn, c) == 2
    rows = conn.execute("SELECT payload, sent_at FROM logbook_events ORDER BY id").fetchall()
    assert [(json.loads(p)["tiles"], s == "rejected") for p, s in rows] == [
        (1, False), (2, True), (3, False)]
    assert store.counts(conn)["unsent"] == 0


def test_events_too_old_to_send_are_counted_apart_from_those_waiting(tmp_path) -> None:
    # an import of old sessions leaves thousands the server will never
    # take; Settings showed them all as "waiting to be sent"
    conn = connect(tmp_path / "l.sqlite")
    now = datetime(2026, 12, 19, tzinfo=UTC)
    stamp = lambda days: (now - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.000Z")  # noqa: E731
    store.add_events(conn, [Event(stamp(200), "balance", {"balance": 1}),
                            Event(stamp(95), "balance", {"balance": 2}),
                            Event(stamp(10), "balance", {"balance": 3}),
                            Event(stamp(1), "balance", {"balance": 4})], "import")
    assert store.counts(conn, now) == {"total": 4, "unsent": 2, "local_only": 2}
    assert len(store.unsent(conn, now=now)) == 2
    store.mark(conn, [r["id"] for r in store.unsent(conn, now=now)])
    assert store.counts(conn, now) == {"total": 4, "unsent": 0, "local_only": 2}
