import json
from pathlib import Path

import httpx
import pytest

from bosun.config import load_config, read_settings
from bosun.ledger.db import connect
from bosun.logbook import CONSENT_VERSION, KINDS, consent, store, telemetry_setting
from bosun.logbook.service import LogbookService
from bosun.sync.client import rest_client
from logbook import lines as L


class FakeReader:
    started = 0

    def __init__(self, on_balance) -> None:
        self.on_balance = on_balance
        self.state = "waiting"

    def start(self) -> None:
        FakeReader.started += 1

    def stop(self) -> None:
        pass


@pytest.fixture(autouse=True)
def _reset() -> None:
    FakeReader.started = 0


def test_the_gate() -> None:
    assert consent.must_ask(0) and not consent.may_read(0)
    assert not consent.must_ask(consent.DECLINED) and not consent.may_read(consent.DECLINED)
    assert consent.may_read(CONSENT_VERSION) and not consent.must_ask(CONSENT_VERSION)
    assert consent.enabled_kinds(0, True, True) == frozenset()
    assert consent.enabled_kinds(consent.DECLINED, True, True) == frozenset()
    assert consent.enabled_kinds(CONSENT_VERSION, True, True) == KINDS
    only = consent.enabled_kinds(CONSENT_VERSION, True, False)
    assert "location" in only and "balance" in only and "purchase" not in only
    assert consent.enabled_kinds(CONSENT_VERSION, False, False) == frozenset()


def test_an_older_agreement_is_asked_again(monkeypatch) -> None:
    monkeypatch.setattr(consent, "CONSENT_VERSION", 2)
    assert consent.must_ask(1) and not consent.may_read(1)
    assert not consent.must_ask(consent.DECLINED)


def test_the_answer_is_written_to_the_settings_file(tmp_path: Path) -> None:
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"hotkey": "<ctrl>+<alt>+x"}))
    assert load_config(cfg).logbook.consent == 0
    assert consent.record_answer(True, cfg) == CONSENT_VERSION
    assert load_config(cfg).logbook.consent == CONSENT_VERSION
    assert load_config(cfg).hotkey == "<ctrl>+<alt>+x"
    assert consent.record_answer(False, cfg) == consent.DECLINED
    assert read_settings(cfg)[("logbook", "consent")] == consent.DECLINED
    assert load_config(cfg).logbook.location_balance is True


def test_without_consent_nothing_is_opened(tmp_path: Path, monkeypatch) -> None:
    """No file, no socket, no database, no thread."""
    opened: list[str] = []
    monkeypatch.setattr("bosun.logbook.service.find_game_log",
                        lambda *a: opened.append("log") or None)

    def no_connect(*a):
        opened.append("db")
        raise AssertionError("the store was opened")

    for answer in (0, consent.DECLINED):
        svc = LogbookService(tmp_path / "l.sqlite", consent.enabled_kinds(answer, True, True),
                             connect=no_connect, reader_factory=FakeReader)
        assert svc.start() is False
        assert svc.start_import() is False
        assert not svc.running
    assert opened == [] and FakeReader.started == 0


