"""The box-scan confirm dialog (042), in `ui/confirm.py`'s idiom: the
human is the last validation layer. A location cell with a picker
(the kiosk does not name it: the remembered last pick is amber "last
used", a header read is plain, none is red and Confirm is disabled),
then one row per scanned (material, quality) pair — Before · Scanned
· Δ — expandable to its boxes (count × capacity · fill), every cell
amber when a reader was unsure, red when the value cannot be pushed.
Confirm replaces exactly the scanned pairs at the location; Cancel
writes nothing. GUI imports stay inside the dialog function so the
rules test headless."""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.extract.boxes.pipeline import coverage_warnings
from bosun.extract.boxes.vocab import (
    CAPACITIES_SCU,
    CAPACITY_CHOICES,
    cap_text,
    snap_capacity,
)
from bosun.extract.models import Field, FieldStatus
from bosun.extract.validate import match_material, match_station, parse_float, snap_quality
from bosun.logbook.places import note as place_note
from bosun.sync.boxes import (
    Before,
    BeforeBox,
    DiffRow,
    MissingRow,
    Pair,
    box_total,
    diff,
    missing_rows,
    scanned_pairs,
)
from bosun.ui.confirm import _uncertain, provenance_text, swap_alt
from bosun.ui.geometry import Geometry, load_geometry, save_geometry
from bosun.ui.plaintext import plain_label, plain_tip
from bosun.vocab import Vocab

FILL_TOL = 0.0005


# ---- rules (headless) ---------------------------------------------------------


def fmt_qty(v: float | None) -> str:
    if v is None:
        return "—"
    return f"{v:.3f}".rstrip("0").rstrip(".") if v != int(v) else str(int(v))


def describe_box(b: BoxRead) -> str:
    """'3 × 4 SCU · full' / '1 × 1 SCU · 0.722' / '? × ? SCU · ?'."""
    cap = b.capacity.value
    fill = b.fill.value
    if b.pieces:
        if b.count.value is None:
            return "? pieces"
        return f"{b.count.value} piece{'s' if b.count.value != 1 else ''}"
    count = b.count.value or 1
    cap_s = f"{cap_text(cap)} SCU"
    if fill is None:
        fill_s = "?"
    elif cap is not None and abs(float(fill) - cap) <= FILL_TOL:
        fill_s = "full"
    else:
        fill_s = fmt_qty(float(fill))
    return f"{count} × {cap_s} · {fill_s}"


def box_problem(b: BoxRead) -> str | None:
    """Why this box cannot be pushed, or None."""
    if b.material.value is None:
        return "material unresolved"
    if b.quality.value is None:
        return "quality unread"
    if b.pieces:
        if b.count.value is None or b.count.value <= 0:
            return "count must be a positive whole number"
        return None
    if b.capacity.value is None or b.capacity.value not in CAPACITIES_SCU:
        return f"{b.capacity.raw or '?'} is not a box size ({CAPACITY_CHOICES})"
    if b.fill.value is None:
        return "fill unread"
    if float(b.fill.value) <= 0:
        return "fill must be positive"
    if float(b.fill.value) > b.capacity.value + FILL_TOL:
        return f"fill {fmt_qty(float(b.fill.value))} exceeds a {cap_text(b.capacity.value)} SCU box"
    if b.count.value is None or b.count.value <= 0:
        return "count must be a positive whole number"
    return None


def screen_problems(screen: BoxScreen) -> list[tuple[int, str]]:
    """(box index, message) for every box that must not reach the push."""
    return [(i, p) for i, b in enumerate(screen.boxes) if (p := box_problem(b))]


@dataclass(frozen=True)
class LocationState:
    kind: str  # "header" | "remembered" | "user" | "none"
    text: str  # the cell's text
    note: str  # the label beside it
    level: str  # "ok" | "caution" | "error"


def location_state(screen: BoxScreen, vocab: Vocab | None) -> LocationState:
    loc = screen.location
    name = None
    if loc is not None and vocab is not None:
        name = next((n for n, u in vocab.stations.items() if u == loc.value), None)
    if loc is None or loc.value is None:
        return LocationState("none", loc.raw if loc else "",
                             "⚠ pick the location — the kiosk does not name it", "error")
    source = screen.location_source
    if source == "remembered":
        return LocationState("remembered", name or loc.raw,
                             "last used — check it is where you are", "caution")
    if source == "logbook":
        return LocationState("logbook", name or loc.raw, place_note(loc),
                             "caution" if loc.alt is not None else "ok")
    if source == "header":
        return LocationState("header", name or loc.raw, "read from the kiosk header", "ok")
    return LocationState(source or "user", name or loc.raw, "", "ok")


