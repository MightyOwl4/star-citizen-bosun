"""Confirm/correct dialog: the human is the last validation layer.

Shows the parsed refinery orders as editable cells; anything below 0.9
confidence (or not OK/SNAPPED) is highlighted. Submit pushes to the
shared DB. GUI imports stay inside functions (headless-importable)."""

from __future__ import annotations

from bosun.extract.models import FieldStatus, RefineryScreen
from bosun.extract.validate import match_material, match_station
from bosun.vocab import Vocab

UNCERTAIN = 0.9


def show_confirm_dialog(screen: RefineryScreen, on_submit, vocab: Vocab | None = None) -> bool:
    """Returns True when the user submitted, False when dismissed —
    the scan log (feature 009) records which."""
    from PyQt6.QtCore import Qt, QTimer
    from PyQt6.QtGui import QColor, QKeySequence, QShortcut
    from PyQt6.QtWidgets import (
        QAbstractItemDelegate,
        QComboBox,
        QDialog,
        QDialogButtonBox,
        QHBoxLayout,
        QLabel,
        QTableWidget,
        QTableWidgetItem,
        QVBoxLayout,
    )

    dialog = QDialog()
    dialog.setWindowTitle(f"Bosun — refinery capture ({screen.extractor})")
    # topmost keeps the dialog visible over the borderless/fullscreen
    # game even when Windows refuses to hand us keyboard focus
    dialog.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, True)
    layout = QVBoxLayout(dialog)

    # the station is a push prerequisite, so an unresolved read must be
    # correctable right here — editable combo over the known stations
    station_names = sorted(vocab.stations) if vocab else []
    resolved_name = next(
        (n for n in station_names
         if vocab is not None and vocab.stations[n] == screen.station.value),
        None,
    )
    station_row = QHBoxLayout()
    station_row.addWidget(QLabel("Station:"))
    station_box = QComboBox()
    station_box.setEditable(True)
    station_box.addItems(station_names)
    station_box.setCurrentText(resolved_name or screen.station.raw)
    station_row.addWidget(station_box, 1)
    station_warn = QLabel("⚠ unresolved — pick the station")
    station_warn.setVisible(resolved_name is None)
    station_row.addWidget(station_warn)
    known_upper = {n.upper() for n in station_names}
    station_box.currentTextChanged.connect(
        lambda t: station_warn.setVisible(t.strip().upper() not in known_upper)
    )
    layout.addLayout(station_row)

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
    # confidently resolved materials show their canonical name, not the
    # raw OCR text ("TIN." reads as TIN once matched)
    name_of = {uuid: name for name, uuid in vocab.materials.items()} if vocab else {}
    for r, (panel, row) in enumerate(rows):
        material_text = (
            name_of.get(row.material.value, row.material.raw)
            if row.material.status in (FieldStatus.OK, FieldStatus.SNAPPED)
            else row.material.raw
        )
        cells = [
            (str(panel.order_no.value or ""), panel.order_no),
            (material_text, row.material),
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
    hint = QLabel(
        "highlighted = low-confidence read — correct it, or open the "
        "cell and press Enter to confirm it as-is"
    )
    layout.addWidget(hint)

    # an unnumbered order is SKIPPED on push — say so up front instead
    # of leaving a quiet payload line in the scan log after the fact
    spans, r0 = [], 0
    for p in screen.panels:
        spans.append((r0, len(p.rows)))
        r0 += len(p.rows)

    def _any_order_missing() -> bool:
        def cell(i: int) -> str:
            item = table.item(i, 0)
            return (item.text() if item else "").strip()
        return any(
            n > 0 and not any(cell(s + i).isdigit() for i in range(n))
            for s, n in spans
        )

    order_warn = QLabel(
        "⚠ order number unreadable — type it in the Order column, "
        "or that order is skipped on push"
    )
    order_warn.setVisible(_any_order_missing())
    layout.addWidget(order_warn)

    # a user edit is authoritative — drop the uncertainty highlight
    # (connected AFTER filling so setup doesn't trigger it)
    def _on_edit(item):
        if item.text().strip():  # emptying a cell is not a confirmation
            item.setBackground(QColor(0, 0, 0, 0))
        order_warn.setVisible(_any_order_missing())

    table.itemChanged.connect(_on_edit)
    # committing an editor WITHOUT changing the text is the human saying
    # "checked, it's right" — itemChanged never fires then, so hook the
    # editor teardown; Esc (RevertModelCache) keeps the highlight
    def _on_editor_closed(_editor, hint):
        item = table.currentItem()
        if (
            item is not None
            and item.text().strip()  # committing emptiness confirms nothing
            and hint != QAbstractItemDelegate.EndEditHint.RevertModelCache
        ):
            item.setBackground(QColor(0, 0, 0, 0))

    table.itemDelegate().closeEditor.connect(_on_editor_closed)
    # Enter on a selected cell OPENS the editor (Qt's default is F2);
    # WidgetShortcut scope keeps it away from an open editor's commit
    def _edit_current():
        item = table.currentItem()
        if item is not None and table.state() != table.State.EditingState:
            table.editItem(item)

    for key in ("Return", "Enter"):
        QShortcut(QKeySequence(key), table, activated=_edit_current,
                  context=Qt.ShortcutContext.WidgetShortcut)

    buttons = QDialogButtonBox(
        QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel
    )
    # Enter-walking a wall of correct rows is busywork — one click says
    # "I read them all, they're right" (values untouched, visual only)
    confirm_all = buttons.addButton("Confirm all", QDialogButtonBox.ButtonRole.ActionRole)
    confirm_all.setToolTip("mark every highlighted cell as checked")

    def _confirm_all() -> None:
        # empty cells stay flagged — there is nothing there to confirm,
        # and a blank order number still skips the order on push
        for row_i in range(table.rowCount()):
            for col_i in range(table.columnCount()):
                item = table.item(row_i, col_i)
                if item is not None and item.text().strip():
                    item.setBackground(QColor(0, 0, 0, 0))

    confirm_all.clicked.connect(_confirm_all)
    buttons.accepted.connect(
        lambda: (_apply_edits(screen, table, vocab,
                              station_text=station_box.currentText()),
                 on_submit(screen), dialog.accept()))
    buttons.rejected.connect(dialog.reject)
    # Enter belongs to the table's cell editor, NOT the OK button —
    # auto-default made a stray Return dispatch the push mid-edit.
    # Explicit click or Ctrl+Enter submits.
    for b in buttons.buttons():
        b.setAutoDefault(False)
        b.setDefault(False)
    QShortcut(QKeySequence("Ctrl+Return"), dialog, activated=buttons.accepted.emit)
    layout.addWidget(buttons)
    dialog.resize(720, 380)
    # best-effort focus grab: succeeds when the capture came in via a
    # REGISTERED hotkey (Windows grants foreground rights for those);
    # otherwise it is quietly ignored and topmost still shows the dialog
    QTimer.singleShot(0, lambda: (dialog.raise_(), dialog.activateWindow()))
    return dialog.exec() == QDialog.DialogCode.Accepted


def _apply_station(screen: RefineryScreen, text: str, vocab: Vocab | None) -> None:
    """An exact pick from the combo is authoritative; free text gets one
    more fuzzy pass — either way a correction must reach the push."""
    t = text.strip()
    if not t or vocab is None:
        return
    field = screen.station
    canonical = {n.upper(): n for n in vocab.stations}
    if t.upper() in canonical:
        name = canonical[t.upper()]
        if vocab.stations[name] != field.value:
            field.source = "user"
        field.raw = name
        field.value = vocab.stations[name]
        field.status = FieldStatus.OK
        field.conf = 1.0
    elif t != field.raw.strip():
        field.raw = t
        field.value = None
        field.source = "user"
        match_station(field, vocab)


def _apply_edits(screen: RefineryScreen, table, vocab: Vocab | None = None,
                 station_text: str | None = None) -> None:
    if station_text is not None:
        _apply_station(screen, station_text, vocab)

    def text(row_index: int, col: int) -> str:
        item = table.item(row_index, col)
        return (item.text() if item else "").strip()

    def val(row_index: int, col: int) -> int | None:
        t = text(row_index, col)
        return int(t) if t.isdigit() else None

    r = 0
    for panel in screen.panels:
        # order number is per-panel: ANY of its rows counts — users type
        # it wherever the cursor happens to be, not only on the first row
        order_edited = next(
            (v for v in (val(r + i, 0) for i in range(len(panel.rows)))
             if v is not None),
            None,
        )
        if order_edited is not None and order_edited != panel.order_no.value:
            panel.order_no.value = order_edited
            panel.order_no.source = "user"
            panel.order_no.conf = 1.0
        for row in panel.rows:
            # material edits re-resolve against the vocabulary — a
            # corrected name must actually reach the push
            mat_text = text(r, 1)
            if vocab is not None and mat_text and mat_text != row.material.raw:
                row.material.raw = mat_text
                row.material.value = None
                row.material.source = "user"
                match_material(row.material, vocab, val(r, 2))
            for col, f in ((2, row.quality), (3, row.yield_cscu),
                           (4, row.todo_cscu), (5, row.done_cscu)):
                edited = val(r, col)
                if edited is not None:
                    f.value = edited
            r += 1
