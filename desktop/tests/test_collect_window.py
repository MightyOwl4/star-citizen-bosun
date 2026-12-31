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


# ---- 075: the vision helper reading ahead -----------------------------------


def _rows(w) -> list[str]:
    return [w._list.item(i).text() for i in range(w._list.count())]


def test_without_the_helper_the_window_is_as_it_was(window) -> None:
    w, _calls = window
    w.set_shot(1, "box", "Iron · q970 · 1 SCU · full")
    assert _rows(w) == [" 1 ✓ Iron · q970 · 1 SCU · full"]
    assert w._bar.isHidden() and w._helper_note.isHidden()


def test_a_line_carries_the_helpers_mark_and_the_bar_its_progress(window) -> None:
    w, _calls = window
    w.set_shot(1, "box", "Iron · q970 · 1 SCU · full", "waiting")
    w.set_ahead(0, 1)
    assert _rows(w) == [" 1 ✓· Iron · q970 · 1 SCU · full"]
    assert not w._bar.isHidden() and (w._bar.value(), w._bar.maximum()) == (0, 1)
    w.set_helper(1, "reading")
    assert _rows(w)[0].startswith(" 1 ✓👁 ")
    w.set_helper(1, "read", "box", "Iron · q970 · 1 SCU · full · ≠ helper")
    w.set_ahead(1, 1)
    assert _rows(w) == [" 1 ✓+ Iron · q970 · 1 SCU · full · ≠ helper"]
    assert w._bar.value() == 1


def test_a_torn_line_waits_in_amber_and_the_helper_completes_it_or_not(window) -> None:
    w, _calls = window
    amber, red = w._colours["pending"], w._colours["none"]
    w.set_shot(1, "pending", "Iron · q? · 1 SCU · full · quality: vision helper…", "waiting")
    w.set_shot(2, "pending", "Iron · q? · 1 SCU · full · quality: vision helper…", "waiting")
    assert w._list.item(0).background().color() == amber
    # a shot that read nothing does not take the waiting line over
    assert w.set_shot(1, "none", "no tooltip") is False
    w.set_helper(1, "read", "helped", "Iron · q874 · 1 SCU · full · read by the vision helper")
    assert _rows(w)[0].startswith(" 1 ✓+ Iron · q874")
    assert w._list.item(0).background().color() == amber
    w.set_helper(2, "read", "none", "half a tooltip — quality unread")
    assert w._list.item(1).background().color() == red
    # a torn retake takes the completed line over; a whole read takes both
    assert w.set_shot(1, "pending", "Iron · q? …", "waiting") is True
    assert w.set_shot(1, "box", "Iron · q874 · 1 SCU · full", "waiting") is True
    assert w._list.item(0).background().color() == w._colours["box"]


def test_when_the_helper_stops_answering_waiting_lines_turn_into_misses(window) -> None:
    w, _calls = window
    w.set_shot(1, "box", "Iron · q970 · 1 SCU · full", "read")
    w.set_shot(2, "box", "Iron · q907 · 1 SCU · full", "waiting")
    w.set_shot(3, "pending", "Iron · q? · 1 SCU · full · quality: vision helper…", "reading")
    w.set_ahead(1, 3)
    w.helper_gone({3: "half a tooltip — quality unread"})
    assert _rows(w) == [" 1 ✓+ Iron · q970 · 1 SCU · full",
                        " 2 ✓ Iron · q907 · 1 SCU · full",
                        " 3 ? half a tooltip — quality unread"]
    assert w._list.item(2).background().color() == w._colours["none"]
    assert w._bar.isHidden() and not w._helper_note.isHidden()
    assert "OCR only" in w._helper_note.text()


def test_after_done_the_window_stays_with_its_buttons_spent(window) -> None:
    w, calls = window
    w.set_finishing()
    assert all(not b.isEnabled() for b in w._dialog.findChildren(QtWidgets.QPushButton))
    assert "reading what is left" in w._summary.text()
    w._dialog.close()  # the X: no longer a cancel
    assert calls == []
