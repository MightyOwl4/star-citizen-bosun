"""Both confirm dialogs build headless (Qt's offscreen platform), and
what a reader sent back is shown as written (F-39, DSK-10): a model's
answer that looks like markup is text in the header and in a tooltip,
never rendered. Skipped where Qt's system libraries are missing."""

from __future__ import annotations

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
QtWidgets = pytest.importorskip("PyQt6.QtWidgets", exc_type=ImportError)  # needs Qt's system libs

from PyQt6.QtCore import Qt  # noqa: E402

from bosun.extract.boxes.models import BoxRead, BoxScreen  # noqa: E402
from bosun.extract.models import (  # noqa: E402
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
)
from bosun.sync.boxes import DiffRow  # noqa: E402

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
MARKUP = "<img src='file:///C:/x.png'><b>bold</b> &amp; so on"


@pytest.fixture(scope="module")
def qapp():
    try:
        app = QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
    except Exception as e:  # noqa: BLE001 — no usable Qt platform in this image
        pytest.skip(f"Qt cannot start here: {e}")
    return app


def fld(value, source="rapidocr", alt=None, conf=0.6):
    return Field(value, str(value), conf, FieldStatus.LOW_CONF, source, None, alt)


def _built(monkeypatch) -> dict:
    """Patch QDialog.exec to look at the dialog instead of running it."""
    seen: dict = {}

    def look(dialog) -> int:
        seen["labels"] = [(w.text(), w.textFormat())
                          for w in dialog.findChildren(QtWidgets.QLabel)]
        table = dialog.findChild(QtWidgets.QTableWidget)
        if table is not None:
            seen["tips"] = [table.item(r, c).toolTip() for r in range(table.rowCount())
                            for c in range(table.columnCount()) if table.item(r, c)]
        tree = dialog.findChild(QtWidgets.QTreeWidget)
        if tree is not None:
            tips = []
            for i in range(tree.topLevelItemCount()):
                top = tree.topLevelItem(i)
                for item in [top, *[top.child(j) for j in range(top.childCount())]]:
                    tips.extend(item.toolTip(c) for c in range(tree.columnCount()))
            seen["tips"] = tips
        return 0

    monkeypatch.setattr(QtWidgets.QDialog, "exec", look)
    return seen


def test_the_refinery_dialog_builds_and_shows_reader_text_as_written(qapp, vocab, monkeypatch):
    from bosun.ui.confirm import show_confirm_dialog

    monkeypatch.setattr("bosun.ui.confirm.load_geometry", lambda *a, **k: None)
    row = MaterialRow(
        material=fld(IRON), quality=fld(896, "ocr≠helper", alt=(MARKUP, "helper")),
        yield_cscu=fld(120), todo_cscu=fld(100), done_cscu=fld(20))
    panel = WorkOrderPanel(order_no=fld(1), rows=[row], total_yield_cscu=fld(1.2),
                           time_remaining_s=fld(60))
    screen = RefineryScreen(station=fld(None), panels=[panel])
    seen = _built(monkeypatch)
    assert show_confirm_dialog(screen, lambda s: None, vocab, header=f"read by {MARKUP}") is False
    header = [(t, f) for t, f in seen["labels"] if t.startswith("read by ")]
    assert header == [(f"read by {MARKUP}", Qt.TextFormat.PlainText)]
    tips = [t for t in seen["tips"] if "img" in t]
    assert tips and all(t.startswith("<qt>") and "<img" not in t and "&lt;img" in t
                        for t in tips)


def test_the_box_dialog_builds_and_shows_reader_text_as_written(qapp, vocab, monkeypatch):
    from bosun.ui.confirm_boxes import show_confirm_boxes_dialog

    monkeypatch.setattr("bosun.ui.confirm_boxes.load_geometry", lambda *a, **k: None)
    box = BoxRead(material=fld(IRON), quality=fld(896, "ocr≠helper", alt=(MARKUP, "helper")),
                  capacity=fld(1), fill=fld(1.0), count=fld(1))
    screen = BoxScreen(None, "none", [box], warnings=[f"helper said {MARKUP}"])
    rows = [DiffRow(material=IRON, quality=896, before=None, scanned=1.0, boxes=[box])]
    seen = _built(monkeypatch)
    assert show_confirm_boxes_dialog(screen, rows, lambda s, d: None, vocab,
                                     header=f"read by {MARKUP}") is False
    header = [(t, f) for t, f in seen["labels"] if t.startswith("read by ")]
    assert header == [(f"read by {MARKUP}", Qt.TextFormat.PlainText)]
    tips = [t for t in seen["tips"] if "img" in t]
    assert tips and all(t.startswith("<qt>") and "<img" not in t for t in tips)