def apply_location(screen: BoxScreen, text: str, vocab: Vocab | None) -> None:
    """An exact pick from the combo is authoritative; free text gets a
    fuzzy pass. The screen's location becomes the user's."""
    t = text.strip()
    if vocab is None:
        return
    if screen.location is None:
        screen.location = Field(None, "", 0.0, FieldStatus.MISSING, "user")
    f = screen.location
    canonical = {n.upper(): n for n in vocab.stations}
    if t.upper() in canonical:
        name = canonical[t.upper()]
        changed = vocab.stations[name] != f.value
        f.raw, f.value, f.status, f.conf = name, vocab.stations[name], FieldStatus.OK, 1.0
        if changed or screen.location_source not in ("header", "logbook"):
            f.source = "user"
            screen.location_source = "user"
        return
    if not t:
        f.raw, f.value, f.status, f.conf, f.source = "", None, FieldStatus.MISSING, 0.0, "user"
        screen.location_source = "none"
        return
    if t != f.raw.strip() or f.value is None:
        f.raw, f.value, f.source = t, None, "user"
        match_station(f, vocab)
        screen.location_source = "user" if f.value else "none"


def apply_box_edit(b: BoxRead, column: str, text: str, vocab: Vocab | None = None) -> str | None:
    """One edited cell of a box row → the read. Returns a problem
    message when the text is unusable (the field is left as it was)."""
    t = text.strip()
    if column == "material":
        if vocab is None or not t:
            return "material unresolved"
        if t != b.material.raw:
            b.material.raw, b.material.value, b.material.source = t, None, "user"
            # no quality hint: the joint inference would bless junk whose
            # near-tie happens to share the quality's tier; the human NAMED it
            match_material(b.material, vocab, None)
            # a typed name must match outright: a fuzzy near-miss is not a pick
            if b.material.status not in (FieldStatus.OK, FieldStatus.SNAPPED):
                b.material.value, b.material.status = None, FieldStatus.UNMATCHED
        return None if b.material.value else f"{t!r} is not a material"
    if column == "quality":
        if not t.isdigit():
            return "quality must be a number"
        q = int(t)
        if q != b.quality.value:
            b.quality = Field(q, t, 1.0, FieldStatus.OK, "user")
            if vocab is not None and b.material.value:
                b.quality = snap_quality(b.quality, vocab.tiers.get(b.material.value, ()))
                b.quality.source = "user"
        return None
    if column == "capacity":
        cap = snap_capacity(parse_float(t)) if t else None
        if cap is None:
            return f"{t or '?'} is not a box size ({CAPACITY_CHOICES})"
        if cap != b.capacity.value:
            b.capacity = Field(cap, t, 1.0, FieldStatus.OK, "user")
        return None
    if column == "fill":
        if t.lower() == "full" and b.capacity.value is not None:
            v = float(b.capacity.value)
        else:
            v = parse_float(t.replace(",", ".")) if t else None
        if v is None or v <= 0:
            return "fill must be a positive number of SCU"
        v = round(v, 3)
        if v != b.fill.value:
            b.fill = Field(v, t, 1.0, FieldStatus.OK, "user")
        return None
    if column == "count":
        if not t.isdigit() or int(t) <= 0:
            return "count must be a positive whole number"
        if int(t) != b.count.value:
            b.count = Field(int(t), t, 1.0, FieldStatus.OK, "user")
        return None
    return None


def pair_total(boxes: list[BoxRead]) -> float:
    return box_total(boxes)


def drop_box(screen: BoxScreen, b: BoxRead) -> bool:
    """Take one box out of the scan (a tile read twice, a tooltip that
    was not a box): the pair it sat under shrinks by it, or goes when it
    was the last. A pair that leaves the scan this way while its ore is
    still in it becomes one the scan did not see, and is listed with the
    others Confirm can delete. Returns whether the box was in the scan."""
    for i, x in enumerate(screen.boxes):
        if x is b:
            del screen.boxes[i]
            return True
    return False


def live_coverage(screen: BoxScreen) -> list[str]:
    """The tile-count warnings for the boxes AS THEY STAND — recomputed
    after an edit, so a pair whose boxes were fixed to the right quality
    stops carrying a stale '0 of 2 tiles' (field, 2026-11-14)."""
    resolved = [b for b in screen.boxes if b.material.value is not None
                and b.quality.value is not None]
    return coverage_warnings(resolved, screen.tiles_per_quality)


