"""The game's telemetry passphrase (5.0): where it comes from, where it
is kept, and what the reader does with it — against a real gRPC server
on a loopback port that behaves as the game's does."""

import json
import re
import time
from concurrent import futures
from pathlib import Path

import pytest

from bosun.logbook import passphrase
from bosun.logbook.service import LogbookService
from bosun.logbook.sources import telemetry

grpc = pytest.importorskip("grpc")

GOOD = "nugget-camel-flux"
SRC = Path(telemetry.__file__).resolve().parents[2]  # …/src/bosun


# ---- the stored passphrase ---------------------------------------------

def test_what_can_be_a_passphrase() -> None:
    assert passphrase.problem(GOOD) is None
    assert passphrase.problem("x" * passphrase.MAX_LEN) is None
    assert "empty" in passphrase.problem("")
    assert "128" in passphrase.problem("x" * (passphrase.MAX_LEN + 1))
    for bad in ("two words", "tab\there", "line\nbreak", "naïve-word-here"):
        assert "copy it again" in passphrase.problem(bad)


def test_it_is_stored_in_an_envelope_and_read_back(tmp_path: Path) -> None:
    path = tmp_path / "deep" / "telemetry.json"
    assert passphrase.load(path) == ""
    passphrase.save(GOOD, path)
    on_disk = json.loads(path.read_text())
    assert set(on_disk) == {"v", "codec", "data"} and GOOD not in path.read_text()
    assert passphrase.load(path) == GOOD
    passphrase.forget(path)
    assert not path.exists() and passphrase.load(path) == ""
    passphrase.forget(path)  # nothing there: no error


def test_a_wrong_text_is_not_stored_and_a_broken_file_reads_as_none(tmp_path: Path) -> None:
    path = tmp_path / "telemetry.json"
    with pytest.raises(ValueError):
        passphrase.save("two words", path)
    assert not path.exists()
    for junk in ("", "not json", '"a plain string"', '{"v": 1, "codec": "dpapi", "data": "x"}'):
        path.write_text(junk)
        assert passphrase.load(path) == ""


def test_the_passphrase_is_never_taken_from_the_games_files() -> None:
    # it sits in plain text in the game's profile, and CIG's own plugin
    # reads it there; Bosun's only way to it is the player's paste —
    # no code names the profile's entry
    for file in SRC.rglob("*.py"):
        assert "GameTelemetryPassphrase" not in file.read_text(encoding="utf-8"), file


def test_only_the_stream_is_ever_asked_of_the_game() -> None:
    # the telemetry service has a second call that makes the game act;
    # nothing in the app names any call but the stream, and the one
    # gRPC call made is a server stream
    calls: set[str] = set()
    for file in SRC.rglob("*.py"):
        text = file.read_text(encoding="utf-8")
        calls.update(re.findall(r"GameTelemetryService/(\w+)", text))
        for other in ("unary_unary", "stream_unary", "stream_stream"):
            assert other not in text, file
    assert calls == {"TelemetryStream"}


# ---- the reader against a game that asks for the passphrase -------------

def _varint(n: int) -> bytes:
    out = b""
    while True:
        b, n = n & 0x7F, n >> 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


def _frame(balance: int) -> bytes:
    def ld(number: int, body: bytes) -> bytes:
        return _varint(number << 3 | 2) + _varint(len(body)) + body

    return ld(6, ld(2, _varint(4 << 3) + _varint(balance)))


class Game:
    """The game's side: refuses a request without the passphrase the way
    5.0 does, and sends frames to one that has it."""

    def __init__(self) -> None:
        self.passphrase = GOOD
        self.balance = 1500
        self.requests: list[str | None] = []
        self.open = 0
        self._server = grpc.server(futures.ThreadPoolExecutor(max_workers=4))
        handler = grpc.unary_stream_rpc_method_handler(self._stream)
        self._server.add_generic_rpc_handlers((grpc.method_handlers_generic_handler(
            "sc.game.telemetry.v1.GameTelemetryService", {"TelemetryStream": handler}),))
        self.port = self._server.add_insecure_port("127.0.0.1:0")
        self._server.start()

    def _stream(self, _request, context):
        sent = dict(context.invocation_metadata()).get("authorization")
        self.requests.append(sent)
        if sent != f"Bearer {self.passphrase}":
            context.abort(grpc.StatusCode.UNAUTHENTICATED,
                          "Missing or wrong telemetry passphrase.")
        self.open += 1
        try:
            while context.is_active():
                if sent != f"Bearer {self.passphrase}":  # regenerated in the game
                    context.abort(grpc.StatusCode.UNAUTHENTICATED, "Passphrase changed.")
                yield _frame(self.balance)
                time.sleep(0.02)
        finally:
            self.open -= 1

    def stop(self) -> None:
        self._server.stop(0)