def test_the_telemetry_socket_is_not_opened_when_location_and_balance_is_off(
        tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("bosun.logbook.service.find_game_log", lambda *a: None)
    svc = LogbookService(tmp_path / "l.sqlite",
                         consent.enabled_kinds(CONSENT_VERSION, False, True),
                         reader_factory=FakeReader)
    assert svc.start() is True
    svc.stop()
    assert FakeReader.started == 0


def make(tmp_path: Path, kinds=KINDS) -> tuple[LogbookService, Path]:
    log = tmp_path / "Game.log"
    svc = LogbookService(tmp_path / "l.sqlite", kinds, game_log_path=str(log),
                         reader_factory=FakeReader)
    return svc, log


def follow(svc: LogbookService, log: Path, conn) -> None:
    from bosun.logbook.sources.gamelog import LogFollower

    svc._follower = LogFollower(log, store.load_codes(conn))


def test_a_round_stores_log_events_and_balance_changes(tmp_path: Path) -> None:
    svc, log = make(tmp_path)
    log.write_bytes("\r\n".join([L.LOGIN, L.ARRIVE_UNKNOWN, L.REQUEST_INVENTORY, L.MOVE, ""])
                    .encode())
    conn = connect(tmp_path / "l.sqlite")
    follow(svc, log, conn)
    svc._balances.put(10062299)
    fresh = svc.step(conn)
    assert [e.kind for e in fresh] == ["location", "location", "item_moved", "balance"]
    assert fresh[-1].payload == {"balance": 10062299}
    assert store.load_codes(conn)[777000111] == "RR_ARC_L1"
    # the same figure again is no event; a change carries the difference
    svc._balances.put(10062299)
    svc._balances.put(10040959)
    (change,) = svc.step(conn)
    assert change.payload == {"balance": 10040959, "delta": -21340}


def test_a_switched_off_group_is_dropped_when_read(tmp_path: Path) -> None:
    svc, log = make(tmp_path, consent.enabled_kinds(CONSENT_VERSION, True, False))
    log.write_bytes("\r\n".join([L.LOGIN, L.ARRIVE, L.MOVE, L.BUY, L.BUY_OK, ""]).encode())
    conn = connect(tmp_path / "l.sqlite")
    follow(svc, log, conn)
    assert [e.kind for e in svc.step(conn)] == ["location"]
    assert store.counts(conn)["total"] == 1


def test_push_waits_when_signed_out_and_sends_when_signed_in(tmp_path: Path) -> None:
    sent: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(len(json.loads(request.content)["p_events"]))
        return httpx.Response(200, json=sent[-1])

    state = {"client": None}
    svc = LogbookService(tmp_path / "l.sqlite", KINDS, reader_factory=FakeReader,
                         client_factory=lambda: state["client"])
    conn = connect(tmp_path / "l.sqlite")
    svc._balances.put(5)
    svc.step(conn)
    svc._push(conn)
    assert svc.push_error == "not signed in" and store.counts(conn)["unsent"] == 1
    state["client"] = rest_client("https://x.test", "anon", "t",
                                  transport=httpx.MockTransport(handler))
    svc._push(conn)
    assert sent == [1] and svc.push_error == "" and store.counts(conn)["unsent"] == 0


def test_the_telemetry_setting_is_windows_only_here() -> None:
    # the container is not Windows: reading says off, writing refuses
    assert telemetry_setting.supported() is False
    assert telemetry_setting.is_enabled() is False
    with pytest.raises(OSError):
        telemetry_setting.set_enabled(True)


def test_the_telemetry_setting_sends_no_window_message() -> None:
    # F-38: the settings-changed broadcast reached every top-level
    # window, the game's included; nothing is sent about the setting now
    import inspect

    source = inspect.getsource(telemetry_setting)
    assert "SendMessage" not in source and "PostMessage" not in source
    assert "ctypes" not in source  # the registry is all it touches
    assert not hasattr(telemetry_setting, "_broadcast")


def test_the_setting_is_in_effect_only_when_new_programs_would_see_it(monkeypatch) -> None:
    # here the stored value reads as off (not Windows): in effect when
    # this process was handed no such variable either
    monkeypatch.delenv(telemetry_setting.NAME, raising=False)
    assert telemetry_setting.in_effect() is True
    monkeypatch.setenv(telemetry_setting.NAME, "true")  # removed, the shell not yet told
    assert telemetry_setting.in_effect() is False
    monkeypatch.setattr(telemetry_setting, "is_enabled", lambda: True)
    assert telemetry_setting.in_effect() is True
    monkeypatch.delenv(telemetry_setting.NAME)  # written, the shell not yet told
    assert telemetry_setting.in_effect() is False


# the top of a real log, in its real order: opened first, universe named after
PTU_STARTED = "<2026-12-18T13:11:20.435Z> Log started on Fri Dec 18 13:11:20 2026"
ENV_PTU = "<2026-12-18T13:11:20.436Z> [Trace] Environment:   PTU"


def test_a_test_universe_is_not_kept_not_even_its_balance(tmp_path: Path) -> None:
    svc, log = make(tmp_path)
    log.write_bytes("\r\n".join([PTU_STARTED, ENV_PTU, L.LOGIN, L.ARRIVE_UNKNOWN,
                                  L.REQUEST_INVENTORY, ""]).encode())
    conn = connect(tmp_path / "l.sqlite")
    follow(svc, log, conn)
    svc._balances.put(999_000_000)
    assert svc.step(conn) == []
    assert store.kv_get(conn, "balance") is None
    assert svc.status()["live"] is False and svc.status()["environment"] == "PTU"
    # and when that game is closed, no session end is left behind either
    assert svc._follower.finish() == []
    assert store.counts(conn)["total"] == 0


def test_the_game_started_from_another_folder_is_followed_instead(tmp_path: Path) -> None:
    # LIVE was followed; the game now runs from PTU: the live session is
    # closed, the test one is followed and nothing of it is kept
    svc, live = make(tmp_path)
    live.write_bytes("\r\n".join([
        "<2026-12-18T08:50:24.218Z> Log started on Fri Dec 18 08:50:24 2026",
        "<2026-12-18T08:50:24.219Z> [Trace] Environment:   PUB", ""]).encode())
    conn = connect(tmp_path / "l.sqlite")
    follow(svc, live, conn)
    svc._balances.put(100)
    assert [e.kind for e in svc.step(conn)] == ["session", "balance"]
    ptu = tmp_path / "PTU.log"
    ptu.write_bytes("\r\n".join([PTU_STARTED, ENV_PTU, L.LOGIN, L.ARRIVE_UNKNOWN, ""]).encode())
    svc._follow(conn, ptu)
    assert svc._follower.path == ptu
    kinds = [r[0] for r in conn.execute(
        "select kind || ':' || coalesce(json_extract(payload, '$.phase'), '') "
        "from logbook_events order by rowid")]
    assert kinds == ["session:started", "balance:", "session:ended"]
    svc._balances.put(999_000_000)
    assert svc.step(conn) == []
    assert store.kv_get(conn, "balance") == 100


# ---- F-39: off means off at once -------------------------------------------

def test_a_stopped_logbook_sends_nothing_and_does_not_start_again(tmp_path: Path) -> None:
    sent: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(1)
        return httpx.Response(200, json=1)

    svc = LogbookService(
        tmp_path / "l.sqlite", KINDS, reader_factory=FakeReader,
        client_factory=lambda: rest_client("https://x.test", "anon", "t",
                                           transport=httpx.MockTransport(handler)))
    conn = connect(tmp_path / "l.sqlite")
    svc._balances.put(5)
    svc.step(conn)
    assert svc.stopped is False
    svc.stop()  # what "Turn off" in Settings does
    assert svc.stopped is True
    svc._push(conn)
    assert sent == [] and store.counts(conn)["unsent"] == 1  # it stays on this machine
    assert svc.start() is False and svc.start_import() is False and not svc.running


def test_the_running_loop_ends_within_a_round_of_being_stopped(tmp_path: Path,
                                                               monkeypatch) -> None:
    import time

    monkeypatch.setattr("bosun.logbook.service.find_game_log", lambda *a: None)
    monkeypatch.setattr("bosun.logbook.service.POLL_S", 0.05)
    svc = LogbookService(tmp_path / "l.sqlite", KINDS, reader_factory=FakeReader)
    assert svc.start() is True and svc.running
    svc.stop()
    deadline = time.monotonic() + 5.0
    while svc.running and time.monotonic() < deadline:
        time.sleep(0.02)
    assert not svc.running