_COVERAGE_LINE = re.compile(
    r"^(\d+ of \d+ tiles? of q\d+ hovered|\d+ boxes hovered, \d+ tiles? of q\d+"
    r"|q\d+ hovered, no tile label read)$"
)


def refresh_warnings(screen: BoxScreen) -> list[str]:
    """The screen's warnings with the coverage lines replaced by live
    ones; the screen keeps the result (what gets retained on confirm)."""
    kept = [w for w in screen.warnings if not _COVERAGE_LINE.match(w)]
    screen.warnings[:] = kept + live_coverage(screen)
    return screen.warnings


def coverage_note(screen: BoxScreen, quality: int) -> str | None:
    """The live tile-count warning that concerns this quality, if any."""
    pattern = re.compile(rf"\bq{quality}\b")
    return next((w for w in live_coverage(screen) if pattern.search(w)), None)


# ---- the dialog -----------------------------------------------------------------


def regroup_rows(rows: Sequence[DiffRow], missing: Sequence[MissingRow],
                 screen: BoxScreen) -> list[DiffRow]:
    """The pair rows again after the user edited a box's material or
    quality: boxes regrouped by their current (material, quality), the
    Before of each pair taken from the rows the dialog opened with or
    from the 'not in the scan' list (both fetched for this location),
    unknown for a pair neither knew. (Field, 2026-11-14: a box fixed
    from q968 to q896 stayed under a q968 row with a q896 child, and
    both rows' deltas lied.)"""
    known: dict[tuple[str, int], tuple[float | None, list[BeforeBox]]] = {
        (r.material, r.quality): (r.before, list(r.before_boxes)) for r in rows}
    for m in missing:
        known.setdefault((m.material, m.quality), (m.quantity, list(m.boxes)))
    out = []
    for pair, boxes in scanned_pairs(screen).items():
        b = known.get(pair)
        out.append(DiffRow(pair[0], pair[1], b[0] if b else None, box_total(boxes), boxes,
                           list(b[1]) if b else []))
    return out


Known = dict[tuple[str, int], tuple[float, list[BeforeBox]]]


def known_befores(rows: Sequence[DiffRow], missing: Sequence[MissingRow]) -> Known:
    """What the ledger holds at the location, as the dialog was told:
    the scanned pairs that had a Before, and the 'not in the scan'
    ones. Kept for the whole review, so a pair can leave the scan and
    come back without losing it."""
    known: Known = {(r.material, r.quality): (r.before, list(r.before_boxes))
                    for r in rows if r.before is not None}
    for m in missing:
        known.setdefault((m.material, m.quality), (m.quantity, list(m.boxes)))
    return known


def pairs_now(known: Known, screen: BoxScreen) -> tuple[list[DiffRow], list[MissingRow]]:
    """The review's two lists for the scan AS IT STANDS: a row per
    scanned pair, and the held pairs of the scanned ores that the scan
    does not hold — the same rule as when the dialog opened, so a pair
    whose only box was dropped from the scan is offered for deletion
    like any other the kiosk did not show (field, 2026-12-15: q330
    scanned by mistake and removed was not offered)."""
    scanned = scanned_pairs(screen)
    rows = []
    for pair, boxes in scanned.items():
        b = known.get(pair)
        rows.append(DiffRow(pair[0], pair[1], b[0] if b else None, box_total(boxes), boxes,
                            list(b[1]) if b else []))
    materials = {m for m, _q in scanned}
    missing = [MissingRow(m, q, quantity, list(boxes))
               for (m, q), (quantity, boxes) in known.items()
               if m in materials and (m, q) not in scanned]
    return rows, missing


FetchBefore = Callable[[str], "dict[Pair, Before] | None"]


def refetch_pairs(fetch: FetchBefore, screen: BoxScreen,
                  location_uuid: str) -> tuple[list[DiffRow], list[MissingRow], bool]:
    """The ledger's side of the diff for ANOTHER location: (rows,
    missing, known). The user moved the review to a place the sweep was
    not read against, so its Before column and its 'not in the scan'
    list are fetched afresh — a deletion proposed for the first guess
    never carries over (field, 2026-11-23: a scan guessed Ruin, the
    user picked Lorville, Ruin's deletion stayed ticked). Unreachable:
    every Before unknown, nothing to delete, known False."""
    try:
        before = fetch(location_uuid)
    except Exception:
        return diff(None, screen), [], False
    return diff(before, screen), missing_rows(before, screen), True


