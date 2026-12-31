"""The Settings window builds headless (Qt's offscreen platform) with
its four tabs (075), opens on the tab it was closed on, and a refused
Save brings the tab of the first problem to the front. Skipped where
Qt's system libraries are missing."""

from __future__ import annotations

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
QtWidgets = pytest.importorskip("PyQt6.QtWidgets", exc_type=ImportError)  # needs Qt's system libs

from bosun.config import SETTINGS_TABS  # noqa: E402
from bosun.ui import geometry  # noqa: E402
from bosun.ui.settings import show_settings_dialog  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    try:
        app = QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
    except Exception as e:  # noqa: BLE001 — no usable Qt platform in this image
        pytest.skip(f"Qt cannot start here: {e}")
    return app


@pytest.fixture
def home(tmp_path, monkeypatch):
    monkeypatch.setattr(geometry, "ui_prefs_path", lambda: tmp_path / "ui.json")
    return tmp_path


def _open(monkeypatch, home, look) -> None:
    def fake_exec(dialog) -> int:
        look(dialog)
        dialog.done(0)
        return 0

    monkeypatch.setattr(QtWidgets.QDialog, "exec", fake_exec)
    show_settings_dialog(path=home / "config.json")


def test_the_groups_sit_on_four_tabs(qapp, home, monkeypatch):
    seen: dict = {}

    def look(dialog) -> None:
        tabs = dialog.findChild(QtWidgets.QTabWidget)
        for i in range(tabs.count()):
            seen[tabs.tabText(i)] = [
                g.title() for g in tabs.widget(i).findChildren(QtWidgets.QGroupBox)]

    _open(monkeypatch, home, look)
    assert tuple(seen) == SETTINGS_TABS
    assert seen["General"] == ["Startup", "Hotkeys"]
    assert seen["Scanning"] == ["Box scan", "Reading", "Vision helper", "Captures"]
    assert seen["Logbook"] == ["Logbook"]
    assert seen["Notifications"] == ["UEX monitor", "Event overlay"]


def test_it_opens_on_the_tab_it_was_closed_on(qapp, home, monkeypatch):
    def leave_on_logbook(dialog) -> None:
        tabs = dialog.findChild(QtWidgets.QTabWidget)
        assert tabs.tabText(tabs.currentIndex()) == "General"  # nothing remembered yet
        tabs.setCurrentIndex(SETTINGS_TABS.index("Logbook"))

    _open(monkeypatch, home, leave_on_logbook)
    assert geometry.load_choice("settings_tab") == "Logbook"

    def reopened(dialog) -> None:
        tabs = dialog.findChild(QtWidgets.QTabWidget)
        assert tabs.tabText(tabs.currentIndex()) == "Logbook"

    _open(monkeypatch, home, reopened)


def test_a_refused_save_brings_the_problems_tab_to_the_front(qapp, home, monkeypatch):
    def break_the_hotkey_and_save(dialog) -> None:
        tabs = dialog.findChild(QtWidgets.QTabWidget)
        tabs.setCurrentIndex(SETTINGS_TABS.index("Notifications"))
        edit = next(e for e in dialog.findChildren(QtWidgets.QLineEdit)
                    if e.text() == "<ctrl>+<alt>+r")
        edit.setText("")
        box = dialog.findChild(QtWidgets.QDialogButtonBox)
        box.button(QtWidgets.QDialogButtonBox.StandardButton.Save).click()
        assert tabs.tabText(tabs.currentIndex()) == "General"
        assert not (home / "config.json").exists()  # nothing was written

    _open(monkeypatch, home, break_the_hotkey_and_save)
