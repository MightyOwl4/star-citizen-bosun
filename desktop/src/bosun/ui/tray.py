"""Notification-area icon with a context menu.

Qt-only (QSystemTrayIcon rides the app's existing event loop — no
extra dependency or thread). GUI imports stay inside functions so the
module is importable headless.
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path


def icon_path() -> Path:
    """Resolve the app icon in dev and inside a PyInstaller bundle."""
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", ".")) / "assets"
    else:
        base = Path(__file__).resolve().parents[3] / "assets"
    return base / "bosun.svg"


def load_app_icon():
    """Render the SVG mark to a QIcon (explicit render — no reliance
    on the Qt SVG icon plugin being deployed)."""
    from PyQt6.QtCore import Qt
    from PyQt6.QtGui import QIcon, QPainter, QPixmap
    from PyQt6.QtSvg import QSvgRenderer

    renderer = QSvgRenderer(str(icon_path()))
    icon = QIcon()
    for size in (16, 24, 32, 48, 64, 128, 256):
        pixmap = QPixmap(size, size)
        pixmap.fill(Qt.GlobalColor.transparent)
        painter = QPainter(pixmap)
        renderer.render(painter)
        painter.end()
        icon.addPixmap(pixmap)
    return icon


class Tray:
    """Tray icon: status lines (disabled items), show window, quit."""

    def __init__(
        self,
        *,
        window,
        hotkey: str,
        extractor: str,
        version: str,
        on_quit: Callable[[], None],
        on_settings: Callable[[], None] | None = None,
        overlay_on: bool = False,
        on_overlay: Callable[[bool], None] | None = None,
    ) -> None:
        from PyQt6.QtGui import QAction
        from PyQt6.QtWidgets import QMenu, QSystemTrayIcon

        self._version = version
        self._tray = QSystemTrayIcon(load_app_icon())
        menu = QMenu()

        self._status_item = QAction("armed")
        self._status_item.setEnabled(False)
        menu.addAction(self._status_item)
        for text in (f"hotkey: {hotkey}", f"extractor: {extractor}"):
            item = QAction(text, menu)
            item.setEnabled(False)
            menu.addAction(item)
        menu.addSeparator()

        show_item = QAction("Show window", menu)
        show_item.triggered.connect(lambda: (window.show(), window.raise_()))
        menu.addAction(show_item)
        if on_settings is not None:
            settings_item = QAction("Settings…", menu)
            settings_item.triggered.connect(lambda: on_settings())
            menu.addAction(settings_item)
        if on_overlay is not None:
            overlay_item = QAction("Event overlay", menu)
            overlay_item.setCheckable(True)
            overlay_item.setChecked(overlay_on)  # before the signal is wired
            overlay_item.toggled.connect(lambda on: on_overlay(on))
            menu.addAction(overlay_item)
        quit_item = QAction("Quit", menu)
        quit_item.triggered.connect(on_quit)
        menu.addAction(quit_item)

        self._menu = menu  # keep alive: QSystemTrayIcon doesn't own it
        # a click on a notification does what its sender asked for, once
        self._on_click: Callable[[], None] | None = None
        self._tray.messageClicked.connect(self._clicked)
        self._tray.setContextMenu(menu)
        self.set_status("armed")
        self._tray.show()

    def set_status(self, status: str) -> None:
        self._status_item.setText(status)
        self._tray.setToolTip(f"Bosun v{self._version} — {status}")

    def _clicked(self) -> None:
        action, self._on_click = self._on_click, None
        if action is not None:
            action()

    def notify(self, title: str, message: str,
               on_click: Callable[[], None] | None = None) -> None:
        from PyQt6.QtWidgets import QSystemTrayIcon

        self._on_click = on_click  # a later notice without one clears it
        self._tray.showMessage(title, message, QSystemTrayIcon.MessageIcon.Information)

    def hide(self) -> None:
        self._tray.hide()
