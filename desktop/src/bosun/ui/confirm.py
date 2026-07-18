"""Confirm/correct dialog: the human is the last validation layer.

Shows the parsed refinery orders as editable cells; anything below 0.9
confidence (or not OK/SNAPPED) is highlighted. Submit pushes to the
shared DB. GUI imports stay inside functions (headless-importable)."""

from __future__ import annotations

from bosun.extract.models import FieldStatus, RefineryScreen

UNCERTAIN = 0.9


def show_confirm_dialog(screen: RefineryScreen, on_submit) -> None:
    from PyQt6.QtGui import QColor
    from PyQt6.QtWidgets import (
        QDialog,
        QDialogButtonBox,
        QLabel,
        QTableWidget,
        QTableWidgetItem,
        QVBoxLayout,
    )

    dialog = QDialog()
    dialog.setWindowTitle(f"Bosun — refinery capture ({screen.extractor})")
    layout = QVBoxLayout(dialog)

    station_label = QLabel(
        f"Station: {screen.station.raw}"
        + ("" if screen.station.value else "  ⚠ unresolved")
    )
    layout.addWidget(station_label)

    rows = [
        (panel, row)
        for panel in screen.panels
        for row in panel.rows
    ]
    table = QTableWidget(len(rows), 6)
    table.setHorizontalHeaderLabels(
        ["Order", "Material", "Quality", "Yield cSCU", "To do", "Done"]
    )
    highlight = QColor(207, 106, 79, 90)
    for r, (panel, row) in enumerate(rows):
        cells = [
            (str(panel.order_no.value or ""), panel.order_no),
            (row.material.raw, row.material),
            (str(row.quality.value if row.quality.value is not None else row.quality.raw),
             row.quality),
            (str(row.yield_cscu.value if row.yield_cscu.value is not None else row.yield_cscu.raw),
             row.yield_cscu),
            (str(row.todo_cscu.value if row.todo_cscu.value is not None else row.todo_cscu.raw),
             row.todo_cscu),
            (str(row.done_cscu.value if row.done_cscu.value is not None else row.done_cscu.raw),
             row.done_cscu),
        ]
        for c, (text, field) in enumerate(cells):
            item = QTableWidgetItem(text)
            if field.conf < UNCERTAIN or field.status not in (
                FieldStatus.OK, FieldStatus.SNAPPED, FieldStatus.REPAIRED
            ):
                item.setBackground(highlight)
            table.setItem(r, c, item)
    layout.addWidget(table)

    buttons = QDialogButtonBox(
        QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel
    )
    buttons.accepted.connect(lambda: (_apply_edits(screen, table), on_submit(screen),
                                      dialog.accept()))
    buttons.rejected.connect(dialog.reject)
    layout.addWidget(buttons)
    dialog.resize(720, 380)
    dialog.exec()


def _apply_edits(screen: RefineryScreen, table) -> None:
    def val(row_index: int, col: int) -> int | None:
        item = table.item(row_index, col)
        text = (item.text() if item else "").strip()
        return int(text) if text.isdigit() else None

    r = 0
    for panel in screen.panels:
        for row in panel.rows:
            for col, f in ((2, row.quality), (3, row.yield_cscu),
                           (4, row.todo_cscu), (5, row.done_cscu)):
                edited = val(r, col)
                if edited is not None:
                    f.value = edited
            r += 1
