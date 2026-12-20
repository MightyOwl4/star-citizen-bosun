"""The logbook at work: one worker thread that follows the game log,
takes balance changes from the telemetry reader, keeps the local
store and pushes to the account. Started only with consent
(:func:`bosun.logbook.consent.enabled_kinds` non-empty) — without it
this class opens no file and no socket.
"""

from __future__ import annotations

import logging
import queue
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import httpx

from bosun.logbook import backfill, passphrase, places, store
from bosun.logbook.parse import Event
from bosun.logbook.push import push_once
from bosun.logbook.sources import telemetry
from bosun.logbook.sources.gamelog import LogFollower, find_game_log

log = logging.getLogger("bosun.logbook")

POLL_S = 1.0
PUSH_EVERY_S = 30.0
FIND_EVERY_S = 15.0
PLACES_EVERY_S = 1800.0
# The import is pure-Python parsing: at the interpreter's default 5 ms
# the window waits on the import thread each time Qt calls back into
# Python, and a dialog takes half a second to open. Handing over ten
# times as often costs the import little and keeps the window quick.
IMPORT_SWITCH_S = 0.0005
_URGENT = frozenset({"location", "balance"})


class LogbookService:
    def __init__(
        self,
        ledger_path: Path | str,
        kinds: frozenset[str],
        *,
        game_log_path: str = "",
        client_factory: Callable[[], httpx.Client | None] = lambda: None,
        connect: Callable | None = None,
        reader_factory: Callable[[Callable[[int], None]], object] | None = None,
    ) -> None:
        from bosun.ledger.db import connect as ledger_connect

        self._ledger_path = ledger_path
        self._kinds = kinds
        self._game_log_path = game_log_path
        self._client_factory = client_factory
        self._connect = connect or ledger_connect
        # the passphrase is the one the player pasted into Settings; with
        # none the reader opens no connection
        self._reader_factory = reader_factory or (
            lambda cb: telemetry.TelemetryReader(cb, passphrase=passphrase.load()))
        self._stop = threading.Event()
        self._balances: queue.Queue[int] = queue.Queue()
        self._thread: threading.Thread | None = None
        self._import: threading.Thread | None = None
        self._import_cancel = threading.Event()
        self._reader = None
        self._follower: LogFollower | None = None
        self._push_now = threading.Event()
        self.import_progress: tuple[int, int] | None = None
        self.import_result: dict | None = None
        self.push_error = ""
        # 057: where the log says the player stands (a game place code,
        # None in flight), and what the codes mean
        self._here: str | None = None
        self.places = places.Places()
        self._sightings: queue.Queue[tuple[str, str]] = queue.Queue()

    # ---- lifecycle ----------------------------------------------------

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def start(self) -> bool:
        """False (and nothing opened) without consent."""
        if not self._kinds or self.running or self.stopped:
            return False
        if "balance" in self._kinds:
            self._reader = self._reader_factory(self._balances.put)
            self._reader.start()
        self._thread = threading.Thread(target=self._run, name="bosun-logbook", daemon=True)
        self._thread.start()
        return True

    def stop(self) -> None:
        """Off, at once: the telemetry reader and a running import are
        told to end, and the round under way reads on but sends nothing
        (turning the logbook off in Settings used to wait for a restart)."""
        self._stop.set()
        self._import_cancel.set()
        if self._reader is not None:
            self._reader.stop()

    @property
    def stopped(self) -> bool:
        """`stop()` was called: this service is done and is not restarted."""
        return self._stop.is_set()

    def set_passphrase(self, text: str) -> None:
        """Settings stored a new telemetry passphrase, or removed it: the
        running reader takes it at once."""
        setter = getattr(self._reader, "set_passphrase", None)
        if setter is not None:
            setter(text)

    # ---- the loop -----------------------------------------------------

    def _keep(self, e: Event) -> bool:
        return e.kind in self._kinds

    def _run(self) -> None:
        conn = self._connect(self._ledger_path)
        last_push = last_find = 0.0
        last_places = -PLACES_EVERY_S
        self.places = places.Places.from_dict(store.kv_get(conn, "places"))
        try:
            while not self._stop.is_set():
                try:
                    now = time.monotonic()
                    if now - last_find >= FIND_EVERY_S:
                        # looked for again while following: the game may be
                        # started from another channel's folder (LIVE, then
                        # PTU) and the log to follow is then another file
                        last_find = now
                        path = find_game_log(self._game_log_path)
                        if path is not None and (
                                self._follower is None or path != self._follower.path):
                            self._follow(conn, path)
                    fresh = self.step(conn)
                    if self._stop.is_set():
                        break  # switched off during the round: nothing is sent
                    if "location" in self._kinds and (
                            now - last_places >= PLACES_EVERY_S
                            or (not self._sightings.empty() and now - last_places >= 20.0)):
                        last_places = now
                        self._sync_places(conn)
                    urgent = any(e.kind in _URGENT for e in fresh) or self._push_now.is_set()
                    if urgent or now - last_push >= PUSH_EVERY_S:
                        self._push_now.clear()
                        last_push = now
                        self._push(conn)
                except Exception:  # noqa: BLE001 — a bad round must not end the logbook
                    log.exception("logbook round")
                self._stop.wait(POLL_S)
        finally:
            conn.close()

    def _follow(self, conn, path) -> None:
        """Start following `path`; the log followed until now is over."""
        if self._follower is not None:
            ended = [e for e in self._follower.finish() if self._keep(e)]
            if ended:
                store.add_events(conn, ended, "log")
            if self._follower.learned:
                store.save_codes(conn, self._follower.learned)
        log.info("logbook: following %s", path)
        self._follower = LogFollower(path, store.load_codes(conn))
        self._here = None

    @property
    def live(self) -> bool:
        """Whether the game being followed is the live universe. A test
        universe (PTU) is not kept: not its events, not its balance."""
        return self._follower is None or self._follower.parser.live

    def step(self, conn) -> list[Event]:
        """One round of reading; returns what was new. (Split out for tests.)"""
        events: list[Event] = []
        if self._follower is not None:
            events.extend(e for e in self._follower.poll() if self._keep(e))
            for e in events:
                if e.kind == "location":  # a re-read of the session counts too
                    self._here = e.payload.get("code") if e.payload.get("phase") == "arrived" \
                        else None
            if self._follower.learned:
                store.save_codes(conn, self._follower.learned)
                self._follower.learned = {}
        fresh = store.add_events(conn, events, "log") if events else []
        fresh += self._drain_balances(conn)
        return fresh

    def _drain_balances(self, conn) -> list[Event]:
        out: list[Event] = []
        while True:
            try:
                balance = self._balances.get_nowait()
            except queue.Empty:
                break
            # the stream does not say which universe it is of; the log does
            if not self.live:
                continue
            previous = store.kv_get(conn, "balance")
            if balance == previous or "balance" not in self._kinds:
                continue
            payload = {"balance": balance}
            if isinstance(previous, int):
                payload["delta"] = balance - previous
            out.extend(store.add_events(conn, [Event(store.now_iso(), "balance", payload)],
                                        "telemetry"))
            store.kv_set(conn, "balance", balance)
        return out

    def _push(self, conn) -> None:
        if self._stop.is_set() or not store.counts(conn)["unsent"]:
            return  # switched off: what is unsent stays on this machine
        try:
            client = self._client_factory()
        except Exception as e:  # noqa: BLE001
            self.push_error = f"{type(e).__name__}: {str(e)[:120]}"
            return
        if client is None:
            self.push_error = "not signed in"
            return
        try:
            with client:
                sent = push_once(conn, client)
            self.push_error = ""
            if sent:
                log.info("logbook: %d events sent", sent)
        except httpx.HTTPError as e:
            self.push_error = f"{type(e).__name__}: {str(e)[:120]}"

    # ---- 057: the location for a capture --------------------------------

    def here(self) -> str | None:
        """The Bosun location (uuid) the player stands in by the log,
        or None: in flight, logbook's location switch off, or a code
        neither list ties."""
        return self.places.resolve(self._here)

    def place_confirmed(self, location_uuid: str | None) -> None:
        """A capture was confirmed at `location_uuid` on evidence other
        than the logbook (read off the screen, or picked): one sighting
        for the code the log shows, unless the curated list ties it."""
        code = self._here
        if not location_uuid or not self.places.wants_sighting(code):
            return
        self.places.count(code, location_uuid)  # suggests at once, also offline
        self._sightings.put((code, location_uuid))

    def _sync_places(self, conn) -> None:
        """Send waiting sightings, then take both lists afresh. Quiet on
        failure: the cached lists keep working and the sightings wait."""
        waiting: list[tuple[str, str]] = []
        while True:
            try:
                waiting.append(self._sightings.get_nowait())
            except queue.Empty:
                break
        try:
            client = self._client_factory()
            if client is None:
                raise httpx.HTTPError("not signed in")
            with client:
                while waiting:
                    places.report(client, *waiting[0])
                    waiting.pop(0)
                self.places = places.fetch(client)
        except httpx.HTTPError as e:
            log.info("logbook places: %s", str(e)[:120])
        finally:
            for pair in waiting:
                self._sightings.put(pair)
            store.kv_set(conn, "places", self.places.to_dict())

    # ---- the import of past sessions ----------------------------------

    def start_import(self) -> bool:
        if not self._kinds or self.stopped or (
                self._import is not None and self._import.is_alive()):
            return False
        path = find_game_log(self._game_log_path)
        if path is None:
            self.import_result = {"error": "the game's log folder was not found"}
            return False
        self._import_cancel.clear()
        self.import_result = None
        self.import_progress = (0, 0)

        def work() -> None:
            conn = self._connect(self._ledger_path)
            switch = sys.getswitchinterval()
            sys.setswitchinterval(min(switch, IMPORT_SWITCH_S))
            try:
                self.import_result = backfill.run(
                    conn, path, self._keep,
                    progress=lambda done, total: setattr(self, "import_progress", (done, total)),
                    cancelled=self._import_cancel.is_set)
                log.info("logbook import: %s", self.import_result)
            except Exception as e:  # noqa: BLE001
                log.exception("logbook import")
                self.import_result = {"error": f"{type(e).__name__}: {str(e)[:120]}"}
            finally:
                sys.setswitchinterval(switch)
                conn.close()
                self._push_now.set()

        self._import = threading.Thread(target=work, name="bosun-logbook-import", daemon=True)
        self._import.start()
        return True

    def cancel_import(self) -> None:
        self._import_cancel.set()

    @property
    def importing(self) -> bool:
        return self._import is not None and self._import.is_alive()

    # ---- what Settings shows ------------------------------------------

    def status(self) -> dict:
        return {
            "running": self.running,
            "log_path": str(self._follower.path) if self._follower is not None else "",
            # the universe the followed log is of; anything but PUB is not kept
            "environment": self._follower.parser.environment
            if self._follower is not None else None,
            "live": self.live,
            "telemetry": getattr(self._reader, "state", telemetry.WAITING)
            if self._reader is not None else "off",
            "push_error": self.push_error,
            "importing": self.importing,
            "import_progress": self.import_progress,
            "import_result": self.import_result,
        }
