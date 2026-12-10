"""Confirm dialog provenance helpers (feature 041), headless: the
tooltip text per cell and the swap to the other reading. The Qt
dialog itself is checked by the owner over `make dev`."""

from bosun.extract.models import Field, FieldStatus
from bosun.ui.confirm import provenance_text, swap_alt

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
CORUNDUM = "4236c16b-c47f-4083-9e26-4313733f2326"
NAMES = {STILERON: "STILERON", CORUNDUM: "CORUNDUM"}


def fld(value, source, alt=None, conf=0.8):
    return Field(value, str(value), conf, FieldStatus.LOW_CONF, source, None, alt)


def test_tooltips_name_the_reader():
    assert provenance_text(fld(517, "agreed", conf=0.96)) == "OCR and helper agree · 0.96"
    assert provenance_text(fld(517, "user")) == "edited by you"
    assert provenance_text(fld(517, "helper-only")).startswith("only the helper saw this row")
    assert provenance_text(fld(517, "ocr-only")).startswith("only OCR saw this row")
    assert "helper read nothing" in provenance_text(fld(517, "ocr-only:rapidocr"))
    assert provenance_text(fld(0, "derived")).startswith("derived")
    assert provenance_text(fld(517, "rapidocr", conf=0.62)) == "rapidocr · 0.62"


def test_disagreement_tooltip_shows_both_readings():
    # helper pre-filled, OCR in alt
    t = provenance_text(fld(896, "ocr≠helper", alt=(968, "rapidocr")))
    assert t.startswith("helper read 896, OCR read 968")
    assert "Ctrl+Space" in t
    # OCR pre-filled, helper in alt
    t = provenance_text(fld(968, "ocr≠helper", alt=(896, "helper")))
    assert t.startswith("OCR read 968, helper read 896")
    # tiebreak
    t = provenance_text(fld(896, "tiebreak→helper", alt=(968, "ocr")))
    assert "zoomed re-read sided with helper: 896 (other: 968)" in t


def test_material_disagreement_shows_names_not_uuids():
    t = provenance_text(fld(STILERON, "ocr≠helper", alt=(CORUNDUM, "helper")), NAMES)
    assert "OCR read STILERON, helper read CORUNDUM" in t


def test_swap_alt_round_trips():
    f = fld(896, "ocr≠helper", alt=(968, "rapidocr"))
    assert swap_alt(f) == "968"
    assert f.value == 968 and f.raw == "968" and f.alt == (896, "helper")
    assert swap_alt(f) == "896"
    assert f.value == 896 and f.alt == (968, "ocr")
    # material swaps show the canonical name
    m = fld(STILERON, "ocr≠helper", alt=(CORUNDUM, "helper"))
    assert swap_alt(m, NAMES) == "CORUNDUM" and m.value == CORUNDUM


def test_swap_without_alternative_is_a_noop():
    f = fld(517, "agreed")
    assert swap_alt(f) is None and f.value == 517


def _row(y, t, d, tconf=0.97, dconf=0.97, dsource="agreed"):
    from bosun.extract.models import MaterialRow

    def f(v, conf=0.97, source="agreed"):
        status = FieldStatus.OK if v is not None else FieldStatus.MISSING
        return Field(v, "" if v is None else str(v), conf, status, source, None)

    return MaterialRow(material=f(STILERON), quality=f(517), yield_cscu=f(y),
                       todo_cscu=f(t, tconf), done_cscu=f(d, dconf, dsource))


def test_yield_evidence_blesses_a_consistent_agreed_row():
    from bosun.ui.confirm import yield_evidence

    ok, text = yield_evidence(_row(1019, 797, 223), completed=False)
    assert ok and text == "to do 797 + done 223 = yield 1019 ✓"


def test_yield_evidence_escalates_on_bad_arithmetic_or_missing_pair():
    from bosun.ui.confirm import yield_evidence

    ok, text = yield_evidence(_row(1019, 797, 228), completed=False)
    assert not ok and "≠ yield 1019" in text
    ok, text = yield_evidence(_row(1019, None, 223), completed=False)
    assert not ok and "unreadable" in text
    ok, text = yield_evidence(_row(None, 797, 223), completed=False)
    assert not ok and "yield unread" in text


def test_yield_evidence_escalates_when_the_hidden_pair_is_disputed():
    from bosun.ui.confirm import yield_evidence

    # the sum holds, but done came from one reader only — doubt travels to the yield
    ok, text = yield_evidence(_row(658, 655, 4, dconf=0.8, dsource="helper"), completed=False)
    assert not ok and text.startswith("to do 655 + done 4 = yield ✓, but done is disputed")
    assert "read by the helper" in text


def test_yield_evidence_ignores_the_pair_on_completed_orders():
    from bosun.ui.confirm import yield_evidence

    ok, text = yield_evidence(_row(253, 0, 253, dconf=0.5), completed=True)
    assert ok and text.startswith("completed order")


def test_yield_evidence_takes_one_above_as_rounding_and_one_below_as_a_misread():
    from bosun.ui.confirm import yield_evidence

    ok, _ = yield_evidence(_row(906, 750, 157), completed=False)
    assert ok
    ok, text = yield_evidence(_row(908, 750, 157), completed=False)
    assert not ok and "≠ yield 908" in text
