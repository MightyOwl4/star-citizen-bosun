"""Merging OCR and helper readings (feature 041): agreement lifts,
disagreement shows both, parasite rows die, merged cells split along
the helper, tiebreak sides but never clears."""

from bosun.extract.helper.merge import (
    AGREED,
    DISAGREE,
    HELPER_ONLY,
    OCR_ONLY,
    merge,
)
from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
    missing_field,
)

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
CORUNDUM = "4236c16b-c47f-4083-9e26-4313733f2326"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"
BOX = ((10.0, 10.0), (50.0, 10.0), (50.0, 22.0), (10.0, 22.0))


def f(value, conf=0.95, status=FieldStatus.OK, source="rapidocr", raw=None, bbox=BOX):
    return Field(value, str(value) if raw is None else raw, conf, status, source, bbox)


def hf(value, raw=None):
    """A helper-side field: no box, flat API confidence."""
    return Field(value, str(value) if raw is None else raw, 0.9, FieldStatus.LOW_CONF, "helper")


def ocr_row(material, q, y, todo, done, **kw):
    return MaterialRow(
        material=f(material, raw=kw.get("mraw", "STILERON"),
                   status=kw.get("mstatus", FieldStatus.OK)),
        quality=f(q, kw.get("qconf", 0.95), kw.get("qstatus", FieldStatus.OK)),
        yield_cscu=f(y, kw.get("yconf", 0.95)),
        todo_cscu=f(todo),
        done_cscu=f(done),
    )


def helper_row(material, q, y, todo, done):
    return MaterialRow(material=hf(material, "STILERON"), quality=hf(q), yield_cscu=hf(y),
                       todo_cscu=hf(todo), done_cscu=hf(done))


def panel(order, rows, total=100.0, completed=False, side="ocr"):
    mk = f if side == "ocr" else hf
    return WorkOrderPanel(order_no=mk(order), rows=rows, total_yield_cscu=mk(total),
                          time_remaining_s=mk(None, raw=""), completed=completed)


def screen(panels, side="ocr", station=RUIN):
    mk = f if side == "ocr" else hf
    return RefineryScreen(station=mk(station, raw="RUIN STATION"), panels=panels,
                          extractor="local-ocr" if side == "ocr" else "helper")


