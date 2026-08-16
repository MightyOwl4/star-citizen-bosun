"""Confirm/correct dialog: the human is the last validation layer.

Shows the parsed refinery orders as editable cells; anything below 0.9
confidence (or not OK/SNAPPED) is highlighted. Submit pushes to the
shared DB. GUI imports stay inside functions (headless-importable)."""

from __future__ import annotations

from bosun.extract.models import FieldStatus, RefineryScreen
from bosun.extract.validate import match_material, match_station
from bosun.vocab import Vocab

UNCERTAIN = 0.9


def _quality_problem(mat_text: str, quality_text: str, vocab: Vocab | None) -> str | None:
    """Refinery yields only ever carry tier-constant qualities — a typed
    (or OCR-leftover) value off the material's tier table is garbage."""
    t = quality_text.strip()
    if not t:
        return None
    if not t.isdigit():
        return "quality must be a number"
    q = int(t)
    if vocab is not None:
        uuid = {n.upper(): u for n, u in vocab.materials.items()}.get(
            mat_text.strip().upper()
        )
        tiers = vocab.tiers.get(uuid) if uuid else None
        if tiers:
            if q in tiers:
                return None
            nearest = min(tiers, key=lambda tier: abs(tier - q))
            return f"{q} is not a {mat_text} tier (nearest: {nearest})"
    if not 0 <= q <= 1000:
        return "quality is 0-1000"
    return None


def _table_problems(table, vocab: Vocab | None) -> list[tuple[int, int, str]]:
    """(row, col, message) for every cell that must not reach the push.
    ALL cells are checked, not only edits: _apply_edits re-applies any
    digit text as a value, so displayed OCR garbage would push too."""
    problems: list[tuple[int, int, str]] = []

    def text(r: int, c: int) -> str:
        item = table.item(r, c)
        return (item.text() if item else "").strip()

    for r in range(table.rowCount()):
        order = text(r, 0)
        if order and (not order.isdigit() or int(order) < 1):
            problems.append((r, 0, "order numbers start at 1"))
        quality = _quality_problem(text(r, 1), text(r, 2), vocab)
        if quality:
            problems.append((r, 2, quality))
        for c in (3, 4, 5):
            t = text(r, c)
            if t and not t.isdigit():
                problems.append((r, c, "must be a whole number"))
    return problems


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
        QPushButton,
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
    # design language: amber = low-confidence read (verify me),
    # red = confirmed error (invalid value, or empty mandatory cell)
    caution_bg = QColor(224, 186, 64, 85)
    error_bg = QColor(214, 60, 46, 130)
    clear_bg = QColor(0, 0, 0, 0)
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
                item.setBackground(caution_bg)
            table.setItem(r, c, item)
    layout.addWidget(table)
    hint = QLabel(
        "amber = low-confidence read — correct it, or Enter/Confirm all "
        "to accept as-is  ·  red = invalid or missing, fix before OK"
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

    def _blocking_cells() -> set[tuple[int, int]]:
        return {(r, c) for r, c, _ in _table_problems(table, vocab)}

    def _paint_errors() -> None:
        """Red on every invalid cell and every empty Order cell — errors
        are marked the moment they exist, not first at the OK click."""
        for r, c in _blocking_cells():
            item = table.item(r, c)
            if item is not None:
                item.setBackground(error_bg)
        for s, n in spans:
            for i in range(n):
                item = table.item(s + i, 0)
                if item is not None and not item.text().strip():
                    item.setBackground(error_bg)

    _paint_errors()

    # a user edit is authoritative — drop the uncertainty highlight
    # (connected AFTER filling so setup doesn't trigger it)
    def _on_edit(item):
        blocked = _blocking_cells()
        if (item.row(), item.column()) in blocked:
            pass  # _paint_errors below turns it red
        elif item.text().strip():
            item.setBackground(clear_bg)
        elif item.column() == 0:
            item.setBackground(error_bg)  # emptied a mandatory cell
        else:
            item.setBackground(caution_bg)  # emptied: back to unconfirmed
        _paint_errors()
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
            and (item.row(), item.column()) not in _blocking_cells()
        ):
            item.setBackground(clear_bg)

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
    # "I read them all, they're right" (values untouched, visual only).
    # Lives apart from OK/Cancel: it reviews, they decide.
    confirm_all = QPushButton("Confirm all")
    confirm_all.setToolTip("mark every amber cell as checked")

    def _confirm_all() -> None:
        # empty cells and error cells stay flagged — there is nothing
        # there to confirm, and blessing an invalid value is corruption
        blocked = _blocking_cells()
        for row_i in range(table.rowCount()):
            for col_i in range(table.columnCount()):
                item = table.item(row_i, col_i)
                if (
                    item is not None
                    and item.text().strip()
                    and (row_i, col_i) not in blocked
                ):
                    item.setBackground(clear_bg)
        _paint_errors()

    confirm_all.clicked.connect(_confirm_all)

    error_label = QLabel()
    error_label.setVisible(False)

    def _on_ok() -> None:
        # the corruption gate: garbage values never leave this dialog —
        # OK refuses while any cell holds an impossible value
        problems = _table_problems(table, vocab)
        if problems:
            _paint_errors()
            r, c, msg = problems[0]
            more = f" (+{len(problems) - 1} more)" if len(problems) > 1 else ""
            error_label.setText(f"⚠ row {r + 1}: {msg}{more} — fix or clear the cell")
            error_label.setVisible(True)
            return
        _apply_edits(screen, table, vocab, station_text=station_box.currentText())
        # station is a push prerequisite: push_screen refuses without it,
        # and an exception inside a Qt slot ABORTS the process — gate it
        # here with the same error language as invalid cells
        if vocab is not None and screen.station.value is None:
            error_label.setText("⚠ station unresolved — pick it from the list")
            error_label.setVisible(True)
            return
        try:
            on_submit(screen)
        except Exception as e:  # push failed: show it, keep the dialog
            error_label.setText(f"⚠ push failed: {str(e)[:160]}")
            error_label.setVisible(True)
            return
        dialog.accept()

    buttons.accepted.connect(_on_ok)
    buttons.rejected.connect(dialog.reject)
    # Enter belongs to the table's cell editor, NOT the OK button —
    # auto-default made a stray Return dispatch the push mid-edit.
    # Explicit click or Ctrl+Enter submits.
    for b in (*buttons.buttons(), confirm_all):
        b.setAutoDefault(False)
        b.setDefault(False)
    QShortcut(QKeySequence("Ctrl+Return"), dialog, activated=buttons.accepted.emit)
    layout.addWidget(error_label)
    bottom = QHBoxLayout()
    bottom.addWidget(confirm_all)
    bottom.addStretch(1)
    bottom.addWidget(buttons)
    layout.addLayout(bottom)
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
