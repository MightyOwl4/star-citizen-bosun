"""The game's local telemetry stream (gRPC on 127.0.0.1:2942, there
only when the player set Game Telemetry to Yes in the game's options):
ONE figure is read from it — the aUEC balance. Every other field
(body, flight, weapons, seat) is skipped at the wire level, never
decoded.

Since Star Citizen 5.0 the game answers only a request that carries
its telemetry passphrase. The reader has the one the player pasted
into Settings (:mod:`bosun.logbook.passphrase`) and nothing else:
without one it opens no connection at all.

Only the stream is asked for. The service's other call, which makes
the game DO something, is never made — there is no code for it here.

No generated code and no .proto in the repo: the response is walked
as raw protobuf wire format down the one path
`TelemetryStreamResponse.actor(6) → ActorFrame.state(2) →
ActorState.uec_balance(4)`.

`grpcio` is imported lazily — a build without it still runs, the
telemetry state just reads "unavailable".
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable

log = logging.getLogger("bosun.logbook")

TARGET = "127.0.0.1:2942"
METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream"

# states the Settings dialog shows
UNAVAILABLE = "unavailable"  # this build has no gRPC support
NO_PASSPHRASE = "no passphrase"  # none pasted: nothing is opened
WAITING = "waiting"  # no stream: the game is not running, or the setting is off
REFUSED = "refused"  # the game did not take the passphrase
DELIVERING = "delivering"

# A refused passphrase is tried again, slowly: the player may have been
# in another channel's game (PTU has a passphrase of its own) and be
# back in the live one. Never in a loop — the game locks every app out
# for a moment after a burst of wrong ones.
REFUSED_RETRY_S = 60.0

_BALANCE_PATH = (6, 2, 4)


def _varint(buf: bytes, pos: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        b = buf[pos]
        pos += 1
        value |= (b & 0x7F) << shift
        if not b & 0x80:
            return value, pos
        shift += 7
        if shift > 63:
            raise ValueError("varint too long")


def _field(buf: bytes, number: int) -> bytes | int | None:
    """The LAST occurrence of field `number` in a message: bytes for a
    length-delimited field, int for a varint; None if absent. Other
    fields are stepped over by their length, unread."""
    pos, found = 0, None
    while pos < len(buf):
        tag, pos = _varint(buf, pos)
        num, wire = tag >> 3, tag & 7
        if wire == 0:
            value, pos = _varint(buf, pos)
            if num == number:
                found = value
        elif wire == 2:
            size, pos = _varint(buf, pos)
            if pos + size > len(buf):
                raise ValueError("truncated field")
            if num == number:
                found = buf[pos:pos + size]
            pos += size
        elif wire == 1:
            pos += 8
        elif wire == 5:
            pos += 4
        else:
            raise ValueError(f"unsupported wire type {wire}")
    return found


def balance_of(frame: bytes) -> int | None:
    """The aUEC balance in one stream message, if it carries one."""
    try:
        node: bytes | int | None = frame
        for number in _BALANCE_PATH:
            if not isinstance(node, bytes):
                return None
            node = _field(node, number)
        if not isinstance(node, int):
            return None
        return node if node < 1 << 63 else node - (1 << 64)
    except (ValueError, IndexError):
        return None


class TelemetryReader:
    """A daemon thread holding the stream open while it exists, backing
    off while it does not. `on_balance(n)` fires on every CHANGE."""

    def __init__(self, on_balance: Callable[[int], None], target: str = TARGET,
                 passphrase: str = "") -> None:
        self._on_balance = on_balance
        self._target = target
        self._passphrase = passphrase
        self._stop = threading.Event()
        self._wake = threading.Event()  # ends a pause early: stop, or a new passphrase
        self._call = None  # the open stream, so that it can be cancelled
        self._thread: threading.Thread | None = None
        self.state = WAITING if passphrase else NO_PASSPHRASE
        self.balance: int | None = None

    def start(self) -> None:
        try:
            import grpc  # noqa: F401
        except Exception as e:  # noqa: BLE001 — packaging gap: run without
            log.info("telemetry unavailable: %s: %s", type(e).__name__, e)
            self.state = UNAVAILABLE
            return
        self._thread = threading.Thread(target=self._run, name="bosun-telemetry", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._interrupt()

    def set_passphrase(self, passphrase: str) -> None:
        """The player pasted a new one, or took it away: in effect at
        once — an open stream is dropped, a pause is ended."""
        if passphrase == self._passphrase:
            return
        self._passphrase = passphrase
        # what the last one met says nothing about this one
        self.state = WAITING if passphrase else NO_PASSPHRASE
        self._interrupt()

    def _interrupt(self) -> None:
        self._wake.set()
        call = self._call
        if call is not None:
            try:
                call.cancel()
            except Exception:  # noqa: BLE001 — already over
                pass

    def _pause(self, seconds: float | None) -> None:
        self._wake.wait(seconds)
        self._wake.clear()

    def _run(self) -> None:
        import grpc

        wait = 2.0
        while not self._stop.is_set():
            sent = self._passphrase
            if not sent:
                self.state = NO_PASSPHRASE
                self._pause(None)
                continue
            refused = False
            # loopback only, and never through a proxy the environment names
            channel = grpc.insecure_channel(
                self._target, options=[("grpc.enable_http_proxy", 0)])
            try:
                stream = channel.unary_stream(
                    METHOD, request_serializer=lambda _: b"", response_deserializer=bytes)
                self._call = stream(None, metadata=(("authorization", f"Bearer {sent}"),))
                if self._stop.is_set() or self._passphrase != sent:
                    self._call.cancel()  # changed while the stream was being opened
                for frame in self._call:
                    if self._stop.is_set() or self._passphrase != sent:
                        break
                    self.state = DELIVERING
                    wait = 2.0
                    balance = balance_of(frame)
                    if balance is not None and balance >= 0 and balance != self.balance:
                        self.balance = balance
                        self._on_balance(balance)
            except grpc.RpcError as e:
                # the status only: its text is the game's, the request's never logged
                code = getattr(e, "code", None)
                refused = callable(code) and code() == grpc.StatusCode.UNAUTHENTICATED
            except Exception:  # noqa: BLE001
                log.exception("telemetry reader")
            finally:
                call, self._call = self._call, None
                if call is not None:
                    call.cancel()
                channel.close()
            if self._stop.is_set():
                break
            if self._passphrase != sent:
                wait = 2.0
                continue  # another one (or none) since: decided at the top
            if refused:
                if self.state != REFUSED:
                    log.info("telemetry: the game refused the passphrase")
                self.state = REFUSED
                self._pause(REFUSED_RETRY_S)
                continue
            self.state = WAITING
            self._pause(wait)
            wait = min(wait * 1.5, 30.0)
