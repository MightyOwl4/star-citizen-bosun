"""The collecting window stays on top and never becomes the window in
front: a shot is taken only while the game is (F-37), so a window that
took the keyboard would stop the collection it shows (owner's field
report, 2026-12-19: the game went silent and the snapshot key buzzed).
Skipped where Qt's system libraries are missing."""

from __future__ import annotations

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
QtWidgets = pytest.importorskip("PyQt6.QtWidgets", exc_type=ImportError)  # needs Qt's system libs

from PyQt6.QtCore import Qt  # noqa: E402

from bosun.ui import collect_boxes  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    try:
        app = QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
    except Exception as e:  # noqa: BLE001 — no usable Qt platform in this image
        pytest.skip(f"Qt cannot start here: {e}")
    return app


@pytest.fixture
def window(qapp, monkeypatch):
    monkeypatch.setattr(collect_boxes, "load_geometry", lambda _name: None)
    monkeypatch.setattr(collect_boxes, "save_geometry", lambda *_a: None)
    calls: list[str] = []
    w = collect_boxes.CollectWindow(hotkey="ctrl+alt+z", on_done=lambda: calls.append("done"),
                                    on_cancel=lambda: calls.append("cancel"),
                                    on_page=lambda: calls.append("page"), page_key="rshift")
    yield w, calls
    w.close()


def test_it_is_on_top_and_never_takes_the_keyboard(window) -> None:
    w, _calls = window
    dialog = w._dialog
    flags = dialog.windowFlags()
    assert flags & Qt.WindowType.WindowStaysOnTopHint
    assert flags & Qt.WindowType.WindowDoesNotAcceptFocus  # a click does not take focus
    assert dialog.testAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)  # nor appearing
    assert dialog.isVisible() and not dialog.isModal()


def test_its_buttons_still_work(window) -> None:
    w, calls = window
    buttons = {b.text(): b for b in w._dialog.findChildren(QtWidgets.QPushButton)}
    buttons["Next page"].click()
    buttons["Done — review && push"].click()
    assert calls == ["page", "done"]
    assert "ctrl+alt+z" in buttons["Done — review && push"].toolTip()


def test_a_refused_shot_is_explained_and_the_next_read_replaces_the_line(window) -> None:
    w, _calls = window
    w.set_refused()
    assert "not the window in front" in w._progress.text()
    w.set_progress(["Iron 2 of 3"], "1 shot", 1)
    assert w._progress.text() == "Iron 2 of 3"
