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
    from bosun.ui.logbook import add_logbook_group

    monkeypatch.setattr("bosun.ledger.db.default_ledger_path", lambda: tmp_path / "l.sqlite")
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"logbook": {"consent": 1, "inventory_purchases": False}}))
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
