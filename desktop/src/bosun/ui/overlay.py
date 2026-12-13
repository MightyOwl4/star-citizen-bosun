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

ROWS = 14
POLL_MS = 1000
# Where it sits: against the right edge, its BOTTOM at this share of the
# screen's height. The game's display info fills the top-right corner
# (down to ~30 % at r_displayinfo 3) and the control hints the
# bottom-right one (from ~78 %); the band between is free. The block
# grows upward as lines come in, so the bottom edge is the fixed one.
BOTTOM_AT = 0.75
MARGIN_PX = 24


@dataclass(frozen=True)
class Line:
    at: str  # HH:MM:SS, UTC (the game log's own clock)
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
        return (f"{p.get('direction')} {_box_split(p.get('boxes'))} for {p.get('total')}"
                if p.get("direction") == "sold"
                else f"{p.get('direction')} {p.get('scu')} SCU at {p.get('unit_price_cscu')}/cSCU")
    if kind == "transfer":
        return f"{p.get('direction')} {p.get('amount'):,} aUEC"
    if kind == "refinery_order":
        return f"at {p.get('shop')}"
    if kind == "commodity_listing":
        return f"{p.get('shop')}: {_box_split(p.get('boxes'))}"
    return ""


def _mark(sent_at: str | None) -> str:
    if sent_at is None:
        return "waiting"
    return "refused" if sent_at == "rejected" else "sent"


def lines(conn: sqlite3.Connection, rows: int = ROWS) -> list[Line]:
    """The newest `rows` things Bosun captured, oldest first: logbook
    events (live ones — an import of past sessions would drown the
    screen) and screen captures."""
    out: list[tuple[str, Line]] = []
    for at, kind, payload, sent_at in conn.execute(
            "SELECT at, kind, payload, sent_at FROM logbook_events WHERE source != 'import' "
            "ORDER BY at DESC, id DESC LIMIT ?", (rows,)):
        try:
            p = json.loads(payload)
        except ValueError:
            p = {}
        out.append((at[:19], Line(at[11:19], kind, _mark(sent_at), describe(kind, p))))
    for at, source, station, outcome, detail in conn.execute(
            "SELECT at, source, station, outcome, detail FROM scan_events "
            "WHERE outcome != 'payload' ORDER BY id DESC LIMIT ?", (rows,)):
        what = "box scan" if source == "sweep" else "refinery scan"
        text = " · ".join(x for x in (outcome, station, detail[:70]) if x)
        out.append((at[:19], Line(at[11:19], what, "local", text)))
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


_COLOUR = {"sent": "#7dff8a", "waiting": "#ffd633", "refused": "#ff5c50", "local": "#7cc4ff"}


def render(head: str, body: list[Line]) -> str:
    """Rich text for the label: fixed-width columns, a colour per state."""
    from html import escape

    rows = [f'<span style="color:#ffffff">{escape(head)}</span>']
    for ln in body:
        rows.append(f'<span style="color:{_COLOUR[ln.mark]}">{escape(ln.at)}  '
                    f'{escape(ln.what):<17} {escape(ln.mark):<7}  {escape(ln.text)}</span>')
    return "<pre style='margin:0'>" + "\n".join(rows) + "</pre>"


def corner(sx: int, sy: int, sw: int, sh: int, w: int, h: int) -> tuple[int, int]:
    """Top-left of a w×h block on a screen at (sx, sy) sized sw×sh:
    right edge a margin in, bottom edge at BOTTOM_AT of the height,
    never above the screen's top."""
    x = sx + sw - w - MARGIN_PX
    y = sy + int(sh * BOTTOM_AT) - h
    return max(sx, x), max(sy, y)


class Overlay:
    """The window. `snapshot()` supplies (header, lines) once a second."""

    def __init__(self, snapshot) -> None:
        from PyQt6.QtCore import Qt, QTimer
        from PyQt6.QtGui import QFont, QGuiApplication
        from PyQt6.QtWidgets import QLabel

        self._snapshot = snapshot
        label = QLabel()
        label.setWindowFlags(
            Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool  # no taskbar entry, never takes focus
            | Qt.WindowType.WindowTransparentForInput
            | Qt.WindowType.WindowDoesNotAcceptFocus)
        label.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        label.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        label.setTextFormat(Qt.TextFormat.RichText)
        font = QFont("Consolas")
        font.setStyleHint(QFont.StyleHint.Monospace)
        font.setPointSize(11)
        font.setBold(True)
        label.setFont(font)
        # near-opaque: over a bright scene a see-through panel loses the text
        label.setStyleSheet("QLabel { background: rgba(0, 0, 0, 215); padding: 8px 12px; }")
        self._label = label
        self._screen = QGuiApplication.primaryScreen
        self._timer = QTimer()
        self._timer.setInterval(POLL_MS)
        self._timer.timeout.connect(self.refresh)

    def refresh(self) -> None:
        try:
            head, body = self._snapshot()
        except Exception as e:  # noqa: BLE001 — a debug readout must never take the app down
            head, body = f"BOSUN  overlay: {type(e).__name__}: {str(e)[:80]}", []
        self._label.setText(render(head, body))
        self._label.adjustSize()
        self._place()

    def _place(self) -> None:
        screen = self._screen()
        if screen is None:
            return
        # the whole screen, not the work area: the game covers the taskbar
        g = screen.geometry()
        x, y = corner(g.x(), g.y(), g.width(), g.height(),
                      self._label.width(), self._label.height())
        self._label.move(x, y)

    def set_visible(self, on: bool) -> None:
        if on:
            self.refresh()
            self._label.show()
            self._timer.start()
        else:
            self._timer.stop()
            self._label.hide()

    @property
    def visible(self) -> bool:
        return self._label.isVisible()
