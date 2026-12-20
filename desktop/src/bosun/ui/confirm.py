"""Confirm/correct dialog: the human is the last validation layer.

Shows the parsed refinery orders as editable cells; anything below 0.9
confidence (or not OK/SNAPPED) is highlighted. Submit pushes to the
shared DB. GUI imports stay inside functions (headless-importable)."""

from __future__ import annotations

from bosun.extract.models import FieldStatus, RefineryScreen
from bosun.extract.validate import arithmetic_holds, match_material, match_station
from bosun.logbook.places import note as place_note
from bosun.ui.geometry import Geometry, load_geometry, save_geometry
from bosun.ui.plaintext import plain_label, plain_tip
from bosun.vocab import Vocab

UNCERTAIN = 0.9

# ---- provenance (feature 041): every cell says who read it ---------------


def _show(value, name_of: dict | None) -> str:
    if value is None:
        return "—"
    if name_of and isinstance(value, str):
        return name_of.get(value, value)
    return str(value)


def provenance_text(field, name_of: dict | None = None) -> str:
    """Tooltip for one cell from Field.source / conf / alt."""
    src = field.source or "ocr"
    conf = f"{field.conf:.2f}"
    if src == "user":
        return "edited by you"
    if src == "agreed":
        return f"OCR and helper agree · {conf}"
    if src == "ocr≠helper" and field.alt is not None:
        shown_by = "helper" if field.alt[1] != "helper" else "OCR"
        other_by = "OCR" if field.alt[1] != "helper" else "helper"
        return (f"{shown_by} read {_show(field.value, name_of)}, "
                f"{other_by} read {_show(field.alt[0], name_of)} — "
                "right-click or Ctrl+Space to use the other reading")
    if src.startswith("tiebreak→") and field.alt is not None:
        winner = src.split("→", 1)[1]
        return (f"readers disagreed; a zoomed re-read sided with {winner}: "
                f"{_show(field.value, name_of)} (other: {_show(field.alt[0], name_of)}) — "
                "right-click or Ctrl+Space to swap")
    if src == "helper-only":
        return "only the helper saw this row — OCR found nothing here"
    if src == "ocr-only":
        return "only OCR saw this row — the helper did not"
    if src.startswith("ocr-only:"):
        return f"OCR only ({src.split(':', 1)[1]}) · the helper read nothing in this cell"
    if src == "helper":
        return f"read by the helper · OCR had nothing · {conf}"
    if src == "derived":
        return "derived: a completed order has to-do 0 and done = yield"
    return f"{src} · {conf}"


def _uncertain(field) -> bool:
    return field.conf < UNCERTAIN or field.status not in (
        FieldStatus.OK, FieldStatus.SNAPPED, FieldStatus.REPAIRED
    )


def yield_evidence(row, completed: bool) -> tuple[bool, str]:
    """The hidden pair — to do and done — as evidence on the yield cell.
    They are read, merged, validated and pushed, but never shown: only
    quality and yield are confirmed, and knowing two of the three fixes
    the third. Any doubt about the pair is doubt about the yield, so it
    colours the yield cell and explains itself in its tooltip."""
    if completed:
        return True, "completed order: done = yield"
    t, d, y = row.todo_cscu, row.done_cscu, row.yield_cscu
    if t.value is None or d.value is None:
        return False, "to do / done unreadable — yield unverified by arithmetic"
    total = t.value + d.value
    if y.value is None:
        return False, f"to do {t.value} + done {d.value} = {total}; yield unread"
    if not arithmetic_holds(t.value, d.value, y.value):
        return False, f"to do {t.value} + done {d.value} ≠ yield {y.value}"
    doubtful = [name for name, f in (("to do", t), ("done", d)) if _uncertain(f)]
    if doubtful:
        who = " and ".join(doubtful)
        return False, (f"to do {t.value} + done {d.value} = yield ✓, but {who} "
                       f"{'is' if len(doubtful) == 1 else 'are'} disputed: "
                       + "; ".join(provenance_text(f) for _, f in
                                   (("to do", t), ("done", d)) if _uncertain(f)))
    return True, f"to do {t.value} + done {d.value} = yield {y.value} ✓"


