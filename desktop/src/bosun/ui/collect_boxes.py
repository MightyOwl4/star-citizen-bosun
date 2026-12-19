"""The collecting window (042, step one of two): a small topmost list
that fills as the dwell capture takes shots — one line per shot, the
grid's tile counts as progress — with Done (review and push: the diff
dialog, step two) and Cancel. It never takes focus from the game; the
shutter, the ping and the buzz do the talking, the window is there to
glance at. GUI imports stay inside the factory so the module imports
headless."""

from __future__ import annotations

from collections.abc import Callable

from bosun.extract.boxes.session import BOX, EMPTY, NONE, OTHER
from bosun.ui.geometry import Geometry, load_geometry, save_geometry

STATUS_GLYPH = {BOX: "✓", EMPTY: "∅", OTHER: "–", NONE: "?"}


def shot_text(stop: int, status: str, line: str) -> str:
    """The list row for a stop: '3 ✓ IRON · q970 · 1 SCU · full'."""
    return f"{stop:>2} {STATUS_GLYPH.get(status, '?')} {line}"


RANK = {NONE: 0, OTHER: 1, EMPTY: 2, BOX: 3}


REFUSED_NOTE = ("Not taken — Star Citizen is not the window in front. "
                "Click into the game and try again.")


class CollectWindow:
    """Created and driven on the GUI thread."""

    def __init__(self, *, hotkey: str, on_done: Callable[[], None],
                 on_cancel: Callable[[], None], on_page: Callable[[], None] | None = None,
                 page_key: str | None = None):
        from PyQt6.QtCore import Qt
        from PyQt6.QtGui import QColor
        from PyQt6.QtWidgets import (
            QDialog,
            QHBoxLayout,
            QLabel,
            QListWidget,
            QPushButton,
            QVBoxLayout,
        )

        self._on_done = on_done
        self._on_cancel = on_cancel
        self._closing_for = ""
        dialog = QDialog()
        dialog.setWindowTitle("Bosun — collecting boxes")
        dialog.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, True)
        # On top, and never the window in front: a shot is taken only
        # while the game is (F-37), so a collecting window that took the
        # keyboard — on appearing, or on a click on "Next page" — would
        # stop the collection it shows. Its buttons work all the same.
        dialog.setWindowFlag(Qt.WindowType.WindowDoesNotAcceptFocus, True)
        dialog.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        dialog.setModal(False)
        layout = QVBoxLayout(dialog)
        intro = QLabel(
            "Hover a box tile and hold still — the shutter means it was taken, the ping "
            f"that it was read. {hotkey} or Done ends the collection and opens the review."
        )
        intro.setWordWrap(True)
        layout.addWidget(intro)
        self._list = QListWidget()
        self._rows: dict[int, int] = {}  # stop number → list row
        self._status: dict[int, str] = {}
        layout.addWidget(self._list, 1)
        self._progress = QLabel("no tiles read yet")
        self._progress.setWordWrap(True)
        layout.addWidget(self._progress)
        self._summary = QLabel("0 shots")
        from bosun.ui.muted import muted_style

        self._summary.setStyleSheet(muted_style())
        layout.addWidget(self._summary)
        buttons = QHBoxLayout()
        page = QPushButton("Next page")
        page.setToolTip("scrolled the warehouse? turn the page — never hover a tile on two pages"
                        + (f" (or tap {page_key})" if page_key else ""))
        page.setEnabled(on_page is not None)
        buttons.addWidget(page)
        buttons.addStretch(1)
        cancel = QPushButton("Cancel")
        done = QPushButton("Done — review && push")
        done.setToolTip(f"or {hotkey}")
        buttons.addWidget(cancel)
        buttons.addWidget(done)
        layout.addLayout(buttons)
        for b in (page, cancel, done):
            b.setAutoDefault(False)
            b.setDefault(False)
        if on_page is not None:
            page.clicked.connect(on_page)
        done.clicked.connect(self._done)
        cancel.clicked.connect(self._cancel)
        self._colours = {
            BOX: QColor(0, 0, 0, 0),
            EMPTY: QColor(120, 120, 120, 60),
            OTHER: QColor(120, 120, 120, 60),
            NONE: QColor(214, 60, 46, 90),
        }
        self._done_btn = done
        self._dialog = dialog
        remembered = load_geometry("collect")
        if remembered:
            dialog.resize(remembered.width, remembered.height)
        else:
            dialog.resize(520, 360)
        if remembered and remembered.x is not None and remembered.y is not None:
            from PyQt6.QtCore import QPoint, QRect
            from PyQt6.QtGui import QGuiApplication

            target = QRect(QPoint(remembered.x, remembered.y), dialog.size())
            if any(s.availableGeometry().intersects(target) for s in QGuiApplication.screens()):
                dialog.move(remembered.x, remembered.y)
        dialog.finished.connect(self._finished)
        dialog.show()

    # ---- driven by the app -------------------------------------------

    def set_shot(self, stop: int, status: str, line: str) -> None:
        """One row per cursor rest: a retry's read replaces the row, and a
        row that read something never falls back to 'no tooltip'."""
        from PyQt6.QtWidgets import QListWidgetItem

        row = self._rows.get(stop)
        if row is not None:
            item = self._list.item(row)
            if RANK.get(status, 0) < RANK.get(self._status.get(stop, NONE), 0):
                return
        else:
            item = QListWidgetItem()
            self._list.addItem(item)
            self._rows[stop] = self._list.count() - 1
        self._status[stop] = status
        item.setText(shot_text(stop, status, line))
        item.setBackground(self._colours.get(status, self._colours[NONE]))
        self._list.scrollToBottom()

    def set_page(self, page: int) -> None:
        """A new page: a rule in the list and the page in the title."""
        from PyQt6.QtCore import Qt
        from PyQt6.QtWidgets import QListWidgetItem

        item = QListWidgetItem(f"— page {page} —")
        item.setFlags(Qt.ItemFlag.NoItemFlags)
        item.setTextAlignment(Qt.AlignmentFlag.AlignHCenter)
        self._list.addItem(item)
        self._list.scrollToBottom()
        self._dialog.setWindowTitle(f"Bosun — collecting boxes · page {page}")

    def set_progress(self, lines: list[str], summary: str, boxes: int) -> None:
        self._progress.setText(" · ".join(lines) if lines else "no tile labels read")
        self._summary.setText(summary)
        self._done_btn.setText("Done — review && push" if boxes else "Done (nothing to push)")

    def set_refused(self) -> None:
        """The snapshot key was tapped and nothing was taken: say why,
        beside the buzz. The next shot's progress replaces the line."""
        self._progress.setText(REFUSED_NOTE)

    def set_busy(self, reading: int) -> None:
        self._summary.setText(self._summary.text().split("  ·  reading")[0]
                              + (f"  ·  reading {reading}…" if reading else ""))

    def close(self) -> None:
        self._closing_for = self._closing_for or "programmatic"
        self._dialog.close()

    # ---- internals ---------------------------------------------------

    def _done(self) -> None:
        self._closing_for = "done"
        self._on_done()

    def _cancel(self) -> None:
        self._closing_for = "cancel"
        self._dialog.reject()

    def _finished(self, _code) -> None:
        g = self._dialog.geometry()
        # position = the FRAME's corner, which is what move() restores;
        # geometry()'s x/y is the client area, a title bar lower — saved
        # that way the window crept down on every open
        at = self._dialog.pos()
        save_geometry("collect", Geometry(g.width(), g.height(), at.x(), at.y()))
        if self._closing_for in ("", "cancel"):  # the X button or Cancel
            self._closing_for = "cancel"
            self._on_cancel()