def test_full_agreement_lifts_everything():
    o = screen([panel(1, [ocr_row(STILERON, 517, 217, 214, 4, qconf=0.6,
                                  qstatus=FieldStatus.LOW_CONF)])])
    h = screen([panel(1, [helper_row(STILERON, 517, 217, 214, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    row = merged.panels[0].rows[0]
    assert row.quality.value == 517
    assert row.quality.conf >= 0.96 and row.quality.status is FieldStatus.OK
    assert row.quality.source == AGREED
    assert row.quality.bbox == BOX  # OCR keeps the boxes
    assert merged.station.source == AGREED
    assert rep.disagreed == 0 and rep.agreed >= 7
    assert merged.extractor == "local-ocr+helper"


def test_disagreement_prefills_helper_when_ocr_is_uncertain():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.55,
                                  qstatus=FieldStatus.LOW_CONF)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    q = merged.panels[0].rows[0].quality
    assert q.value == 896 and q.alt == (968, "rapidocr")
    assert q.status is FieldStatus.LOW_CONF and q.conf < 0.9
    assert q.source == DISAGREE
    assert rep.disagreed == 1
    d = q.to_dict()
    assert d["alt"] == {"value": 968, "source": "rapidocr"}


def test_disagreement_prefills_ocr_when_ocr_is_confident():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.97)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    merged, _ = merge(o, h)
    q = merged.panels[0].rows[0].quality
    assert q.value == 968 and q.alt == (896, "helper")
    assert q.status is FieldStatus.LOW_CONF  # still highlighted: never silent


def test_parasite_row_is_vetoed_when_unmatched():
    parasite = ocr_row(None, 2, None, None, None, mraw="ESULTS", mstatus=FieldStatus.UNMATCHED)
    o = screen([panel(1, [ocr_row(STILERON, 330, 253, 0, 253), parasite], completed=True)])
    h = screen([panel(1, [helper_row(STILERON, 330, 253, 0, 253)], side="helper",
                      completed=True)], side="helper")
    merged, rep = merge(o, h)
    assert len(merged.panels[0].rows) == 1
    assert rep.vetoed == ["ESULTS"]


def test_matched_ocr_only_row_is_kept_but_flagged():
    o = screen([panel(1, [ocr_row(STILERON, 330, 253, 249, 4),
                          ocr_row(CORUNDUM, 793, 54, 50, 4, mraw="CORUNDUM")])])
    h = screen([panel(1, [helper_row(STILERON, 330, 253, 249, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    rows = merged.panels[0].rows
    assert len(rows) == 2
    assert rows[1].quality.source == OCR_ONLY and rows[1].quality.status is FieldStatus.LOW_CONF
    assert rep.ocr_only_rows == 1 and rep.vetoed == []


def test_helper_only_row_is_appended_low_conf_without_box():
    o = screen([panel(1, [ocr_row(STILERON, 330, 253, 249, 4)])])
    h = screen([panel(1, [helper_row(STILERON, 330, 253, 249, 4),
                          helper_row(CORUNDUM, 793, 54, 50, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    rows = merged.panels[0].rows
    assert len(rows) == 2
    extra = rows[1]
    assert extra.material.value == CORUNDUM
    assert extra.quality.source == HELPER_ONLY and extra.quality.bbox is None
    assert extra.quality.status is FieldStatus.LOW_CONF
    assert rep.helper_only_rows == 1


def test_merged_cell_splits_along_helper_digits():
    fused = MaterialRow(
        material=f(STILERON),
        quality=Field(None, "517112", 0.7, FieldStatus.LOW_CONF, "merged-digits", BOX),
        yield_cscu=missing_field("merged-digits"),
        todo_cscu=missing_field("merged-digits"),
        done_cscu=missing_field("merged-digits"),
    )
    o = screen([panel(1, [fused], completed=True)])
    h = screen([panel(1, [MaterialRow(material=hf(STILERON, "STILERON"), quality=hf(517),
                                      yield_cscu=hf(112),
                                      todo_cscu=Field(0, "0", 0.9, FieldStatus.OK, "derived"),
                                      done_cscu=Field(112, "112", 0.9, FieldStatus.LOW_CONF,
                                                      "derived"))],
                      side="helper", completed=True)], side="helper")
    merged, rep = merge(o, h)
    row = merged.panels[0].rows[0]
    assert (row.quality.value, row.yield_cscu.value) == (517, 112)
    assert row.quality.source == AGREED and row.quality.status is FieldStatus.OK
    assert row.quality.bbox == BOX
    assert (row.todo_cscu.value, row.done_cscu.value) == (0, 112)
    assert rep.merged_splits == 1 and rep.disagreed == 0


def test_merged_cell_without_matching_digits_stays_flagged():
    fused = MaterialRow(
        material=f(STILERON),
        quality=Field(None, "517119", 0.7, FieldStatus.LOW_CONF, "merged-digits", BOX),
        yield_cscu=missing_field("merged-digits"),
        todo_cscu=missing_field("merged-digits"),
        done_cscu=missing_field("merged-digits"),
    )
    o = screen([panel(1, [fused], completed=True)])
    h = screen([panel(1, [helper_row(STILERON, 517, 112, 0, 112)], side="helper",
                      completed=True)], side="helper")
    merged, rep = merge(o, h)
    row = merged.panels[0].rows[0]
    # paired by material: helper fills the empty cells, flagged, not agreed
    assert row.quality.value == 517 and row.quality.status is FieldStatus.LOW_CONF
    assert row.yield_cscu.value == 112 and row.yield_cscu.source == "helper"
    assert rep.merged_splits == 0


def test_panels_pair_by_order_number_then_position():
    o = screen([panel(1, [ocr_row(STILERON, 330, 1, 1, 0)]),
                panel(None, [ocr_row(STILERON, 517, 2, 2, 0)]),
                panel(3, [ocr_row(STILERON, 681, 3, 3, 0)])])
    h = screen([panel(3, [helper_row(STILERON, 681, 3, 3, 0)], side="helper"),
                panel(2, [helper_row(STILERON, 517, 2, 2, 0)], side="helper"),
                panel(1, [helper_row(STILERON, 330, 1, 1, 0)], side="helper")], side="helper")
    merged, rep = merge(o, h)
    assert [p.rows[0].quality.value for p in merged.panels] == [330, 517, 681]
    assert all(p.rows[0].quality.source == AGREED for p in merged.panels)
    # the missing OCR order number is adopted from the helper
    assert merged.panels[1].order_no.value == 2
    assert merged.panels[1].order_no.source == "helper"
    assert rep.helper_only_rows == 0 and rep.ocr_only_rows == 0


def test_unpaired_panels_survive_on_both_sides():
    o = screen([panel(1, [ocr_row(STILERON, 330, 1, 1, 0)])])
    h = screen([panel(1, [helper_row(STILERON, 330, 1, 1, 0)], side="helper"),
                panel(2, [helper_row(CORUNDUM, 793, 5, 5, 0)], side="helper")], side="helper")
    merged, rep = merge(o, h)
    assert len(merged.panels) == 2
    assert merged.panels[1].rows[0].quality.source == HELPER_ONLY
    assert rep.helper_only_rows == 1


def test_tiebreak_sides_with_helper_but_keeps_highlight():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.97)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    seen = []

    def tiebreak(bbox):
        seen.append(bbox)
        return "896"

    merged, rep = merge(o, h, tiebreak=tiebreak)
    q = merged.panels[0].rows[0].quality
    assert seen == [BOX]  # only the disputed cell was re-read
    assert q.value == 896 and q.alt == (968, "ocr")
    assert q.source == "tiebreak→helper"
    assert q.conf == 0.85 and q.status is FieldStatus.LOW_CONF  # still highlighted
    assert rep.tiebreaks == [("quality", "968", "896", "896")]


def test_tiebreak_sides_with_ocr():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.5,
                                  qstatus=FieldStatus.LOW_CONF)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h, tiebreak=lambda bbox: "968")
    q = merged.panels[0].rows[0].quality
    assert q.value == 968 and q.alt == (896, "helper")
    assert q.source == "tiebreak→ocr" and q.conf == 0.85


def test_tiebreak_siding_with_neither_changes_nothing():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.97)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h, tiebreak=lambda bbox: "869")
    q = merged.panels[0].rows[0].quality
    assert q.value == 968 and q.alt == (896, "helper") and q.source == DISAGREE
    assert rep.tiebreaks == [("quality", "968", "896", "869")]
    merged, rep = merge(screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.97)])]),
                        screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)],
                                      side="helper")], side="helper"),
                        tiebreak=lambda bbox: None)
    assert rep.tiebreaks[0][3] is None