def recheck_pairs(fetch: FetchBefore, screen: BoxScreen,
                  location_uuid: str) -> tuple[list[DiffRow], list[MissingRow], bool]:
    """Check again (075): the same place's ledger asked afresh, against
    the scan AS EDITED — the player collected an order or moved a box
    after the scan was read. Unlike a move to another place, a ledger
    that cannot be asked RAISES: the review then stays as it was, with
    the Before it already had."""
    before = fetch(location_uuid)
    return diff(before, screen), missing_rows(before, screen), True


def show_confirm_boxes_dialog(screen: BoxScreen, rows: list[DiffRow], on_submit,
                              vocab: Vocab | None = None, header: str | None = None,
                              before_known: bool = True,
                              missing: Sequence[MissingRow] = (),
                              fetch_before: FetchBefore | None = None,
                              on_recheck: Callable[[], None] | None = None) -> bool:
    """Returns True when the user confirmed (on_submit ran without
    raising), False when dismissed. `rows` is the diff for the location
    the sweep was read against and `missing` that location's pairs the
    scan did not see. A location change asks `fetch_before(uuid)` for
    that place's ledger and rebuilds both (cached per place); without
    it, the change blanks the Before column and disables the deletions,
    since both were fetched for the other place. `on_submit(screen,
    delete)` gets the ticked pairs."""
    from PyQt6.QtCore import Qt, QTimer
    from PyQt6.QtGui import QColor, QFont, QKeySequence, QShortcut
    from PyQt6.QtWidgets import (
        QCheckBox,
        QComboBox,
        QDialog,
        QDialogButtonBox,
        QHBoxLayout,
        QLabel,
        QMenu,
        QPushButton,
        QTreeWidget,
        QTreeWidgetItem,
        QVBoxLayout,
    )

    dialog = QDialog()
    dialog.setWindowTitle(f"Bosun — box scan ({screen.extractor})")
    dialog.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, True)
    layout = QVBoxLayout(dialog)

    caution_bg = QColor(224, 186, 64, 85)
    error_bg = QColor(214, 60, 46, 130)
    clear_bg = QColor(0, 0, 0, 0)
    name_of = {uuid: name for name, uuid in vocab.materials.items()} if vocab else {}

    # ---- location row
    state = location_state(screen, vocab)
    loc_row = QHBoxLayout()
    loc_row.addWidget(QLabel("Location:"))
    loc_box = QComboBox()
    loc_box.setEditable(True)
    station_names = sorted(vocab.stations) if vocab else []
    loc_box.addItems(station_names)
    loc_box.setCurrentText(state.text)
    loc_row.addWidget(loc_box, 1)
    # read off a screen or sent back by the helper: shown as written
    loc_note = plain_label(QLabel(state.note))
    loc_row.addWidget(loc_note)
    layout.addLayout(loc_row)
    if header:
        header_label = plain_label(QLabel(header))
        from bosun.ui.muted import muted_style

        header_label.setStyleSheet(muted_style())
        layout.addWidget(header_label)

    def paint_location(level: str, note: str) -> None:
        colour = {"ok": "", "caution": "rgba(224,186,64,0.33)", "error": "rgba(214,60,46,0.5)"}
        loc_box.setStyleSheet(f"QComboBox {{ background: {colour[level]}; }}" if colour[level]
                              else "")
        loc_note.setText(note)

    paint_location(state.level, state.note)
    known_upper = {n.upper() for n in station_names}
    initial_text = state.text

    # ---- the table: pairs, expandable to boxes
    COLS = ["Material", "Quality", "Before", "Scanned", "Δ", "Boxes / count", "Capacity", "Fill"]
    tree = QTreeWidget()
    tree.setColumnCount(len(COLS))
    tree.setHeaderLabels(COLS)
    tree.setAllColumnsShowFocus(True)
    bold = QFont()
    bold.setBold(True)
    item_box: dict[int, tuple[BoxRead, QTreeWidgetItem]] = {}
    pair_items: list[tuple[DiffRow, QTreeWidgetItem]] = []
    editable = Qt.ItemFlag.ItemIsEditable

    def box_index(b: BoxRead) -> int:
        return next(i for i, x in enumerate(screen.boxes) if x is b)

    def populate(current: list[DiffRow]) -> None:
        """The pair rows (and their boxes) from scratch."""
        tree.clear()
        item_box.clear()
        pair_items.clear()
        for row in current:
            top = QTreeWidgetItem(tree)
            top.setFlags(top.flags() & ~editable)
            note = coverage_note(screen, row.quality)
            top.setText(0, name_of.get(row.material, row.material))
            top.setText(1, str(row.quality))
            top.setText(2, fmt_qty(row.before) if before_known else "?")
            top.setText(3, fmt_qty(row.scanned))
            top.setText(4, (f"{row.delta:+.3f}".rstrip("0").rstrip(".") if before_known else "?"))
            if row.boxes and all(b.pieces for b in row.boxes):
                if any(b.count.value is None for b in row.boxes):
                    top.setText(5, "? pieces")
                else:
                    n = sum(int(b.count.value) for b in row.boxes)
                    top.setText(5, f"{n} piece{'s' if n != 1 else ''}")
            else:
                top.setText(5, f"{len(row.boxes)} box{'es' if len(row.boxes) != 1 else ''}")
            for c in range(len(COLS)):
                top.setFont(c, bold)
            if note:
                top.setToolTip(0, plain_tip(note))
                for c in range(len(COLS)):
                    top.setBackground(c, caution_bg)
            if row.before_boxes:
                top.setToolTip(2, "before: " + ", ".join(
                    f"{b.count} × {cap_text(b.capacity)} SCU · {fmt_qty(b.fill)}"
                    for b in row.before_boxes))
            for b in row.boxes:
                child = QTreeWidgetItem(top)
                child.setFlags(child.flags() | editable)
                fields = [b.material, b.quality, None, None, None, b.count, b.capacity, b.fill]
                texts = [name_of.get(b.material.value, b.material.raw) if b.material.value
                         else b.material.raw,
                         str(b.quality.value) if b.quality.value is not None else b.quality.raw,
                         "", "", "",
                         str(b.count.value) if b.count.value is not None
                         else (b.count.raw or "?"),
                         "piece" if b.pieces
                         else cap_text(b.capacity.value) if b.capacity.value is not None
                         else b.capacity.raw,
                         "1" if b.pieces
                         else fmt_qty(float(b.fill.value)) if b.fill.value is not None
                         else b.fill.raw]
                for c, (text, f) in enumerate(zip(texts, fields, strict=True)):
                    child.setText(c, text)
                    if f is None:
                        continue
                    child.setToolTip(c, plain_tip(provenance_text(f, name_of)))
                    if _uncertain(f):
                        child.setBackground(c, caution_bg)
                item_box[id(child)] = (b, child)
            pair_items.append((row, top))
            top.setExpanded(bool(note) or any(box_problem(b) for b in row.boxes)
                            or any(_uncertain(f) for b in row.boxes
                                   for _n, f in b.fields() if _n != "count"))
        for c in range(len(COLS)):
            tree.resizeColumnToContents(c)

    populate(rows)
    layout.addWidget(tree, 3)

    # ---- the location's pairs the scan did not see (ticked = deleted)
    missing = list(missing)
    known = known_befores(rows, missing)
    gone_box = QCheckBox()
    gone_list = QTreeWidget()
    GONE_COLS = ["Material", "Quality", "Quantity", "Boxes"]
    gone_list.setColumnCount(len(GONE_COLS))
    gone_list.setHeaderLabels(GONE_COLS)
    gone_list.setRootIsDecorated(False)
    gone_items: list[tuple[MissingRow, QTreeWidgetItem]] = []
    gone_box.toggled.connect(gone_list.setEnabled)

    def fill_gone(current: list[MissingRow], keep: bool = False) -> None:
        """The 'not in the scan' list from scratch — at open, when the
        review moves to another location, and (`keep`: the ticks stay
        as the user left them) when an edit changes what the scan
        holds. Deleting is off until asked for: a deletion is easy to
        do later, a scan is not (owner, 2026-12-15); the pairs
        themselves start ticked, so one click takes them all."""
        unticked = {(m.material, m.quality) for m, it in gone_items
                    if it.checkState(0) != Qt.CheckState.Checked} if keep else set()
        wanted = keep and gone_box.isChecked()
        gone_list.clear()
        gone_items.clear()
        gone_box.setText(
            f"Delete inventory not in the scan — {len(current)} qualit"
            f"{'ies' if len(current) != 1 else 'y'} of the scanned ores held at this "
            "location that the kiosk did not show"
        )
        for m in current:
            it = QTreeWidgetItem(gone_list)
            it.setFlags((it.flags() | Qt.ItemFlag.ItemIsUserCheckable) & ~editable)
            it.setCheckState(0, Qt.CheckState.Unchecked if (m.material, m.quality) in unticked
                             else Qt.CheckState.Checked)
            it.setText(0, name_of.get(m.material, m.material))
            it.setText(1, str(m.quality))
            it.setText(2, fmt_qty(m.quantity))
            it.setText(3, ", ".join(f"{b.count} × {cap_text(b.capacity)} SCU · {fmt_qty(b.fill)}"
                                    for b in m.boxes) or "unboxed")
            gone_items.append((m, it))
        for c in range(len(GONE_COLS)):
            gone_list.resizeColumnToContents(c)
        gone_box.setChecked(wanted and bool(current))
        gone_box.setVisible(bool(current))
        gone_list.setVisible(bool(current))
        gone_list.setEnabled(gone_box.isChecked())

    fill_gone(missing)
    layout.addWidget(gone_box)
    layout.addWidget(gone_list, 1)

    def deletions() -> list[tuple[str, int]]:
        if not gone_box.isEnabled() or not gone_box.isChecked():
            return []
        return [(m.material, m.quality) for m, it in gone_items
                if not it.isHidden() and it.checkState(0) == Qt.CheckState.Checked]

    def regroup() -> None:
        """A box's material or quality changed, or a box was dropped: the
        pairs again, and the 'not in the scan' list with them — a pair
        the edit now covers drops off it, one the edit took out of the
        scan joins it."""
        rows[:], missing[:] = pairs_now(known, screen)
        populate(rows)
        paint_warnings()
        fill_gone(missing, keep=True)
        ok_btn.setEnabled(location_ok() and bool(rows))

    COL_FIELD = {0: "material", 1: "quality", 5: "count", 6: "capacity", 7: "fill"}

    def field_of(b: BoxRead, c: int):
        return getattr(b, COL_FIELD[c]) if c in COL_FIELD else None

    def refresh_pair(top: QTreeWidgetItem, row: DiffRow) -> None:
        total = pair_total(row.boxes)
        row.scanned = total
        top.setText(3, fmt_qty(total))
        if before_known and loc_box.currentText().strip() == initial_text.strip():
            top.setText(4, f"{row.delta:+.3f}".rstrip("0").rstrip("."))

    def paint_errors() -> None:
        for b, child in item_box.values():
            msg = box_problem(b)
            for c, name in COL_FIELD.items():
                f = getattr(b, name)
                if msg and _column_blames(msg, name):
                    child.setBackground(c, error_bg)
                elif f.source == "user" or not _uncertain(f):
                    child.setBackground(c, clear_bg)
                else:
                    child.setBackground(c, caution_bg)

    paint_errors()
    error_label = plain_label(QLabel())  # carries a server's error text
    error_label.setVisible(False)

    def on_item_changed(item: QTreeWidgetItem, column: int) -> None:
        entry = item_box.get(id(item))
        if entry is None or column not in COL_FIELD:
            return
        b, _ = entry
        tree.blockSignals(True)
        problem = apply_box_edit(b, COL_FIELD[column], item.text(column), vocab)
        f = field_of(b, column)
        if problem:
            item.setBackground(column, error_bg)
            item.setToolTip(column, plain_tip(problem))
        else:
            item.setBackground(column, clear_bg)
            item.setToolTip(column,
                            plain_tip(provenance_text(f, name_of)) if f is not None else "")
            if column == 0 and b.material.value:
                item.setText(0, name_of.get(b.material.value, b.material.raw))
        parent = item.parent()
        row = next((r for r, t in pair_items if t is parent), None)
        if row is not None:
            refresh_pair(parent, row)
        if column in (0, 1) and not problem:
            regroup()
        paint_errors()
        error_label.setVisible(False)
        tree.blockSignals(False)

    tree.itemChanged.connect(on_item_changed)

    # the other reader's value, one swap away (041)
    def swap_current() -> None:
        item = tree.currentItem()
        c = tree.currentColumn()
        entry = item_box.get(id(item)) if item is not None else None
        if entry is None or c not in COL_FIELD:
            return
        b, _ = entry
        f = field_of(b, c)
        new_text = swap_alt(f, name_of) if f is not None else None
        if new_text is None:
            return
        tree.blockSignals(True)
        item.setText(c, new_text)
        item.setToolTip(c, plain_tip(provenance_text(f, name_of)))
        item.setBackground(c, caution_bg)
        parent = item.parent()
        row = next((r for r, t in pair_items if t is parent), None)
        if row is not None:
            refresh_pair(parent, row)
        if c in (0, 1):
            regroup()
        tree.blockSignals(False)

    # a box that should not be in the scan (a tile read twice, a tooltip
    # that was no box): out, pairs regrouped (field, 2026-11-19 — a
    # doubled q947 box forced the whole scan to be redone)
    def drop_current() -> None:
        item = tree.currentItem()
        entry = item_box.get(id(item)) if item is not None else None
        if entry is None:
            return
        tree.blockSignals(True)
        drop_box(screen, entry[0])
        regroup()
        paint_errors()
        error_label.setVisible(False)
        tree.blockSignals(False)

    def context_menu(pos) -> None:
        item = tree.itemAt(pos)
        if item is None:
            return
        tree.setCurrentItem(item)
        c = tree.columnAt(pos.x())
        entry = item_box.get(id(item))
        if entry is None:
            return
        f = field_of(entry[0], c) if c in COL_FIELD else None
        menu = QMenu(tree)
        if f is not None and f.alt is not None:
            shown = name_of.get(f.alt[0], f.alt[0]) if isinstance(f.alt[0], str) else f.alt[0]
            menu.addAction(f"Use other reading: {shown}").triggered.connect(swap_current)
        menu.addAction("Drop this box from the scan").triggered.connect(drop_current)
        menu.exec(tree.viewport().mapToGlobal(pos))

    tree.setContextMenuPolicy(Qt.ContextMenuPolicy.CustomContextMenu)
    tree.customContextMenuRequested.connect(context_menu)
    QShortcut(QKeySequence("Ctrl+Space"), tree, activated=swap_current,
              context=Qt.ShortcutContext.WidgetShortcut)
    QShortcut(QKeySequence("Delete"), tree, activated=drop_current,
              context=Qt.ShortcutContext.WidgetShortcut)

    # ---- warnings + legend
    warn = plain_label(QLabel())
    warn.setWordWrap(True)
    layout.addWidget(warn)

    def paint_warnings() -> None:
        lines = refresh_warnings(screen)
        warn.setText("⚠ " + " · ".join(lines))
        warn.setVisible(bool(lines))

    paint_warnings()

    def swatch(word: str, color: QColor) -> str:
        c = color
        return (f'<span style="background-color: rgba({c.red()},{c.green()},{c.blue()},'
                f'{c.alpha() / 255:.2f});">&nbsp;{word}&nbsp;</span>')

    hint = QLabel(
        f"{swatch('amber', caution_bg)} = unsure read or a tile count that does not match — "
        f"check it &nbsp;·&nbsp; {swatch('red', error_bg)} = cannot be pushed, fix it "
        "&nbsp;·&nbsp; double-click a box cell to edit it (material, quality, count, "
        "capacity, fill) &nbsp;·&nbsp; Del or right-click drops a box from the scan "
        "&nbsp;·&nbsp; Confirm REPLACES these pairs at the location and DELETES the ticked "
        "pairs below; everything else there stays"
    )
    hint.setTextFormat(Qt.TextFormat.RichText)
    hint.setWordWrap(True)
    layout.addWidget(hint)
    layout.addWidget(error_label)

    buttons = QDialogButtonBox(
        QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel
    )
    ok_btn = buttons.button(QDialogButtonBox.StandardButton.Ok)
    ok_btn.setText("Confirm")

    def location_ok() -> bool:
        return loc_box.currentText().strip().upper() in known_upper

    # the ledger's side per location: the one the sweep was read
    # against seeds it; another pick fetches its own (once)
    canonical = {n.upper(): n for n in station_names}
    initial_uuid = screen.location.value if screen.location is not None else None
    ledger: dict[str, tuple[list[DiffRow], list[MissingRow], bool]] = {}
    if initial_uuid is not None:
        ledger[initial_uuid] = (list(rows), list(missing), before_known)

    def relocate(uuid: str, keep: bool = False) -> None:
        """The Before column and the deletions for the picked place
        (`keep`: the same place checked again, the ticks stay)."""
        nonlocal before_known
        if uuid not in ledger:
            loc_note.setText("asking the ledger …")
            loc_note.repaint()
            ledger[uuid] = refetch_pairs(fetch_before, screen, uuid)
        fresh_rows, fresh_missing, reached = ledger[uuid]
        before_known = reached
        known.clear()
        known.update(known_befores(fresh_rows, fresh_missing))
        rows[:], missing[:] = pairs_now(known, screen)
        fill_gone(missing, keep=keep)
        regroup()
        gone_box.setEnabled(True)
        if not reached:
            paint_location("caution", "ledger unreachable — Before unknown, nothing deleted")

    def current_uuid() -> str | None:
        if vocab is None or not location_ok():
            return None
        return vocab.stations.get(canonical[loc_box.currentText().strip().upper()])

    # 075: the same place asked again — an order collected or a box moved
    # after the scan was read no longer means scanning it all again
    recheck_btn = QPushButton("Check again")
    recheck_btn.setAutoDefault(False)
    recheck_btn.setToolTip("Ask what your account holds at this place again and "
                           "compare the scan, as you edited it, against that")
    recheck_btn.setVisible(fetch_before is not None)

    def check_again() -> None:
        uuid = current_uuid()
        if uuid is None:
            return
        recheck_btn.setEnabled(False)
        recheck_btn.setText("checking…")
        recheck_btn.repaint()
        try:
            ledger[uuid] = recheck_pairs(fetch_before, screen, uuid)
        except Exception as e:  # the review stays as it was
            paint_location("caution", f"not checked again: {str(e)[:80]} — review unchanged")
        else:
            relocate(uuid, keep=True)
            paint_location("ok", "checked again")
            if on_recheck is not None:
                on_recheck()
        finally:
            recheck_btn.setText("Check again")
            recheck_btn.setEnabled(current_uuid() is not None)

    recheck_btn.clicked.connect(check_again)
    recheck_btn.setEnabled(current_uuid() is not None)

    def on_location_text(t: str) -> None:
        if location_ok():
            same = t.strip() == initial_text.strip()
            paint_location(state.level if same else "ok",
                           state.note if same else "picked by you")
            uuid = vocab.stations.get(canonical[t.strip().upper()]) if vocab else None
            if fetch_before is not None and uuid is not None:
                relocate(uuid)
            else:
                gone_box.setEnabled(same)  # fetched for the other place
                if not same:
                    for _row, top in pair_items:
                        top.setText(2, "?")
                        top.setText(4, "?")
                elif before_known:
                    for row, top in pair_items:
                        top.setText(2, fmt_qty(row.before))
                        top.setText(4, f"{row.delta:+.3f}".rstrip("0").rstrip("."))
        else:
            paint_location("error", "⚠ pick the location from the list")
        ok_btn.setEnabled(location_ok() and bool(rows))
        recheck_btn.setEnabled(current_uuid() is not None)

    loc_box.currentTextChanged.connect(on_location_text)
    ok_btn.setEnabled(location_ok() and bool(rows))

    def on_ok() -> None:
        problems = screen_problems(screen)
        if problems:
            paint_errors()
            i, msg = problems[0]
            more = f" (+{len(problems) - 1} more)" if len(problems) > 1 else ""
            error_label.setText(f"⚠ box {i + 1}: {msg}{more} — fix it or cancel")
            error_label.setVisible(True)
            return
        apply_location(screen, loc_box.currentText(), vocab)
        if screen.location is None or screen.location.value is None:
            error_label.setText("⚠ location unresolved — pick it from the list")
            error_label.setVisible(True)
            return
        try:
            on_submit(screen, deletions())
        except Exception as e:  # push failed: show it, keep the dialog
            error_label.setText(f"⚠ push failed: {str(e)[:160]}")
            error_label.setVisible(True)
            return
        dialog.accept()

    buttons.accepted.connect(on_ok)
    buttons.rejected.connect(dialog.reject)
    for b in buttons.buttons():
        b.setAutoDefault(False)
        b.setDefault(False)
    QShortcut(QKeySequence("Ctrl+Return"), dialog, activated=buttons.accepted.emit)
    bottom = QHBoxLayout()
    bottom.addWidget(recheck_btn)
    bottom.addStretch(1)
    bottom.addWidget(buttons)
    layout.addLayout(bottom)

    remembered = load_geometry("boxes")
    if remembered:
        dialog.resize(remembered.width, remembered.height)
    else:
        dialog.resize(900, 520)
    if remembered and remembered.x is not None and remembered.y is not None:
        from PyQt6.QtCore import QPoint, QRect
        from PyQt6.QtGui import QGuiApplication

        target = QRect(QPoint(remembered.x, remembered.y), dialog.size())
        if any(s.availableGeometry().intersects(target) for s in QGuiApplication.screens()):
            dialog.move(remembered.x, remembered.y)

    def remember() -> None:
        g = dialog.geometry()
        # position = the FRAME's corner, which is what move() restores;
        # geometry()'s x/y is the client area, a title bar lower — saved
        # that way the window crept down on every open
        at = dialog.pos()
        save_geometry("boxes", Geometry(g.width(), g.height(), at.x(), at.y()))

    dialog.finished.connect(lambda _code: remember())
    QTimer.singleShot(0, lambda: (dialog.raise_(), dialog.activateWindow()))
    return dialog.exec() == QDialog.DialogCode.Accepted


def _column_blames(problem: str, column: str) -> bool:
    """Which cell a problem message points at."""
    p = problem.lower()
    if column == "material":
        return "material" in p
    if column == "quality":
        return "quality" in p
    if column == "capacity":
        return "box size" in p
    if column == "fill":
        return "fill" in p
    if column == "count":
        return "count" in p
    return False
