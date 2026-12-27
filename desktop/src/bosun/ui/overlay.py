"""The event overlay: a debug readout over the game, in the manner of
the game's own `r_displayinfo` — what Bosun captured, and whether it
was sent.

A separate window of Bosun's own process, drawn by the desktop
compositor: always on top, see-through, and transparent to input (a
click goes to whatever is underneath). Nothing is drawn into the game
and nothing of the game is read for it — it shows Bosun's local store.
It is visible over a windowed or borderless game; exclusive fullscreen
covers every other window, this one included.

The text side (`lines`) is plain Python and tested without Qt.
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime, tzinfo

# the foreground test is shared with the capture gate (F-37): one test
from bosun.capture.game_window import GAME_TITLE, game_rect  # noqa: F401 — used and re-exported

ROWS = 21
TICK_MS = 250  # is the game in front? where is its window?
DATA_EVERY = 4  # ticks between reads of the store
# Where it sits, on the GAME's window: a column in the bottom-right
# corner, its bottom edge a margin above the window's, growing upward
# as entries come in. The control hints stop short of this column and
# the game's display info ends at ~28 % of the height, well above a
# full column. Each entry takes two lines, so the column stays narrow.
MARGIN_PX = 12
COLS = 76  # characters per line
INDENT = "         "  # under the time stamp


@dataclass(frozen=True)
class Line:
    at: str  # HH:MM:SS on the player's own clock (stored in UTC, the game log's)
    what: str
    mark: str  # sent | waiting | refused | local
    text: str


def _box_split(boxes) -> str:
    return " ".join(f"{b.get('count')}x{b.get('scu')}" for b in boxes or [])


def describe(kind: str, p: dict) -> str:
    """One event in a few words. Never another player's handle: the
    overlay sits on a screen that may be recorded or streamed."""
    if kind == "location":
        return f"{p.get('phase')} {p.get('code')}" + (" (named)" if p.get("resolved") else "")
    if kind == "balance":
        delta = p.get("delta")
        return f"{p.get('balance'):,}" + (f" ({delta:+,})" if isinstance(delta, int) else "")
    if kind in ("ship_boarded", "ship_left"):
        return f"{p.get('ship')}" + (" (another player's)" if p.get("owner") else "")
    if kind in ("purchase", "sale"):
        total = p.get("total", p.get("price"))
        return (f"{p.get('quantity')} x {p.get('item')} for {total}"
                + (f" -> {p['to']}" if p.get("to") else ""))
    if kind == "cargo_left":
        return (f"{p.get('tiles')} tile(s) at {p.get('code')}"
                + (f", {p['stacks_loaded']} stack(s) boxed" if p.get("stacks_loaded") else ""))
    if kind == "item_moved":
        return (f"{p.get('type')} {p.get('amount')} x {p.get('item')} "
                f"{(p.get('from') or {}).get('kind')} -> {(p.get('to') or {}).get('kind')}")
    if kind == "commodity_trade":
        # the quantity, not the box list: the terminal's box list follows a
        # stale selection and counts a partly filled box as a full one
        sold = (f"{p['boxes_total']:g} SCU" if isinstance(p.get("boxes_total"), (int, float))
                else _box_split(p.get("boxes")))
        return (f"{p.get('direction')} {sold} for {p.get('total'):,}"
                if p.get("direction") == "sold"
                else f"{p.get('direction')} {p.get('scu')} SCU at {p.get('unit_price_cscu')}/cSCU")
    if kind == "transfer":
        return f"{p.get('direction')} {p.get('amount'):,} aUEC"
    if kind == "ore_sale":
        return f"sold ore at {p.get('shop')}"
    if kind == "session":
        phase = p.get("phase")
        return {"joined": "entered the universe", "left": "left the universe"}.get(
            phase, f"game {phase}")
    if kind == "commodity_listing":
        return f"{p.get('shop')}: {_box_split(p.get('boxes'))}"
    return ""


# a scan's outcome → (state, what the line says first)
_SCAN = {"pushed": ("sent", "sent to Bosun"), "error": ("refused", "failed"),
         "parsed": ("local", "read"), "dismissed": ("local", "dismissed")}


def in_universe(conn: sqlite3.Connection) -> bool:
    """Is the player in the universe right now, by the logbook's own
    account: the newest live session event is an entry. At the splash,
    the boot window and the menu it is not (062)."""
    row = conn.execute(
        "SELECT payload FROM logbook_events WHERE kind = 'session' AND source != 'import' "
        "ORDER BY at DESC, id DESC LIMIT 1").fetchone()
    if row is None:
        return False
    try:
        return json.loads(row[0]).get("phase") == "joined"
    except ValueError:
        return False


def _mark(sent_at: str | None) -> str:
    if sent_at is None:
        return "waiting"
    return "refused" if sent_at == "rejected" else "sent"


def clock(at_utc: str, tz: tzinfo | None = None) -> str:
    """A stored UTC stamp as HH:MM:SS on the player's clock (`tz` None
    = this machine's): the overlay sits over the game, read beside the
    desk clock, not beside the log. A stamp that does not parse is
    shown as it stands."""
    try:
        utc = datetime.fromisoformat(at_utc[:19]).replace(tzinfo=UTC)
    except ValueError:
        return at_utc[11:19]
    return utc.astimezone(tz).strftime("%H:%M:%S")


def lines(conn: sqlite3.Connection, rows: int = ROWS, *,
          extra: list[tuple[str, Line]] | tuple[()] = (),
          tz: tzinfo | None = None) -> list[Line]:
    """The newest `rows` things Bosun captured, oldest first: logbook
    events (live ones — an import of past sessions would drown the
    screen) and screen captures. `extra` = lines from elsewhere (the UEX
    monitor's last notice), each with its UTC stamp, sorted in by time
    with the rest. Times are shown on the player's clock."""
    out: list[tuple[str, Line]] = []
    for at, kind, payload, sent_at in conn.execute(
            "SELECT at, kind, payload, sent_at FROM logbook_events WHERE source != 'import' "
            "ORDER BY at DESC, id DESC LIMIT ?", (rows,)):
        try:
            p = json.loads(payload)
        except ValueError:
            p = {}
        out.append((at[:19], Line(clock(at, tz), kind, _mark(sent_at), describe(kind, p))))
    for at, source, station, outcome, detail in conn.execute(
            "SELECT at, source, station, outcome, detail FROM scan_events "
            "WHERE outcome != 'payload' ORDER BY id DESC LIMIT ?", (rows,)):
        what = "box scan" if source == "sweep" else "refinery scan"
        # a scan Bosun sent to the account is traffic like any event: it
        # says so, in the same colours. "local" on a sent scan read as
        # "nothing left this machine" (owner, 2026-12-15).
        mark, word = _SCAN.get(outcome, ("local", outcome))
        text = " · ".join(x for x in (word, station, detail[:70]) if x)
        out.append((at[:19], Line(clock(at, tz), what, mark, text)))
    out.extend((at[:19], Line(clock(at, tz), ln.what, ln.mark, ln.text)) for at, ln in extra)
    out.sort(key=lambda t: t[0])
    return [line for _at, line in out[-rows:]]


def header(status: dict, here: str | None, place: str | None, unsent: int) -> str:
    where = "in flight / unknown" if not here else (f"{here} = {place}" if place else
                                                    f"{here} (no location tied)")
    bits = [f"BOSUN  {where}", f"telemetry {status.get('telemetry', 'off')}",
            f"{unsent} waiting" if unsent else "all sent"]
    if status.get("push_error"):
        bits.append(f"push: {status['push_error']}")
    return "  |  ".join(bits)


_COLOUR = {"sent": "#7dff8a", "waiting": "#ffd633", "refused": "#ff5c50", "local": "#7cc4ff",
           "head": "#ffffff", "text": "#f2f2f2"}
FONT = "Consolas, 'Cascadia Mono', 'Courier New', monospace"


def _fold(text: str, width: int, max_lines: int) -> list[str]:
    import textwrap

    out = textwrap.wrap(text, width) or []
    if len(out) > max_lines:
        out = out[:max_lines]
        out[-1] = out[-1][:width - 1] + "…"
    return out


def text_lines(head: str, body: list[Line]) -> list[tuple[str, str]]:
    """(state, line) pairs, none wider than COLS: the header folded at
    its separators, then per entry the time, kind and state on one line
    and what happened on the next, under the kind."""
    out: list[tuple[str, str]] = []
    row = ""
    for bit in head.split("  |  "):
        if row and len(row) + 5 + len(bit) > COLS:
            out.append(("head", row))
            row = INDENT + bit
        else:
            row = f"{row}  |  {bit}" if row else bit
    out.append(("head", row))
    for ln in body:
        out.append((ln.mark, f"{ln.at} {ln.what:<17} {ln.mark}"))
        # the state colours the entry's first line; what happened is white
        out += [("text", INDENT + part) for part in _fold(ln.text, COLS - len(INDENT), 2)]
    return [(mark, line[:COLS]) for mark, line in out]


def render(head: str, body: list[Line]) -> str:
    """Rich text for the label: a colour per state."""
    from html import escape

    rows = [f'<span style="color:{_COLOUR.get(mark, "#ffffff")}">{escape(line)}</span>'
            for mark, line in text_lines(head, body)]
    return f"<pre style=\"margin:0; font-family:{FONT}\">" + "\n".join(rows) + "</pre>"


def corner(rect: tuple[int, int, int, int], w: int, h: int) -> tuple[int, int]:
    """Top-left of a w×h block on the game window `rect` (x, y, width,
    height): right and bottom edges a margin in, never above the top
    or left of the window."""
    x0, y0, rw, rh = rect
    return (max(x0, x0 + rw - w - MARGIN_PX), max(y0, y0 + rh - h - MARGIN_PX))


class Overlay:
    """The window. `snapshot()` supplies (header, lines). It is shown
    only while the player is in the universe (`playing()`, asked with
    the data) and the game is the window in front, on the game's
    window; `locate` (physical-pixel rect or None) is replaceable for
    tests."""

    def __init__(self, snapshot, locate=game_rect, playing=lambda: True) -> None:
        from PyQt6.QtCore import Qt, QTimer
        from PyQt6.QtGui import QColor, QFont, QGuiApplication, QPainter
        from PyQt6.QtWidgets import QLabel

        class Panel(QLabel):
            # a stylesheet background does not paint on a translucent
            # top-level window: fill it by hand
            def paintEvent(self, event) -> None:  # noqa: N802 — Qt's name
                painter = QPainter(self)
                painter.fillRect(self.rect(), QColor(0, 0, 0, 77))
                painter.end()
                super().paintEvent(event)

        self._snapshot = snapshot
        self._locate = locate
        self._playing = playing
        self._in = False
        self._screens = QGuiApplication.screens
        self._wanted = False
        self._ticks = 0
        label = Panel()
        label.setWindowFlags(
            Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool  # no taskbar entry, never takes focus
            | Qt.WindowType.WindowTransparentForInput
            | Qt.WindowType.WindowDoesNotAcceptFocus)
        label.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        label.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        label.setTextFormat(Qt.TextFormat.RichText)
        label.setContentsMargins(10, 6, 10, 6)
        font = QFont("Consolas")
        font.setStyleHint(QFont.StyleHint.Monospace)
        font.setPointSize(9)
        label.setFont(font)
        self._label = label
        self._timer = QTimer()
        self._timer.setInterval(TICK_MS)
        self._timer.timeout.connect(self.tick)

    def refresh(self) -> None:
        try:
            head, body = self._snapshot()
        except Exception as e:  # noqa: BLE001 — a debug readout must never take the app down
            head, body = f"BOSUN  overlay: {type(e).__name__}: {str(e)[:80]}", []
        self._label.setText(render(head, body))
        self._label.adjustSize()

    def _logical(self, rect: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
        """Windows answers in physical pixels, Qt places in scaled ones:
        convert on the screen that holds the window's middle."""
        cx, cy = rect[0] + rect[2] / 2, rect[1] + rect[3] / 2
        for s in self._screens():
            g, k = s.geometry(), s.devicePixelRatio()
            if g.x() <= cx < g.x() + g.width() * k and g.y() <= cy < g.y() + g.height() * k:
                return (int(g.x() + (rect[0] - g.x()) / k), int(g.y() + (rect[1] - g.y()) / k),
                        int(rect[2] / k), int(rect[3] / k))
        return rect

    def tick(self) -> None:
        if self._ticks % DATA_EVERY == 0:
            try:
                self._in = bool(self._playing())
            except Exception:  # noqa: BLE001 — a debug readout must never take the app down
                self._in = False
        rect = self._locate() if self._in else None
        self._ticks += 1
        if rect is None:  # not in the universe, or the game is not in front
            if self._label.isVisible():
                self._label.hide()
            return
        if not self._label.isVisible() or (self._ticks - 1) % DATA_EVERY == 0:
            self.refresh()
        x, y = corner(self._logical(rect), self._label.width(), self._label.height())
        self._label.move(x, y)
        if not self._label.isVisible():
            self._label.show()  # showing again also puts it back on top
        self._label.raise_()

    def set_visible(self, on: bool) -> None:
        self._wanted = on
        if on:
            self._ticks = 0
            self.tick()
            self._timer.start()
        else:
            self._timer.stop()
            self._label.hide()

    @property
    def visible(self) -> bool:
        return self._label.isVisible()