def test_helper_blank_field_leaves_ocr_value_flagged():
    o = screen([panel(1, [ocr_row(STILERON, 517, 217, 214, 4)])])
    hrow = helper_row(STILERON, 517, None, 214, 4)
    h = screen([panel(1, [hrow], side="helper")], side="helper")
    merged, rep = merge(o, h)
    y = merged.panels[0].rows[0].yield_cscu
    assert y.value == 217 and y.status is FieldStatus.LOW_CONF and y.conf == 0.8
    assert rep.one_sided == 1


def test_report_summary_reads_like_the_scan_log():
    o = screen([panel(1, [ocr_row(STILERON, 968, 217, 214, 4, qconf=0.97),
                          ocr_row(None, 2, None, None, None, mraw="ESULTS",
                                  mstatus=FieldStatus.UNMATCHED)])])
    h = screen([panel(1, [helper_row(STILERON, 896, 217, 214, 4)], side="helper")],
               side="helper")
    _, rep = merge(o, h)
    assert rep.summary().startswith("agreed ")
    assert "disagreed 1" in rep.summary() and "vetoed 1" in rep.summary()


def _fused_row(digits, material=STILERON):
    return MaterialRow(
        material=f(material),
        quality=Field(None, digits, 0.4, FieldStatus.UNMATCHED, "consensus", BOX),
        yield_cscu=missing_field("consensus"),
        todo_cscu=missing_field("consensus"),
        done_cscu=missing_field("consensus"),
    )


