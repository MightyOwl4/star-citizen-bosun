"""Importing past sessions: the game keeps its old logs in
`<install>\\<channel>\\logbackups`. Each file goes through the SAME
allow-list parser as the live log; the event keys are the same too, so
importing twice — or importing a session that was also read live —
adds nothing.

Asked for separately (default No) and available as a Settings button.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Callable
from pathlib import Path

from bosun.logbook import store
from bosun.logbook.parse import Event, LogParser
from bosun.logbook.sources.gamelog import BACKUPS, feed_lines

_CHUNK = 4 << 20


def backup_logs(game_log: Path) -> list[Path]:
    folder = game_log.parent / BACKUPS
    try:
        files = [p for p in folder.glob("Game Build(*).log") if p.is_file()]
    except OSError:
        return []
    return sorted(files, key=lambda p: p.stat().st_mtime)


def parse_file(path: Path, codes: dict[int, str]) -> tuple[list[Event], dict[int, str]]:
    """All events of one session log, and the location codes it taught."""
    parser = LogParser(codes)
    events: list[Event] = []
    tail = b""
    with open(path, "rb") as f:
        while chunk := f.read(_CHUNK):
            lines = (tail + chunk).split(b"\n")
            tail = lines.pop()
            events.extend(feed_lines(parser, lines))
    events.extend(feed_lines(parser, [tail]))
    events.extend(parser.settle())
    return events, parser.learned


def run(
    conn: sqlite3.Connection,
    game_log: Path,
    keep: Callable[[Event], bool],
    progress: Callable[[int, int], None] = lambda done, total: None,
    cancelled: Callable[[], bool] = lambda: False,
) -> dict[str, int]:
    """Import every old log not imported before. Oldest first, so the
    location codes a session teaches are known to the later ones."""
    files = backup_logs(game_log)
    seen = set(store.kv_get(conn, "imported", []) or [])
    todo = [p for p in files if p.name not in seen]
    added = 0
    for i, path in enumerate(todo):
        if cancelled():
            break
        progress(i, len(todo))
        try:
            events, learned = parse_file(path, store.load_codes(conn))
        except OSError:
            continue
        store.save_codes(conn, learned)
        added += len(store.add_events(conn, [e for e in events if keep(e)], "import"))
        seen.add(path.name)
        store.kv_set(conn, "imported", sorted(seen))
    progress(len(todo), len(todo))
    return {"files": len(todo), "events": added}
