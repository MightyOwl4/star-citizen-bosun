from pathlib import Path

from bosun.ledger.db import connect
from bosun.logbook import backfill, store
from bosun.logbook.sources.gamelog import LogFollower, find_game_log
from bosun.logbook.sources.telemetry import balance_of
from bosun.logbook.store import SEED_CODES
from logbook import lines as L


def write(path: Path, *lines: str, mode: str = "ab") -> None:
    with open(path, mode) as f:
        for line in lines:
            f.write(line.encode() + b"\r\n")


def test_the_follower_reads_from_the_start_then_only_what_is_appended(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN, L.ARRIVE)
    f = LogFollower(log, SEED_CODES)
    assert [e.kind for e in f.poll()] == ["location"]
    assert f.poll() == []
    write(log, *L.NEGATIVE, L.UNSTOW)
    assert [e.kind for e in f.poll()] == ["cargo_left"]


def test_a_half_written_line_waits_for_its_end(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN)
    f = LogFollower(log, SEED_CODES)
    f.poll()
    with open(log, "ab") as fh:
        fh.write(L.ARRIVE[:80].encode())
    assert f.poll() == []
    with open(log, "ab") as fh:
        fh.write(L.ARRIVE[80:].encode() + b"\r\n")
    assert [e.kind for e in f.poll()] == ["location"]


def test_a_new_game_session_starts_over(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN, L.ARRIVE, L.UNSTOW, *L.NEGATIVE)
    f = LogFollower(log, SEED_CODES)
    assert len(f.poll()) == 2
    write(log, L.LOGIN, L.JOIN_OWN, mode="wb")  # the game rewrote the file, shorter
    events = f.poll()
    assert [e.kind for e in events] == ["ship_boarded"]
    assert "owner" not in events[0].payload  # the new session's login was read


def test_a_quiet_log_settles_what_waited_for_an_error(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN, L.COMMODITY_SELL)  # sent at 03:06:19.056
    now = {"at": "2026-11-09T03:06:20.000Z"}
    f = LogFollower(log, SEED_CODES, clock=lambda: now["at"])
    assert f.poll() == []  # an error line could still follow
    now["at"] = "2026-11-09T03:06:25.000Z"
    assert [e.kind for e in f.poll()] == ["commodity_trade"]
    assert f.poll() == []


def test_a_log_gone_quiet_settles_even_with_a_clock_behind(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN, L.COMMODITY_SELL)
    f = LogFollower(log, SEED_CODES, clock=lambda: "2026-11-09T03:06:19.500Z")
    out = []
    for _ in range(8):
        out.extend(f.poll())
    assert [e.kind for e in out] == ["commodity_trade"]


def test_a_missing_log_is_no_error(tmp_path: Path) -> None:
    assert LogFollower(tmp_path / "Game.log").poll() == []
    assert find_game_log(str(tmp_path / "nowhere")) is None
    write(tmp_path / "Game.log", L.LOGIN)
    assert find_game_log(str(tmp_path)) == tmp_path / "Game.log"


def test_learned_codes_are_handed_over(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.LOGIN, L.ARRIVE_UNKNOWN, L.REQUEST_INVENTORY)
    f = LogFollower(log, SEED_CODES)
    f.poll()
    assert f.learned == {777000111: "RR_ARC_L1"}


# ---- telemetry wire reading -------------------------------------------

def varint(n: int) -> bytes:
    out = b""
    while True:
        b, n = n & 0x7F, n >> 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


def ld(number: int, body: bytes) -> bytes:
    return varint(number << 3 | 2) + varint(len(body)) + body


def vi(number: int, value: int) -> bytes:
    return varint(number << 3) + varint(value)


def test_the_balance_is_found_and_everything_around_it_skipped() -> None:
    vitals = ld(1, b"\x0d\x00\x00\x80\x3f" + vi(2, 7))  # a float and a varint, unread
    state = vi(1, 3) + vi(2, 1) + ld(3, b"pilot_seat") + vi(4, 10062299)
    frame = ld(3, b"vehicle bytes, never looked into") + ld(6, vitals + ld(2, state) + ld(3, b"x"))
    assert balance_of(frame) == 10062299


def test_frames_without_a_balance_and_broken_frames_read_as_none() -> None:
    assert balance_of(b"") is None
    assert balance_of(ld(3, b"only a vehicle")) is None
    assert balance_of(ld(6, ld(1, b""))) is None  # actor without state
    assert balance_of(ld(6, ld(2, vi(1, 1)))) is None  # state without a balance
    assert balance_of(b"\x32\xff\xff") is None  # a length running past the end
    assert balance_of(ld(6, ld(2, vi(4, 0)))) == 0


# ---- the import -------------------------------------------------------

