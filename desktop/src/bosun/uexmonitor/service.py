"""The monitor's clockwork, free of Qt and of threads: `poll()` is
called once a minute from a worker thread and answers with the one
notice to show, or None.

- The watches are read every ten minutes; while none is running, the
  hits are not asked for at all.
- New hits are held for the quiet period after a notice, then said
  together: Windows mutes an app that notifies too often, and a
  player in a fight does not want a toast a minute.
- A failed read is logged once per run of failures and tried again at
  the next minute. Signed out = nothing to do.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import httpx

from bosun.uexmonitor import client as monitor_client
from bosun.uexmonitor.fold import Notice, fold, watch_name

log = logging.getLogger("bosun.uexmonitor")

WATCHES_EVERY_S = 600.0
FIRST_LOOK_BACK = timedelta(hours=1)


def _running(w: dict, now: datetime) -> bool:
    try:
        return datetime.fromisoformat(str(w["expires_at"]).replace("Z", "+00:00")) > now
    except (KeyError, ValueError):
        return False


class Monitor:
    def __init__(
        self,
        make_client: Callable[[], httpx.Client | None],
        *,
        quiet_s: float = 300.0,
        clock: Callable[[], float] = time.monotonic,
        utcnow: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._make_client = make_client
        self._quiet_s = max(0.0, quiet_s)
        self._clock = clock
        self._utcnow = utcnow
        self._names: dict[int, str] = {}
        self._any_running = False
        self._watches_at: float | None = None
        self._last_id: int | None = None
        self._pending: list[dict] = []
        self._notified_at: float | None = None
        self._failing = False
        self.last: tuple[datetime, Notice] | None = None  # for the event overlay

    def poll(self) -> Notice | None:
        try:
            client = self._make_client()
            if client is None:  # signed out
                return None
            with client:
                self._read(client)
        except (httpx.HTTPError, ValueError) as e:
            if not self._failing:
                log.info("uex monitor: could not read (%s: %s) — trying again each minute",
                         type(e).__name__, str(e)[:120])
            self._failing = True
            return None
        if self._failing:
            log.info("uex monitor: reading again")
            self._failing = False
        return self._flush()

    def _read(self, client: httpx.Client) -> None:
        now = self._clock()
        if self._watches_at is None or now - self._watches_at >= WATCHES_EVERY_S:
            watches = monitor_client.fetch_watches(client)
            self._names = {int(w["id"]): watch_name(w) for w in watches}
            self._any_running = any(_running(w, self._utcnow()) for w in watches)
            self._watches_at = now
        if not self._any_running:
            return
        since = None
        if self._last_id is None:
            since = (self._utcnow() - FIRST_LOOK_BACK).isoformat()
        hits = monitor_client.fetch_unseen(client, after_id=self._last_id, since=since)
        if hits:
            self._last_id = max(int(h["id"]) for h in hits)
            self._pending.extend(hits)
            # the log's half of "did it tell me?": what was read, then what was shown
            log.info("uex monitor: %d new hit(s) read", len(hits))
        elif self._last_id is None:
            self._last_id = 0  # nothing waiting: from here on, everything is new

    def _flush(self) -> Notice | None:
        if not self._pending:
            return None
        now = self._clock()
        if self._notified_at is not None and now - self._notified_at < self._quiet_s:
            return None  # held: said together when the quiet period is over
        notice = fold(self._pending, self._names)
        self._pending = []
        self._notified_at = now
        if notice is not None:
            self.last = (self._utcnow(), notice)
        return notice
