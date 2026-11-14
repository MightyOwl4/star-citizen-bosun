"""OCR ‖ helper merge for one box read (042), field by field, with
041's rules: agreement lifts, disagreement pins the shown value and
records the other as `alt` (one click to swap in the dialog), a
one-sided value is adopted uncertain. The field merge itself is the
refinery's (`helper.merge._merge_field`): one set of rules, one
report shape, so the confirm dialogs read alike.

Tiebreak: a disputed numeric field with a bbox gets a zoomed re-read
(the caller supplies it — tesseract digits or the helper's cell read);
a third opinion matching one side settles it at the tiebreak
confidence.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence

from bosun.extract.boxes.models import BoxRead
from bosun.extract.helper.merge import DISAGREE, TIEBREAK_CONF, MergeReport, _merge_field
from bosun.extract.models import Field, FieldStatus, Quad

Tiebreak = Callable[[Quad], str | None]


def merge_box(ocr: BoxRead, helper: BoxRead | None, report: MergeReport | None = None,
              tiebreak: Tiebreak | None = None) -> BoxRead:
    """Mutates and returns the OCR read. No helper → untouched (OCR-only
    provenance stays as it is; the dialog says the helper was absent)."""
    if helper is None:
        return ocr
    report = report or MergeReport()
    for name, of in ocr.fields():
        if name == "count":
            continue  # the tile label, not the tooltip: counted elsewhere
        if name == "capacity" and ocr.pieces:
            continue  # a 1 mSCU gem: the helper reads it as 1 SCU, no dispute
        _merge_field(of, getattr(helper, name), report, name)
    # empty is a shape fact: both readers must see no content row
    if ocr.empty != helper.empty:
        ocr.empty = False
        ocr.fill.status = (
            FieldStatus.LOW_CONF if ocr.fill.value is not None else FieldStatus.MISSING
        )
        report.disagreed += 1
    if tiebreak is not None:
        for name in ("quality", "capacity", "fill"):
            _settle(getattr(ocr, name), tiebreak)
    return ocr


def _s(v) -> str | None:
    if v is None:
        return None
    if isinstance(v, float):
        return f"{v:.3f}".rstrip("0").rstrip(".")
    return str(v)


def _settle(f: Field, tiebreak: Tiebreak) -> None:
    if f.source != DISAGREE or f.bbox is None or f.alt is None:
        return
    third = tiebreak(f.bbox)
    if third is None:
        return
    third = third.replace(",", ".").rstrip(".") if "." in third else third
    shown, other = f.value, f.alt[0]
    if third == _s(shown):
        f.conf = TIEBREAK_CONF
        f.source = "tiebreak→" + ("helper" if f.alt[1] != "helper" else "ocr")
    elif third == _s(other):
        f.alt = (shown, "helper" if f.alt[1] != "helper" else "ocr")
        f.value = other
        f.raw = str(other)
        f.conf = TIEBREAK_CONF
        f.source = "tiebreak→" + ("ocr" if f.alt[1] == "helper" else "helper")


def settle_quality(f: Field, tiers: Sequence[int], grid: Mapping[int, int] | None = None) -> None:
    """A disputed quality settled by the domain (user, 2026-11-14: OCR
    998, the helper 866, the tiebreak sided with OCR — Titanium has no
    998). A misread is most unlikely to land on one of the ore's
    quality tiers, so when exactly one of the two readings is a tier
    it is the one shown; both or neither being tiers, the one the
    grid's tile labels show. The cell stays flagged (LOW_CONF, the
    other reading still one click away): Confirm is enough, but the
    eye still passes over it."""
    if f.alt is None or f.value is None or f.alt[0] is None or f.value == f.alt[0]:
        return
    if f.source != DISAGREE and not f.source.startswith("tiebreak→"):
        return
    shown, other = f.value, f.alt[0]
    for name, known in (("tier", set(tiers)), ("grid", set(grid or ()))):
        a, b = shown in known, other in known
        if a == b:
            continue
        if b:
            reader = "helper" if f.alt[1] == "helper" else "ocr"
            f.alt = (shown, "ocr" if reader == "helper" else "helper")
            f.value, f.raw = other, str(other)
            f.source = f"{name}→{reader}"
            f.conf = min(f.conf, TIEBREAK_CONF)
            f.status = FieldStatus.LOW_CONF
        return
