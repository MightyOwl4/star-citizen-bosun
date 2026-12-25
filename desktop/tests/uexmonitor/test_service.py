"""The monitor against a fake server: what it asks for, when it stays
silent, and that a run of hits becomes one notice."""

from datetime import UTC, datetime, timedelta

import httpx

from bosun.uexmonitor.service import Monitor

NOW = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)


class Server:
    def __init__(self) -> None:
        self.watches = [{"id": 7, "name": "Iron q1000", "words": None, "quality_min": 1000,
                         "quality_max": None, "expires_at": (NOW + timedelta(days=3)).isoformat()}]
        self.hits: list[dict] = []
        self.calls: list[tuple[str, dict]] = []
        self.down = False

    def handle(self, request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        self.calls.append((request.url.path, params))
        if self.down:
            return httpx.Response(503)
        if request.url.path.endswith("/uex_watches"):
            return httpx.Response(200, json=self.watches)
        after = int(params["id"][3:]) if "id" in params else 0
        return httpx.Response(200, json=[h for h in self.hits if h["id"] > after])

    def client(self) -> httpx.Client:
        return httpx.Client(base_url="https://db.test/rest/v1",
                            transport=httpx.MockTransport(self.handle))

    def hit(self, n: int, **over) -> None:
        self.hits.append({"id": n, "watch_id": 7, "listing_id": 5000 + n, "title": f"WTS Iron #{n}",
                          "operation": "sell", "quality": 1000, "price": 4000 + n, "unit": "scu",
                          "currency": "aUEC", "location": "Lorville", **over})

    def paths(self) -> list[str]:
        return [p.rsplit("/", 1)[-1] for p, _ in self.calls]


class Clock:
    def __init__(self) -> None:
        self.t = 0.0

    def __call__(self) -> float:
        return self.t


def monitor(server: Server, clock: Clock, quiet_s: float = 300.0) -> Monitor:
    return Monitor(server.client, quiet_s=quiet_s, clock=clock, utcnow=lambda: NOW)


def test_the_first_read_looks_back_an_hour_and_later_ones_ask_for_what_is_newer() -> None:
    server, clock = Server(), Clock()
    m = monitor(server, clock)
    assert m.poll() is None
    path, params = server.calls[-1]
    assert path.endswith("/uex_watch_hits")
    assert params["seen_at"] == "is.null"
    assert params["found_at"] == f"gte.{(NOW - timedelta(hours=1)).isoformat()}"

    server.hit(1)
    clock.t = 60
    notice = m.poll()
    assert notice is not None and notice.title == "Bosun — UEX monitor: Iron q1000"
    assert notice.body == "WTS Iron #1 — q1000 · 4,001 aUEC/scu · Lorville"
    assert server.calls[-1][1]["id"] == "gt.0"
    assert m.last == (NOW, notice)

    clock.t = 120
    assert m.poll() is None  # the same hit is not said twice
    assert server.calls[-1][1]["id"] == "gt.1"


def test_hits_during_the_quiet_period_are_held_and_said_together() -> None:
    server, clock = Server(), Clock()
    m = monitor(server, clock, quiet_s=300)
    server.hit(1)
    assert m.poll() is not None
    for minute in (1, 2, 3, 4):
        server.hit(1 + minute)
        clock.t = 60 * minute
        assert m.poll() is None
    clock.t = 300
    notice = m.poll()
    assert notice is not None and notice.body == "4 new listings, from 4,002 aUEC/scu"
    clock.t = 360
    assert m.poll() is None


def test_without_a_running_watch_the_hits_are_not_asked_for() -> None:
    server, clock = Server(), Clock()
    server.watches[0]["expires_at"] = (NOW - timedelta(minutes=1)).isoformat()
    m = monitor(server, clock)
    for minute in range(5):
        clock.t = 60 * minute
        assert m.poll() is None
    # the watches once, the hits never — and the watches again after ten minutes
    assert server.paths() == ["uex_watches"]
    # renewed on the website
    server.watches[0]["expires_at"] = (NOW + timedelta(days=7)).isoformat()
    clock.t = 600
    m.poll()
    assert server.paths() == ["uex_watches", "uex_watches", "uex_watch_hits"]


def test_signed_out_or_a_server_that_is_down_is_silence_and_it_recovers() -> None:
    clock = Clock()
    assert Monitor(lambda: None, clock=clock).poll() is None

    server = Server()
    m = monitor(server, clock)
    server.down = True
    assert m.poll() is None and m.poll() is None
    server.down = False
    server.hit(1)
    assert m.poll() is not None
