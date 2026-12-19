"""The dialogs build headless (Qt's offscreen platform): a typo in a
widget call would otherwise first show on the owner's machine."""

import json
import os
from pathlib import Path

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
QtWidgets = pytest.importorskip("PyQt6.QtWidgets", exc_type=ImportError)  # needs Qt's system libs


@pytest.fixture(scope="module")
def qapp():
    try:
        app = QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
    except Exception as e:  # noqa: BLE001 — no usable Qt platform in this image
        pytest.skip(f"Qt cannot start here: {e}")
    return app


def test_the_logbook_group_builds_and_its_switches_reach_the_getters(
        qapp, tmp_path: Path, monkeypatch) -> None:
    from bosun.config import read_settings
    from bosun.logbook import CONSENT_VERSION
    from bosun.ui.logbook import add_logbook_group

    monkeypatch.setattr("bosun.ledger.db.default_ledger_path", lambda: tmp_path / "l.sqlite")
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"logbook": {"consent": CONSENT_VERSION,
                                           "inventory_purchases": False}}))
    values = read_settings(cfg)
    host = QtWidgets.QWidget()
    outer = QtWidgets.QVBoxLayout(host)
    getters: dict = {}
    result = add_logbook_group(outer, values, getters, lambda t: QtWidgets.QLabel(t), None, cfg)
    assert result == {"changed": False}
    assert getters[("logbook", "location_balance")]() is True
    assert getters[("logbook", "inventory_purchases")]() is False
    assert getters[("logbook", "game_log_path")]() == ""
    texts = [w.text() for w in host.findChildren(QtWidgets.QLabel)]
    assert any(t.startswith("On — ") for t in texts)
    assert any("Kept here: 0 events" in t for t in texts)


def test_the_whole_settings_dialog_still_builds(qapp, tmp_path: Path, monkeypatch) -> None:
    from bosun.ui.settings import show_settings_dialog

    monkeypatch.setattr("bosun.ledger.db.default_ledger_path", lambda: tmp_path / "l.sqlite")
    monkeypatch.setattr(QtWidgets.QDialog, "exec", lambda self: 0)
    cfg = tmp_path / "config.json"
    cfg.write_text("{}")
    assert show_settings_dialog(None, cfg) is False
    assert cfg.read_text() == "{}"


def test_a_closed_consent_dialog_is_a_no(qapp, monkeypatch) -> None:
    from bosun.ui.logbook import ask_consent

    monkeypatch.setattr(QtWidgets.QDialog, "exec", lambda self: 0)  # closed / Escape
    assert ask_consent(None) is False


def test_turning_the_logbook_off_stops_the_running_one_at_once(
        qapp, tmp_path: Path, monkeypatch) -> None:
    # F-39: it used to go on reading and sending until Bosun was restarted
    from bosun.config import read_settings
    from bosun.logbook import consent
    from bosun.logbook.service import LogbookService
    from bosun.ui.logbook import add_logbook_group

    monkeypatch.setattr("bosun.ledger.db.default_ledger_path", lambda: tmp_path / "l.sqlite")
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"logbook": {"consent": consent.CONSENT_VERSION}}))
    values = read_settings(cfg)
    service = LogbookService(tmp_path / "l.sqlite", frozenset({"location", "balance"}))
    host = QtWidgets.QWidget()
    outer = QtWidgets.QVBoxLayout(host)
    result = add_logbook_group(outer, values, {}, lambda t: QtWidgets.QLabel(t), service, cfg)
    (toggle,) = [b for b in host.findChildren(QtWidgets.QPushButton) if b.text() == "Turn off"]
    assert service.stopped is False
    toggle.click()
    assert service.stopped is True and result == {"changed": True}
    assert read_settings(cfg)[("logbook", "consent")] == consent.DECLINED
    texts = [w.text() for w in host.findChildren(QtWidgets.QLabel)]
    assert any(t.startswith("Off — nothing is read") for t in texts)
    (importer,) = [b for b in host.findChildren(QtWidgets.QPushButton)
                   if b.text() == "Import past sessions"]
    assert not importer.isEnabled()


def test_settings_deletes_the_captures_only_after_a_yes(qapp, tmp_path: Path,
                                                        monkeypatch) -> None:
    # F-37: frames of the game are the player's to be rid of in one go
    import numpy as np

    from bosun.ledger import captures
    from bosun.ui.settings import show_settings_dialog

    kept = tmp_path / "captures"
    for source in ("hotkey", "sweep"):
        path = captures.retain_image(np.zeros((2, 2, 3), np.uint8), source, base=kept)
        captures.retain_result(path, "ocr", {"n": 1})
    (kept / "mine.txt").write_text("not a capture")
    assert len(captures.list_captures(kept)) >= 1
    monkeypatch.setattr("bosun.ledger.captures.default_captures_dir", lambda: kept)
    monkeypatch.setattr("bosun.ledger.db.default_ledger_path", lambda: tmp_path / "l.sqlite")
    answers = iter([QtWidgets.QMessageBox.StandardButton.No,
                    QtWidgets.QMessageBox.StandardButton.Yes])
    asked: list[str] = []

    def question(_parent, _title, text, *_a, **_k):
        asked.append(text)
        return next(answers)

    monkeypatch.setattr(QtWidgets.QMessageBox, "question", question)
    seen: dict = {}

    def run(dialog) -> int:
        (button,) = [b for b in dialog.findChildren(QtWidgets.QPushButton)
                     if b.text() == "Delete captures…"]
        assert button.isEnabled()
        button.click()  # No: nothing goes
        seen["after_no"] = len(captures.list_captures(kept))
        button.click()  # Yes
        seen["enabled_after"] = button.isEnabled()
        spins = [w for w in dialog.findChildren(QtWidgets.QSpinBox) if w.suffix() == " days"]
        seen["age"] = [w.value() for w in spins]
        return 0

    monkeypatch.setattr(QtWidgets.QDialog, "exec", run)
    cfg = tmp_path / "config.json"
    cfg.write_text("{}")
    assert show_settings_dialog(None, cfg) is False
    assert seen["after_no"] >= 1 and len(asked) == 2 and "cannot be undone" in asked[0]
    assert captures.list_captures(kept) == [] and seen["enabled_after"] is False
    assert [p.name for p in kept.iterdir()] == ["mine.txt"]
    assert seen["age"] == [30]  # the age limit sits beside the count
