"""Following Game.log: read-only, by polling. The game rewrites the
file on every launch (the old one moves to `logbackups`), so a file
that shrank or changed identity is a new session — start over with a
fresh parser.

Reading starts at the beginning of the current file, so the location
is known without waiting for the next move; the event keys make a
second read harmless.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime
from pathlib import Path

from bosun.logbook.parse import Event, LogParser, wanted

LOG_NAME = "Game.log"
BACKUPS = "logbackups"

# where the launcher puts the game unless told otherwise
_DEFAULT_ROOTS = (
    r"Roberts Space Industries\StarCitizen",
    r"Program Files\Roberts Space Industries\StarCitizen",
)
_CHANNELS = ("LIVE", "HOTFIX", "PTU", "EPTU")


def find_game_log(override: str = "") -> Path | None:
    """The newest Game.log among the usual install places, or the one
    the player named in Settings (a file, or the channel folder)."""
    if override:
        p = Path(override)
        if p.is_dir():
            p = p / LOG_NAME
        return p if p.exists() else None
    found: list[Path] = []
    for drive in _drives():
        for root in _DEFAULT_ROOTS:
            for channel in _CHANNELS:
                p = Path(drive) / root / channel / LOG_NAME
                try:
                    if p.exists():
                        found.append(p)
                except OSError:
                    continue
    return max(found, key=lambda p: p.stat().st_mtime) if found else None


def _drives() -> list[str]:
    if os.name != "nt":
        return []
    import string

    return [f"{letter}:\\" for letter in string.ascii_uppercase if os.path.exists(f"{letter}:\\")]


class LogFollower:
    """`poll()` returns the events of whatever was appended since the
    last call. Never holds the file open between polls and never
    writes: the game owns the file."""

    def __init__(self, path: Path, codes: dict[int, str] | None = None,
                 clock=None) -> None:
        self.path = path
        self._clock = clock or (
            lambda: datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z")
        self._codes = dict(codes or {})
        self._offset = 0
        self._identity: tuple | None = None
        self._tail = b""
        self.parser = LogParser(self._codes)
        self.learned: dict[int, str] = {}
        self._idle_polls = 0

    def _restart(self) -> list[Event]:
        """A new log replaced the one being followed: that session is
        over. Without a quit line it ended at its last line."""
        ended = feed_lines(self.parser, [self._tail]) if self._tail else []
        ended.extend(self.parser.settle())
        ended.extend(self.parser.end_session())
        self._codes.update(self.parser.codes)
        self.parser = LogParser(self._codes)
        self._offset = 0
        self._tail = b""
        return ended

    def finish(self) -> list[Event]:
        """This log is no longer followed (the game runs from another
        folder now): what its session still owes."""
        return self._restart()

    def poll(self) -> list[Event]:
        try:
            st = self.path.stat()
        except OSError:
            return []
        # creation time and file id — never st_ctime: outside Windows (and
        # on Windows from Python 3.14 on) that is the time of the last
        # change, which moves with every line the game appends
        identity = (getattr(st, "st_birthtime_ns", 0), getattr(st, "st_ino", 0))
        events: list[Event] = []
        if st.st_size < self._offset or (self._identity is not None and identity != self._identity):
            events = self._restart()
        self._identity = identity
        if st.st_size > self._offset:
            try:
                with open(self.path, "rb") as f:
                    f.seek(self._offset)
                    chunk = f.read(st.st_size - self._offset)
            except OSError:
                return []
            self._offset += len(chunk)
            data = self._tail + chunk
            lines = data.split(b"\n")
            self._tail = lines.pop()  # a half-written last line waits for its end
            events.extend(feed_lines(self.parser, lines))
            self._idle_polls = 0
        else:
            self._idle_polls += 1
            # quiet for a few polls: what waited for an error line is done
            if self._idle_polls == 6:
                events.extend(self.parser.settle())
        # the log's stamps are UTC wall time: what waited long enough by
        # the clock is done, whether or not another listed line came
        events.extend(self.parser.release_due(self._clock()))
        if self.parser.learned:
            self.learned.update(self.parser.learned)
            self.parser.learned = {}
        return events


def feed_lines(parser: LogParser, lines: list[bytes]) -> list[Event]:
    """Raw lines through the allow-list. A line is decoded only when
    it carries a listed tag, or when the parser waits for the one
    continuation line it reads (a transfer's amount)."""
    out: list[Event] = []
    for raw in lines:
        if parser._transfer is None and not wanted(raw):
            continue
        out.extend(parser.feed(raw.decode("utf-8", "replace").rstrip("\r")))
    # when the log last wrote anything (060): the stamp of the last
    # stamped line, and nothing else of that line
    for raw in reversed(lines):
        if raw[:3] == b"<20" and raw[25:26] == b">":
            parser.last_at = raw[1:25].decode("ascii", "replace")
            break
    return out
