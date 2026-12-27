"""Merge two validated readings of one capture: OCR (owns the boxes)
and the helper. Pure code — models read, code judges, the user
confirms. The OCR screen is mutated in place and returned; the report
feeds the scan log and the dialog header.

Highlighting falls out of the existing confirm-dialog rule (conf < 0.9
or status not OK/SNAPPED/REPAIRED): agreement lifts a field to 0.96/OK,
disagreement pins it at LOW_CONF with the other reading in ``alt``.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    Quad,
    RefineryScreen,
    WorkOrderPanel,
)
from bosun.extract.validate import parse_time_s

UNCERTAIN = 0.9  # the dialog's threshold; kept in lockstep with ui/confirm.py
AGREED_CONF = 0.96
TIEBREAK_CONF = 0.85  # sides with one reader but stays below the threshold
ONE_SIDED_CONF = 0.8

AGREED = "agreed"
DISAGREE = "ocr≠helper"
OCR_ONLY = "ocr-only"
HELPER_ONLY = "helper-only"
REREAD = "reread≠ocr"  # a strip re-read filled a fused row the OCR digits dispute

Tiebreak = Callable[[Quad], str | None]
SplitFused = Callable[[Quad], list[str] | None]  # numbers in a zoomed row strip


@dataclass
class MergeReport:
    agreed: int = 0
    disagreed: int = 0
    one_sided: int = 0
    vetoed: list[str] = field(default_factory=list)  # OCR rows dropped (raw material text)
    ocr_only_rows: int = 0
    helper_only_rows: int = 0
    tiebreaks: list[tuple[str, str | None, str | None, str | None]] = field(
        default_factory=list
    )  # (what, ocr, helper, tiebreak)
    merged_splits: int = 0

    def summary(self) -> str:
        parts = [f"agreed {self.agreed}", f"disagreed {self.disagreed}"]
        if self.vetoed:
            parts.append(f"vetoed {len(self.vetoed)}")
        if self.helper_only_rows:
            parts.append(f"helper-only rows {self.helper_only_rows}")
        if self.ocr_only_rows:
            parts.append(f"ocr-only rows {self.ocr_only_rows}")
        if self.tiebreaks:
            parts.append(f"tiebreaks {len(self.tiebreaks)}")
        if self.merged_splits:
            parts.append(f"split {self.merged_splits}")
        return " / ".join(parts)


def merge(
    ocr: RefineryScreen,
    helper: RefineryScreen,
    tiebreak: Tiebreak | None = None,
    split_fused: SplitFused | None = None,
) -> tuple[RefineryScreen, MergeReport]:
    report = MergeReport()
    _merge_field(ocr.station, helper.station, report, "station")

    pairs = _pair_panels(ocr.panels, helper.panels)
    merged_panels: list[WorkOrderPanel] = []
    for op, hp in pairs:
        if op is None:
            merged_panels.append(_mark_panel(hp, HELPER_ONLY, report))
            continue
        if hp is None:
            _mark_panel(op, OCR_ONLY, report)
            merged_panels.append(op)
            continue
        _merge_field(op.order_no, hp.order_no, report, "order_no")
        _merge_field(op.total_yield_cscu, hp.total_yield_cscu, report, "total")
        # the helper's time stands in when OCR read none — or read one
        # that is no time at all, while the helper's is
        if not op.completed and hp.time_remaining_s.raw and (
            not op.time_remaining_s.raw
            or (parse_time_s(op.time_remaining_s.raw) is None
                and parse_time_s(hp.time_remaining_s.raw) is not None)
        ):
            op.time_remaining_s = hp.time_remaining_s
        op.completed = op.completed or hp.completed
        _merge_rows(op, hp, report, split_fused)
        merged_panels.append(op)
    ocr.panels = merged_panels

    if tiebreak is not None:
        _run_tiebreaks(ocr, tiebreak, report)
    ocr.extractor = "local-ocr+helper"
    ocr.warnings.extend(w for w in helper.warnings if w not in ocr.warnings)
    return ocr, report


# ---- panels --------------------------------------------------------------


def _pair_panels(
    ocr: list[WorkOrderPanel], helper: list[WorkOrderPanel]
) -> list[tuple[WorkOrderPanel | None, WorkOrderPanel | None]]:
    """By order number when both sides know it, else by position."""
    pairs: list[tuple[WorkOrderPanel | None, WorkOrderPanel | None]] = []
    used_h: set[int] = set()
    unpaired_o: list[int] = []
    for i, op in enumerate(ocr):
        j = next(
            (k for k, hp in enumerate(helper)
             if k not in used_h and op.order_no.value is not None
             and hp.order_no.value == op.order_no.value),
            None,
        )
        if j is None:
            unpaired_o.append(i)
            pairs.append((op, None))
        else:
            used_h.add(j)
            pairs.append((op, helper[j]))
    # positional fallback for what order numbers could not pair
    free_h = [k for k in range(len(helper)) if k not in used_h]
    for i in unpaired_o:
        if not free_h:
            break
        # prefer the helper panel at the same index, else the next free
        k = i if i in free_h else free_h[0]
        free_h.remove(k)
        used_h.add(k)
        pairs[i] = (ocr[i], helper[k])
    for k in range(len(helper)):
        if k not in used_h:
            pairs.append((None, helper[k]))
    return pairs


def _mark_panel(panel: WorkOrderPanel, source: str, report: MergeReport) -> WorkOrderPanel:
    for f in (panel.order_no, panel.total_yield_cscu, panel.time_remaining_s):
        if f.value is not None:
            f.conf = min(f.conf, ONE_SIDED_CONF)
            f.status = FieldStatus.LOW_CONF
            f.source = source
    for row in panel.rows:
        _mark_row(row, source)
    if source == HELPER_ONLY:
        report.helper_only_rows += len(panel.rows)
    else:
        report.ocr_only_rows += len(panel.rows)
    return panel


def _mark_row(row: MaterialRow, source: str) -> None:
    for f in (row.material, row.quality, row.yield_cscu, row.todo_cscu, row.done_cscu):
        if f.source == "derived":
            continue
        f.conf = min(f.conf, ONE_SIDED_CONF)
        f.status = FieldStatus.LOW_CONF
        f.source = source


# ---- rows ----------------------------------------------------------------


def _digits(raw: str) -> str:
    return re.sub(r"\D", "", raw or "")


def _is_merged_cell(row: MaterialRow) -> bool:
    # a completed row fuses to 3 + 2 digits at the least; a lone quality
    # never has five
    return (
        row.yield_cscu.value is None
        and row.todo_cscu.value is None
        and row.done_cscu.value is None
        and len(_digits(row.quality.raw)) >= 5
    )


ROW_FIELDS = ("quality", "yield_cscu", "todo_cscu", "done_cscu")


def _row_parts(row: MaterialRow, completed: bool) -> list[str] | None:
    vals = [row.quality.value, row.yield_cscu.value]
    if not completed:
        vals += [row.todo_cscu.value, row.done_cscu.value]
    if any(v is None for v in vals):
        return None
    return [str(v) for v in vals]


def _covered(fused: str, parts: list[str]) -> int | None:
    """How many leading cells the fused OCR digits corroborate: all of
    them when the strings are equal; all but a short tail when the
    fused string is a prefix (OCR fused the row but dropped the 1–2
    digit DONE column — both live fused rows of 2026-11-10 did this);
    None when the digits simply differ. Quality + yield at least."""
    concat = "".join(parts)
    if concat == fused:
        return len(parts)
    if not fused or not concat.startswith(fused) or len(concat) - len(fused) > 2:
        return None
    n = acc = 0
    for p in parts:
        if acc + len(p) > len(fused):
            break
        acc += len(p)
        n += 1
    return n if n >= 2 else None


def _merge_rows(
    op: WorkOrderPanel, hp: WorkOrderPanel, report: MergeReport,
    split_fused: SplitFused | None,
) -> None:
    h_free = list(range(len(hp.rows)))
    matched: dict[int, int] = {}  # ocr index -> helper index
    split_rows: set[int] = set()  # numeric cells already settled by a split

    def take(i: int, j: int) -> None:
        matched[i] = j
        h_free.remove(j)

    # pass 0: merged-cell rows — the helper row whose digits concatenate
    # to the fused OCR string is the split we need
    for i, orow in enumerate(op.rows):
        if not _is_merged_cell(orow):
            continue
        fused = _digits(orow.quality.raw)
        hit = None
        for j in h_free:
            parts = _row_parts(hp.rows[j], op.completed)
            covered = _covered(fused, parts) if parts else None
            if covered is not None:
                hit = (j, covered)
                break
        if hit is None:
            continue
        j, covered = hit
        _split_from_helper(orow, hp.rows[j], covered)
        report.merged_splits += 1
        split_rows.add(i)
        take(i, j)
    # pass 1: (material, quality), pass 2: material, pass 3: position
    for key in ("mq", "m", "pos"):
        for i, orow in enumerate(op.rows):
            if i in matched:
                continue
            j = _find_row(orow, hp.rows, h_free, key, i)
            if j is not None:
                take(i, j)

    kept: list[MaterialRow] = []
    for i, orow in enumerate(op.rows):
        j = matched.get(i)
        if j is None:
            if orow.material.value is None:
                report.vetoed.append(orow.material.raw)  # furniture, not a material
                continue
            _mark_row(orow, OCR_ONLY)
            report.ocr_only_rows += 1
            if split_fused is not None and _is_merged_cell(orow):
                _split_by_reread(orow, op.completed, split_fused, report)
            kept.append(orow)
            continue
        hrow = hp.rows[j]
        _merge_field(orow.material, hrow.material, report, "material")
        if i in split_rows:  # the split decided the cells; re-merging would bless a tail
            kept.append(orow)
            continue
        for name in ("quality", "yield_cscu", "todo_cscu", "done_cscu"):
            of, hf = getattr(orow, name), getattr(hrow, name)
            if of.source == "derived" and hf.source == "derived":
                continue  # completed panels: both derived from yield
            _merge_field(of, hf, report, name)
        kept.append(orow)
    for j in h_free:
        hrow = hp.rows[j]
        _mark_row(hrow, HELPER_ONLY)
        report.helper_only_rows += 1
        kept.append(hrow)
    op.rows = kept


def _find_row(
    orow: MaterialRow, hrows: list[MaterialRow], free: list[int], key: str, pos: int
) -> int | None:
    for j in free:
        hrow = hrows[j]
        if key == "mq":
            if (orow.material.value is not None
                    and orow.material.value == hrow.material.value
                    and orow.quality.value is not None
                    and orow.quality.value == hrow.quality.value):
                return j
        elif key == "m":
            if orow.material.value is not None and orow.material.value == hrow.material.value:
                return j
        elif key == "pos" and j == pos:
            return j
    return None


def _split_from_helper(orow: MaterialRow, hrow: MaterialRow, covered: int) -> None:
    """The fused OCR cell contains the helper's digits in order: adopt
    the helper's values, AGREED for the ``covered`` leading cells (the
    concatenation is the corroboration) and helper-only, flagged, for
    a tail OCR never saw. The fused box stays on the quality cell."""
    box = orow.quality.bbox
    for k, name in enumerate(ROW_FIELDS):
        hf = getattr(hrow, name)
        raw = str(hf.value) if hf.value is not None else hf.raw
        if k < covered:
            of = Field(hf.value, raw, AGREED_CONF, FieldStatus.OK, AGREED,
                       box if name == "quality" else None)
        else:
            of = Field(hf.value, raw, ONE_SIDED_CONF, FieldStatus.LOW_CONF, "helper")
        if hf.source == "derived":
            of.source = "derived"
        setattr(orow, name, of)
    if orow.material.value is None and hrow.material.value is not None:
        orow.material = Field(hrow.material.value, hrow.material.raw, ONE_SIDED_CONF,
                              FieldStatus.LOW_CONF, "helper", orow.material.bbox)


def _split_by_reread(
    orow: MaterialRow, completed: bool, split_fused: SplitFused, report: MergeReport
) -> None:
    """An OCR-only row with a fused cell and no helper row to pair with
    (the helper dropped the line): ask for a fresh read of the fused
    strip itself. When its numbers concatenate to the fused digits,
    distribute them over the cells at tiebreak confidence (flagged:
    one reader plus a re-read is not agreement)."""
    fused = _digits(orow.quality.raw)
    box = orow.quality.bbox
    try:
        parts = split_fused(box) if box is not None else None
    except Exception:
        parts = None
    expected = 2 if completed else 4
    report.tiebreaks.append(("row", fused, None, "/".join(parts) if parts else None))
    if not parts or not 2 <= len(parts) <= expected:
        return
    # digits agree: tiebreak confidence. Digits differ (live 2026-11-10:
    # OCR fused "681182192", the strip re-read 681/182/182 and was right):
    # still show the re-read, flagged lower, with the OCR digits one swap
    # away — a flagged value beats an empty cell (spec clarification 2).
    exact = "".join(parts) == fused
    conf, src = (TIEBREAK_CONF, "tiebreak→helper") if exact else (ONE_SIDED_CONF, REREAD)
    for k, name in enumerate(ROW_FIELDS[:expected]):
        if k < len(parts):
            f = Field(int(parts[k]), parts[k], conf, FieldStatus.LOW_CONF, src,
                      box if name == "quality" else None)
            if not exact and name == "quality":
                f.alt = (fused, "ocr")
            setattr(orow, name, f)
        else:  # a tail the strip did not hold stays open for the user
            setattr(orow, name, Field(None, "", 0.0, FieldStatus.MISSING, OCR_ONLY))
    report.merged_splits += 1


# ---- fields --------------------------------------------------------------


def _same(a, b) -> bool:
    if a is None or b is None:
        return False
    if isinstance(a, float) or isinstance(b, float):
        return abs(float(a) - float(b)) < 0.005
    return a == b


def _merge_field(of: Field, hf: Field, report: MergeReport, what: str) -> None:
    """Mutates the OCR field. Agreement lifts; disagreement pins and
    records the alternative; one-sided values are adopted at 0.8."""
    if hf.value is None and of.value is None:
        return
    if _same(of.value, hf.value):
        of.conf = max(of.conf, AGREED_CONF)
        if of.status in (FieldStatus.LOW_CONF, FieldStatus.UNMATCHED, FieldStatus.MISSING):
            of.status = FieldStatus.OK
        of.source = AGREED
        report.agreed += 1
        return
    if hf.value is None:
        # helper saw nothing here: OCR stands alone, uncertain
        if of.conf >= UNCERTAIN:
            of.conf = ONE_SIDED_CONF
        of.status = FieldStatus.LOW_CONF if of.status is not FieldStatus.MISSING else of.status
        of.source = f"ocr-only:{of.source}" if not of.source.startswith("ocr-only") else of.source
        report.one_sided += 1
        return
    if of.value is None:
        of.value = hf.value
        of.raw = hf.raw or of.raw
        of.conf = ONE_SIDED_CONF
        of.status = FieldStatus.LOW_CONF
        of.source = "helper"
        report.one_sided += 1
        return
    # genuine disagreement
    ocr_uncertain = of.conf < UNCERTAIN or of.status in (
        FieldStatus.LOW_CONF, FieldStatus.UNMATCHED, FieldStatus.MISSING
    )
    ocr_value, ocr_src = of.value, of.source or "ocr"
    if ocr_uncertain:
        of.alt = (ocr_value, ocr_src)
        of.value = hf.value
        of.raw = hf.raw or of.raw
    else:
        of.alt = (hf.value, "helper")
    of.conf = min(of.conf, ONE_SIDED_CONF)
    of.status = FieldStatus.LOW_CONF
    of.source = DISAGREE
    report.disagreed += 1


# ---- tiebreak --------------------------------------------------------------


def _run_tiebreaks(screen: RefineryScreen, tiebreak: Tiebreak, report: MergeReport) -> None:
    for panel in screen.panels:
        candidates = [("order_no", panel.order_no)]
        for row in panel.rows:
            candidates += [(n, getattr(row, n)) for n in
                           ("quality", "yield_cscu", "todo_cscu", "done_cscu")]
        for what, f in candidates:
            if f.source != DISAGREE or f.bbox is None or f.alt is None:
                continue
            third = tiebreak(f.bbox)
            shown, other = f.value, f.alt[0]
            ocr_side, helper_side = (
                (other, shown) if f.alt[1] != "helper" else (shown, other)
            )
            report.tiebreaks.append((what, _s(ocr_side), _s(helper_side), third))
            if third is None:
                continue
            if third == _s(shown):
                f.conf = TIEBREAK_CONF
                f.source = "tiebreak→" + ("helper" if f.alt[1] != "helper" else "ocr")
            elif third == _s(other):
                f.alt = (shown, "helper" if f.alt[1] != "helper" else "ocr")
                f.value = other
                f.raw = str(other)
                f.conf = TIEBREAK_CONF
                f.source = "tiebreak→" + ("ocr" if f.alt[1] == "helper" else "helper")


def _s(v) -> str | None:
    return None if v is None else str(v)