def test_import_reads_old_sessions_once_and_the_same_events_as_live(tmp_path: Path) -> None:
    live = tmp_path / "LIVE"
    (live / "logbackups").mkdir(parents=True)
    game_log = live / "Game.log"
    write(game_log, L.LOGIN)
    old = live / "logbackups" / "Game Build(13165946) 03 Nov 26 (20 40 06).log"
    write(old, L.LOGIN, L.ARRIVE_UNKNOWN, L.REQUEST_INVENTORY, *L.NEGATIVE, L.BUY, L.BUY_OK,
          L.COMMODITY_SELL)
    write(live / "logbackups" / "notes.txt", "not a session log")
    conn = connect(":memory:")
    seen: list[tuple[int, int]] = []
    result = backfill.run(conn, game_log, lambda e: True, progress=lambda d, t: seen.append((d, t)))
    assert result == {"files": 1, "events": 4}
    assert seen[-1] == (1, 1)
    assert store.load_codes(conn)[777000111] == "RR_ARC_L1"
    assert backfill.run(conn, game_log, lambda e: True) == {"files": 0, "events": 0}
    # the same session read live adds nothing: the keys are the same
    f = LogFollower(old, SEED_CODES)
    assert store.add_events(conn, f.poll() + f.parser.settle(), "log") == []


def test_import_respects_the_switches_and_can_be_cancelled(tmp_path: Path) -> None:
    live = tmp_path / "LIVE"
    (live / "logbackups").mkdir(parents=True)
    write(live / "Game.log", L.LOGIN)
    write(live / "logbackups" / "Game Build(1) 01 Nov 26 (10 00 00).log",
          L.LOGIN, L.ARRIVE, L.BUY, L.BUY_OK)
    conn = connect(":memory:")
    assert backfill.run(conn, live / "Game.log", lambda e: True, cancelled=lambda: True) == {
        "files": 1, "events": 0}
    result = backfill.run(conn, live / "Game.log", lambda e: e.kind == "location")
    assert result == {"files": 1, "events": 1}
    assert [r[0] for r in conn.execute("SELECT kind FROM logbook_events")] == ["location"]


# a line of no listed kind: only its stamp is ever looked at
UNLISTED = "<2026-12-13T15:10:00.000Z> [Notice] <OnOwnerRemoved> something unlisted"


def test_a_replaced_log_ends_the_session_it_held_at_its_last_line(tmp_path: Path) -> None:
    log = tmp_path / "Game.log"
    write(log, L.STARTED, L.BUILT, L.LOGIN, L.ARRIVE, *L.NEGATIVE, UNLISTED)
    f = LogFollower(log, SEED_CODES)
    assert [e.kind for e in f.poll()] == ["session", "location"]
    last = UNLISTED[1:25]
    # a new launch: the log opens, then names its universe
    write(log, L.STARTED.replace("13:43:12.347", "19:00:00.000"), L.ENV_PUB, mode="wb")
    events = f.poll()
    assert [(e.kind, e.payload.get("phase"), e.at) for e in events] == [
        ("session", "ended", last),
        ("session", "started", "2026-12-13T19:00:00.000Z"),
    ]
    assert events[0].payload["clean"] is False


def test_an_imported_log_gives_its_session_and_the_same_end_as_live(tmp_path: Path) -> None:
    live = tmp_path / "LIVE"
    (live / "logbackups").mkdir(parents=True)
    crashed = live / "logbackups" / "Game Build(1) 13 Dec 26 (15 43 06).log"
    write(crashed, L.STARTED, L.BUILT, L.LOGIN, *L.NEGATIVE, UNLISTED)
    clean = live / "logbackups" / "Game Build(1) 13 Dec 26 (19 43 06).log"
    write(clean, L.STARTED, L.LOGIN, L.QUIT, L.LAST)
    events, _ = backfill.parse_file(crashed, {})
    assert [(e.kind, e.payload) for e in events] == [
        ("session", {"phase": "started"}),
        ("session", {"phase": "ended", "clean": False}),
    ]
    assert events[1].at == UNLISTED[1:25]
    events, _ = backfill.parse_file(clean, {})
    assert [e.payload for e in events] == [{"phase": "started"}, {"phase": "ended", "clean": True}]
    # the follower, losing the crashed log to a new one, sends the same end
    log = tmp_path / "Game.log"
    write(log, L.STARTED, L.BUILT, L.LOGIN, *L.NEGATIVE, UNLISTED)
    f = LogFollower(log, {})
    f.poll()
    write(log, L.LOGIN, mode="wb")
    live_end = [e for e in f.poll() if e.kind == "session"]
    assert [e.key for e in live_end] == [backfill.parse_file(crashed, {})[0][1].key]


def test_logs_imported_before_sessions_were_read_are_read_once_more(tmp_path: Path) -> None:
    live = tmp_path / "LIVE"
    (live / "logbackups").mkdir(parents=True)
    write(live / "Game.log", L.LOGIN)
    name = "Game Build(1) 13 Dec 26 (15 43 06).log"
    write(live / "logbackups" / name, L.STARTED, L.LOGIN, L.ARRIVE, L.QUIT)
    conn = connect(":memory:")
    store.kv_set(conn, "imported", [name])  # what an older release left behind
    assert backfill.run(conn, live / "Game.log", lambda e: True) == {"files": 1, "events": 3}
    assert backfill.run(conn, live / "Game.log", lambda e: True) == {"files": 0, "events": 0}