def swap_alt(field, name_of: dict | None = None) -> str | None:
    """Swap the shown value with the other reader's; returns the new
    cell text (None when there is nothing to swap)."""
    if field.alt is None:
        return None
    other_value, other_src = field.alt
    shown_src = "helper" if other_src != "helper" else "ocr"
    field.alt = (field.value, shown_src)
    field.value = other_value
    field.raw = str(other_value) if other_value is not None else ""
    return _show(other_value, name_of)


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
        t = text(r, 3)
        if t and not t.isdigit():
            problems.append((r, 3, "must be a whole number"))
    return problems


def show_confirm_dialog(screen: RefineryScreen, on_submit, vocab: Vocab | None = None,
                        header: str | None = None) -> bool:
    """Returns True when the user submitted, False when dismissed —
    the scan log (feature 009) records which. ``header`` is the
    provenance line (feature 041): who read this capture."""
    from PyQt6.QtCore import Qt, QTimer
    from PyQt6.QtGui import QColor, QFont, QKeySequence, QPen, QShortcut
    from PyQt6.QtWidgets import (
        QAbstractItemDelegate,
        QComboBox,
        QDialog,
        QDialogButtonBox,
        QHBoxLayout,
        QLabel,
        QMenu,
        QPushButton,
        QStyledItemDelegate,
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
    # 057: a station taken from the logbook says so, and says when the
    # banner on the screen read another one
    # what was read off a screen (or sent back by the helper) is shown
    # as written, never rendered as markup: plain_label / plain_tip
    station_note = plain_label(QLabel(place_note(screen.station)))
    station_note.setVisible(bool(station_note.text()))
    station_row.addWidget(station_note)
    known_upper = {n.upper() for n in station_names}
    station_box.currentTextChanged.connect(lambda _t: station_note.setVisible(False))
    station_box.currentTextChanged.connect(
        lambda t: station_warn.setVisible(t.strip().upper() not in known_upper)
    )
    layout.addLayout(station_row)
    if header:
        header_label = plain_label(QLabel(header))
        from bosun.ui.muted import muted_style

        header_label.setStyleSheet(muted_style())
        layout.addWidget(header_label)

    rows = [
        (panel, row)
        for panel in screen.panels
        for row in panel.rows
    ]
    # the two confirmed numbers only: to do / done stay hidden and
    # argue through the yield cell's colour (yield_evidence)
    table = QTableWidget(len(rows), 4)
    table.setHorizontalHeaderLabels(["Order", "Material", "Quality", "Yield cSCU"])
    # design language: amber = low-confidence read (verify me),
    # red = confirmed error (invalid value, or empty mandatory cell)
    caution_bg = QColor(224, 186, 64, 85)
    error_bg = QColor(214, 60, 46, 130)
    clear_bg = QColor(0, 0, 0, 0)
    # confidently resolved materials show their canonical name, not the
    # raw OCR text ("TIN." reads as TIN once matched)
    name_of = {uuid: name for name, uuid in vocab.materials.items()} if vocab else {}
    field_at: dict[tuple[int, int], object] = {}
    # where each order starts in the flat table: the separator line and
    # the bold order number let the eye find an order's edge without
    # reading the first column
    spans, r0 = [], 0
    for p in screen.panels:
        spans.append((r0, len(p.rows)))
        r0 += len(p.rows)
    order_starts = {s for s, n in spans if n > 0}
    bold = QFont()
    bold.setBold(True)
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
        ]
        evidence_ok, evidence = yield_evidence(row, panel.completed)
        for c, (text, field) in enumerate(cells):
            item = QTableWidgetItem(text)
            flagged = _uncertain(field) or (c == 3 and not evidence_ok)
            if flagged:
                item.setBackground(caution_bg)
            tip = provenance_text(field, name_of)
            if c == 3:
                tip += "\n" + evidence
            item.setToolTip(plain_tip(tip))
            if c == 0 and r in order_starts:
                item.setFont(bold)
            table.setItem(r, c, item)
            field_at[(r, c)] = field

    class OrderEdges(QStyledItemDelegate):
        """A rule above the first row of every order after the first —
        in the theme's accent (the station combo's and OK's border),
        never the amber of the caution marker: structure, not a warning."""

        def paint(self, painter, option, index):  # noqa: N802 (Qt API)
            super().paint(painter, option, index)
            if index.row() in order_starts and index.row() > 0:
                painter.save()
                accent = QColor(option.palette.highlight().color())
                accent.setAlpha(190)
                pen = QPen(accent)
                pen.setWidth(2)
                painter.setPen(pen)
                # one pixel down: a 2 px pen centred on the top edge spills
                # into the row above, which repaints over it on hover and
                # leaves a 1 px rule — keep both pixels inside this cell
                rect = option.rect
                painter.drawLine(rect.left(), rect.top() + 1, rect.right(), rect.top() + 1)
                painter.restore()

    table.setItemDelegate(OrderEdges(table))
    # four columns now: let them share the width instead of leaving a
    # blank half-table to the right
    table.horizontalHeader().setStretchLastSection(True)
    layout.addWidget(table)

    # "use the other reading": the merge kept the losing reader's value
    # in Field.alt — one swap puts it in the cell (still amber: the
    # human has not confirmed it yet, only chosen it)
    def _swap_current() -> None:
        item = table.currentItem()
        if item is None:
            return
        f = field_at.get((item.row(), item.column()))
        if f is None:
            return
        new_text = swap_alt(f, name_of)
        if new_text is None:
            return
        table.blockSignals(True)
        item.setText(new_text)
        item.setToolTip(plain_tip(provenance_text(f, name_of)))
        item.setBackground(caution_bg)
        table.blockSignals(False)

    def _context_menu(pos) -> None:
        item = table.itemAt(pos)
        if item is None:
            return
        table.setCurrentItem(item)
        f = field_at.get((item.row(), item.column()))
        if f is None or f.alt is None:
            return
        menu = QMenu(table)
        act = menu.addAction(f"Use other reading: {_show(f.alt[0], name_of)}")
        act.triggered.connect(_swap_current)
        menu.exec(table.viewport().mapToGlobal(pos))

    table.setContextMenuPolicy(Qt.ContextMenuPolicy.CustomContextMenu)
    table.customContextMenuRequested.connect(_context_menu)
    QShortcut(QKeySequence("Ctrl+Space"), table, activated=_swap_current,
              context=Qt.ShortcutContext.WidgetShortcut)
    # the legend wears the cells' own colours (rich text; nbsp as padding
    # since Qt's span styling has no padding)
    def swatch(word: str, color: QColor) -> str:
        c = color
        return (f'<span style="background-color: rgba({c.red()},{c.green()},{c.blue()},'
                f'{c.alpha() / 255:.2f});">&nbsp;{word}&nbsp;</span>')

    hint = QLabel(
        f"{swatch('amber', caution_bg)} = low-confidence read — correct it, or "
        f"Enter/Confirm all to accept as-is &nbsp;·&nbsp; {swatch('red', error_bg)} = "
        "invalid or missing, fix before OK &nbsp;·&nbsp; hover a yield for its "
        "to-do + done arithmetic"
    )
    hint.setTextFormat(Qt.TextFormat.RichText)
    layout.addWidget(hint)

    # an unnumbered order is SKIPPED on push — say so up front instead
    # of leaving a quiet payload line in the scan log after the fact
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

    error_label = plain_label(QLabel())  # carries a server's error text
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
    # the size (and spot) the user last left it in wins over the default;
    # a remembered position is used only while it still lands on a screen
    remembered = load_geometry("confirm")
    if remembered:
        dialog.resize(remembered.width, remembered.height)
    else:
        dialog.resize(760, 520)
    if remembered and remembered.x is not None and remembered.y is not None:
        from PyQt6.QtCore import QPoint, QRect
        from PyQt6.QtGui import QGuiApplication

        target = QRect(QPoint(remembered.x, remembered.y), dialog.size())
        if any(s.availableGeometry().intersects(target) for s in QGuiApplication.screens()):
            dialog.move(remembered.x, remembered.y)

    def _remember() -> None:
        g = dialog.geometry()
        # position = the FRAME's corner, which is what move() restores;
        # geometry()'s x/y is the client area, a title bar lower — saved
        # that way the window crept down on every open
        at = dialog.pos()
        save_geometry("confirm", Geometry(g.width(), g.height(), at.x(), at.y()))

    dialog.finished.connect(lambda _code: _remember())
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
            for col, f in ((2, row.quality), (3, row.yield_cscu)):
                edited = val(r, col)
                if edited is not None and edited != f.value:
                    f.value = edited
                    f.source = "user"
                    f.conf = 1.0
                    f.status = FieldStatus.OK
            r += 1