def test_merged_cell_splits_on_prefix_when_ocr_dropped_the_tail():
    # live 2026-11-10: OCR fused "330 658 655" and lost the 1-digit DONE
    # column; the helper read 330/658/655/4. The three corroborated cells
    # are agreed, the tail is helper-only and stays flagged.
    o = screen([panel(3, [_fused_row("330658655")])])
    h = screen([panel(3, [helper_row(STILERON, 330, 658, 655, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    row = merged.panels[0].rows[0]
    assert [row.quality.value, row.yield_cscu.value, row.todo_cscu.value] == [330, 658, 655]
    assert row.quality.source == AGREED and row.todo_cscu.status is FieldStatus.OK
    assert row.done_cscu.value == 4 and row.done_cscu.status is FieldStatus.LOW_CONF
    assert row.done_cscu.source == "helper"
    assert rep.merged_splits == 1 and rep.disagreed == 0


def test_merged_cell_prefix_needs_quality_and_yield_at_least():
    o = screen([panel(3, [_fused_row("33065")])])  # not a prefix past the quality
    h = screen([panel(3, [helper_row(STILERON, 330, 658, 655, 4)], side="helper")],
               side="helper")
    merged, rep = merge(o, h)
    assert rep.merged_splits == 0  # paired by material instead, helper fills, flagged
    assert merged.panels[0].rows[0].yield_cscu.source == "helper"


def test_fused_ocr_only_row_is_split_by_a_row_reread():
    # the helper dropped the line entirely (its read had 3 rows for 4):
    # a zoomed re-read of the fused strip supplies the split, flagged
    o = screen([panel(3, [ocr_row(STILERON, 330, 658, 655, 4), _fused_row("681182182")])])
    h = screen([panel(3, [helper_row(STILERON, 330, 658, 655, 4)], side="helper")],
               side="helper")
    seen = []

    def reread(bbox):
        seen.append(bbox)
        return ["681", "182", "182"]  # the strip did not hold the DONE digit

    merged, rep = merge(o, h, split_fused=reread)
    row = merged.panels[0].rows[1]
    assert seen == [BOX]
    assert [row.quality.value, row.yield_cscu.value, row.todo_cscu.value] == [681, 182, 182]
    assert row.quality.source == "tiebreak→helper" and row.quality.conf < 0.9
    assert row.quality.status is FieldStatus.LOW_CONF  # never clears the highlight
    assert row.done_cscu.value is None and row.done_cscu.status is FieldStatus.MISSING
    assert rep.merged_splits == 1 and rep.ocr_only_rows == 1
    assert rep.tiebreaks == [("row", "681182182", None, "681/182/182")]


def test_fused_ocr_only_row_takes_a_disputed_reread_flagged_with_ocr_digits_as_alt():
    # live 2026-11-10: OCR fused "681182192", the strip re-read said
    # 681/182/182 and was right. Show it, flagged, OCR's digits a swap away.
    o = screen([panel(3, [_fused_row("681182192")])])
    h = screen([panel(3, [], side="helper")], side="helper")
    merged, rep = merge(o, h, split_fused=lambda bbox: ["681", "182", "182"])
    row = merged.panels[0].rows[0]
    assert [row.quality.value, row.yield_cscu.value, row.todo_cscu.value] == [681, 182, 182]
    assert row.quality.source == "reread≠ocr" and row.quality.conf < 0.85
    assert row.quality.alt == ("681182192", "ocr")
    assert row.done_cscu.value is None
    assert rep.merged_splits == 1 and rep.tiebreaks[0][3] == "681/182/182"


def test_fused_ocr_only_row_stays_fused_when_the_reread_finds_nothing():
    o = screen([panel(3, [_fused_row("681182182")])])
    h = screen([panel(3, [], side="helper")], side="helper")
    merged, rep = merge(o, h, split_fused=lambda bbox: None)
    row = merged.panels[0].rows[0]
    assert row.quality.value is None and row.quality.raw == "681182182"
    assert rep.merged_splits == 0 and rep.tiebreaks == [("row", "681182182", None, None)]
