"""Reading ahead (075): which shot the vision helper is asked about
next while the player is still collecting.

A pure scheduler: no Qt, no threads, the time is passed in. The app
tells it when a shot's result reached the collecting window, asks it
what to read, and hands it the answers; every rule of the spec is a
plain unit test.

The rules:

- one candidate per stop: its latest shot that read a tooltip — but a
  shot that read whole is never replaced by one that did not (the
  window keeps the whole line too);
- a stop is **settled** `settle_s` after its candidate's result was
  shown; a newer shot of the stop replaces the candidate, drops its
  answer and starts the clock again;
- settled torn reads go first, then whole reads, then the rest the
  final read would ask about (empty boxes, other items), each group in
  the order taken;
- one read at a time;
- after a failure nothing more is offered: OCR stands for the rest,
  and the answers already in stay.

What it gets wrong is cheap: the final vote may pick another shot of
a tile than the one read here, and that one is then asked at Done.
"""

from __future__ import annotations

from dataclasses import dataclass, field

WHOLE, TORN, REST, SKIP = "whole", "torn", "rest", "skip"
WAITING, READING, READ = "waiting", "reading", "read"
SETTLE_S = 2.0
_ORDER = {TORN: 0, WHOLE: 1, REST: 2}


@dataclass
class _Candidate:
    frame: int
    kind: str
    shown_at: float


@dataclass
class Ahead:
    settle_s: float = SETTLE_S
    #: the helper's answers by frame index: what the final read reuses
    reads: dict[int, object] = field(default_factory=dict)
    #: how long each of them took, ms
    read_ms: dict[int, int] = field(default_factory=dict)
    #: why the asking stopped ("" while it has not)
    error: str = ""
    #: the frame being read now, or None
    reading: int | None = None
    _stops: dict[int, _Candidate] = field(default_factory=dict)

    @property
    def alive(self) -> bool:
        return not self.error

    def shown(self, stop: int, frame: int, kind: str, now: float) -> bool:
        """A shot's result reached the window. True when that shot is
        now the stop's candidate (an earlier answer for the stop is
        dropped); False when the stop keeps what it had."""
        if kind == SKIP:
            return False
        old = self._stops.get(stop)
        if old is not None and old.kind == WHOLE and kind != WHOLE:
            return False
        if old is not None:
            self.reads.pop(old.frame, None)
            self.read_ms.pop(old.frame, None)
        self._stops[stop] = _Candidate(frame, kind, now)
        return True

    def _unread(self) -> list[_Candidate]:
        return [c for c in self._stops.values()
                if c.frame not in self.reads and c.frame != self.reading]

    def next(self, now: float) -> int | None:
        """The frame to ask the helper about now, or None."""
        if not self.alive or self.reading is not None:
            return None
        settled = [c for c in self._unread() if now - c.shown_at >= self.settle_s]
        if not settled:
            return None
        return min(settled, key=lambda c: (_ORDER[c.kind], c.frame)).frame

    def due(self, now: float) -> float | None:
        """Seconds until the next stop settles (0 when one already has),
        or None when there is nothing to wait for."""
        if not self.alive or self.reading is not None:
            return None
        unread = self._unread()
        if not unread:
            return None
        return max(0.0, min(c.shown_at for c in unread) + self.settle_s - now)

    def started(self, frame: int) -> None:
        self.reading = frame

    def stop_of(self, frame: int) -> int | None:
        return next((s for s, c in self._stops.items() if c.frame == frame), None)

    def answered(self, frame: int, read: object, ms: int = 0) -> int | None:
        """The helper's answer for a frame. Returns the stop it belongs
        to, or None when the stop was shot again meanwhile and the
        answer is dropped."""
        if self.reading == frame:
            self.reading = None
        stop = self.stop_of(frame)
        if stop is None:
            return None
        self.reads[frame] = read
        self.read_ms[frame] = ms
        return stop

    def failed(self, error: str) -> None:
        """The helper did not answer: the asking stops for the session."""
        self.reading = None
        self.error = error or "failed"

    def state(self, stop: int) -> str | None:
        """What the window marks a stop's line with; None for a stop the
        helper is not asked about, and for every stop once it failed."""
        c = self._stops.get(stop)
        if c is None or c.kind == REST:
            return None
        if c.frame in self.reads:
            return READ
        if not self.alive:
            return None
        return READING if c.frame == self.reading else WAITING

    def pending(self) -> list[int]:
        """The stops whose torn read still waits for the helper."""
        return [s for s, c in self._stops.items()
                if c.kind == TORN and c.frame not in self.reads]

    def progress(self) -> tuple[int, int]:
        """(read, wanted) over the shots taken so far."""
        done = sum(1 for c in self._stops.values() if c.frame in self.reads)
        return done, len(self._stops)