@pytest.fixture
def game():
    g = Game()
    yield g
    g.stop()


@pytest.fixture
def reader(game):
    made: list[telemetry.TelemetryReader] = []

    def make(phrase: str, got: list[int]) -> telemetry.TelemetryReader:
        r = telemetry.TelemetryReader(got.append, target=f"127.0.0.1:{game.port}",
                                      passphrase=phrase)
        made.append(r)
        r.start()
        return r

    yield make
    for r in made:
        r.stop()


def until(condition, seconds: float = 5.0) -> bool:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if condition():
            return True
        time.sleep(0.02)
    return False


def test_with_the_passphrase_the_balance_arrives(game, reader) -> None:
    got: list[int] = []
    r = reader(GOOD, got)
    assert until(lambda: got == [1500])
    assert r.state == telemetry.DELIVERING
    assert game.requests == [f"Bearer {GOOD}"]
    game.balance = 24500
    assert until(lambda: got == [1500, 24500])


def test_without_a_passphrase_nothing_is_opened(game, reader) -> None:
    got: list[int] = []
    r = reader("", got)
    time.sleep(0.5)
    assert game.requests == [] and got == []
    assert r.state == telemetry.NO_PASSPHRASE


def test_a_refused_passphrase_is_not_tried_in_a_loop(game, reader, monkeypatch) -> None:
    got: list[int] = []
    r = reader("some-old-words", got)
    assert until(lambda: r.state == telemetry.REFUSED)
    time.sleep(0.6)  # the ordinary back-off would have come round again
    assert game.requests == ["Bearer some-old-words"] and got == []
    # the right one, pasted: tried at once, not after the slow retry
    r.set_passphrase(GOOD)
    assert until(lambda: got == [1500])
    assert r.state == telemetry.DELIVERING
    assert game.requests == ["Bearer some-old-words", f"Bearer {GOOD}"]


def test_a_refused_one_is_tried_again_slowly(game, reader, monkeypatch) -> None:
    # back from another channel's game: the stored passphrase is right again
    monkeypatch.setattr(telemetry, "REFUSED_RETRY_S", 0.3)
    game.passphrase = "the-ptu-one"
    got: list[int] = []
    r = reader(GOOD, got)
    assert until(lambda: r.state == telemetry.REFUSED)
    game.passphrase = GOOD
    assert until(lambda: got == [1500])


def test_regenerated_in_the_game_reads_as_refused(game, reader) -> None:
    got: list[int] = []
    r = reader(GOOD, got)
    assert until(lambda: got == [1500])
    game.passphrase = "three-new-words"  # the game closes every open stream with it
    assert until(lambda: r.state == telemetry.REFUSED)
    time.sleep(0.6)
    assert game.requests == [f"Bearer {GOOD}"]  # not asked again with the old one


def test_taking_the_passphrase_away_drops_the_stream_at_once(game, reader) -> None:
    got: list[int] = []
    r = reader(GOOD, got)
    assert until(lambda: game.open == 1)
    r.set_passphrase("")
    assert r.state == telemetry.NO_PASSPHRASE
    assert until(lambda: game.open == 0)
    asked = len(game.requests)
    time.sleep(0.4)
    assert len(game.requests) == asked


def test_stopping_drops_the_stream(game, reader) -> None:
    r = reader(GOOD, [])
    assert until(lambda: game.open == 1)
    r.stop()
    assert until(lambda: game.open == 0)
    assert until(lambda: not r._thread.is_alive())


def test_the_passphrase_never_reaches_the_log(game, reader, caplog) -> None:
    caplog.set_level("DEBUG")
    r = reader("some-old-words", [])
    assert until(lambda: r.state == telemetry.REFUSED)
    r.set_passphrase(GOOD)
    assert until(lambda: r.state == telemetry.DELIVERING)
    assert "refused the passphrase" in caplog.text
    assert "some-old-words" not in caplog.text and GOOD not in caplog.text


# ---- the service hands it on ---------------------------------------------

def test_the_service_passes_a_new_passphrase_to_the_running_reader(tmp_path: Path) -> None:
    class Reader:
        state = "waiting"

        def __init__(self, on_balance) -> None:
            self.got: list[str] = []

        def start(self) -> None: ...

        def stop(self) -> None: ...

        def set_passphrase(self, text: str) -> None:
            self.got.append(text)

    svc = LogbookService(tmp_path / "l.sqlite", frozenset({"balance"}), reader_factory=Reader)
    svc.set_passphrase(GOOD)  # not started: nobody to tell, no error
    svc.start()
    try:
        svc.set_passphrase(GOOD)
        svc.set_passphrase("")
        assert svc._reader.got == [GOOD, ""]
        assert GOOD not in json.dumps(svc.status())
    finally:
        svc.stop()
