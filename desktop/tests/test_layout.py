from bosun.extract.local_ocr.layout import (
    explode_words,
    find_panels,
    find_station,
    is_setup_panel,
    reconstruct,
)
from conftest import icarus_words, word


def test_reconstruct_single_panel():
    screen = reconstruct(icarus_words(), img_width=1100, img_height=600)
    assert "ICARUS STATION" in screen.station.raw
    assert len(screen.panels) == 1
    panel = screen.panels[0]
    assert panel.order_no.value == 1
    assert [r.material.raw for r in panel.rows] == ["TUNGSTEN", "TUNGSTEN"]
    # rank-order column assignment
    assert [r.quality.raw for r in panel.rows] == ["858", "902"]
    assert [r.yield_cscu.raw for r in panel.rows] == ["253", "73"]
    assert [r.todo_cscu.raw for r in panel.rows] == ["249", "73"]
    assert [r.done_cscu.raw for r in panel.rows] == ["4", "1"]
    assert "5.58" in panel.total_yield_cscu.raw
    assert panel.time_remaining_s.raw == "12m 57s"


def test_station_fused_digit_title_beats_panel_header():
    # OCR sometimes reads the letter-spaced title as one space-less blob;
    # the digit in "MIC-L5" must not veto it, and the left panel's
    # "STATION PROFILE" header must never masquerade as the station
    words = [
        word("// REFINERY SYSTEM C47.02", 40, 10, 200, 12),
        word("MIC-L5MODERNICARUSSTATION", 40, 30, 340, 24),
        word("REFINEMENT CENTER", 500, 20, 180, 14),
        word("STATION PROFILE", 40, 90, 130, 16),
    ]
    field = find_station(explode_words(words), img_height=600)
    assert field.raw.startswith("MIC-L5MODERNICARUSSTATION")


def test_station_stops_at_the_banner_gap():
    # the USER field, and the r_displayinfo overlay when the player has
    # it on, sit on the title's baseline far to the right — not the name
    words = [
        word("RUIN STATION", 40, 30, 180, 24),
        word("MIGHTYOWL4", 900, 32, 120, 20),
        word("Current player location: RR_P6_LE0", 1500, 30, 400, 20),
    ]
    field = find_station(explode_words(words), img_height=600)
    assert field.raw == "RUIN STATION"


def test_station_panel_header_words_are_banned():
    words = [word("STATION PROFILE", 40, 90, 130, 16)]
    field = find_station(explode_words(words), img_height=600)
    assert "PROFILE" not in field.raw


def test_missing_order_number_leaves_hunting_region():
    # the lone digit vanished from OCR — the field stays MISSING but
    # carries a bbox right of the label for the targeted re-read
    words = [w for w in icarus_words() if not (w.text == "1" and w.cy < 110)]
    screen = reconstruct(words, 1100, 600)
    f = screen.panels[0].order_no
    assert f.value is None
    assert f.bbox is not None
    assert min(p[0] for p in f.bbox) >= 700  # right of the ORDER label


def test_missing_cell_padded():
    words = [w for w in icarus_words() if not (w.text == "4" and w.cy < 170)]
    screen = reconstruct(words, 1100, 600)
    row = screen.panels[0].rows[0]
    assert row.done_cscu.raw == ""  # padded MISSING at the tail rank


def test_multi_panel_bounds():
    words = icarus_words() + [
        word("PROCESSING", 1400, 60, 140, 22),
        word("WORK ORDER", 1320, 95, 100, 12),
        word("2", 1440, 95, 12, 12),
        word("QUALITY", 1520, 120, 60, 11),
        word("YIELD", 1590, 120, 40, 11),
        word("TO DO", 1640, 120, 40, 11),
        word("DONE", 1690, 120, 38, 11),
        word("STILERON", 1340, 150, 90, 14),
        word("330", 1530, 150, 30, 14),
        word("1652", 1595, 150, 36, 14),
        word("1439", 1645, 150, 36, 14),
        word("213", 1700, 150, 30, 14),
        word("YIELD", 1330, 400, 46, 13),
        word("213.59 cSCU", 1600, 400, 90, 16),
        word("TIME REMAINING", 1330, 470, 120, 13),
        word("11h 29m", 1600, 470, 80, 16),
    ]
    assert len(find_panels(words, 1800)) == 2
    screen = reconstruct(words, 1800, 600)
    assert len(screen.panels) == 2
    assert screen.panels[1].order_no.value == 2
    assert screen.panels[1].rows[0].material.raw == "STILERON"
    assert screen.panels[1].time_remaining_s.raw == "11h 29m"


def test_setup_panel_is_detected_and_real_panels_are_not():
    # the pinned order-SETUP panel: "WORK ORDER 0" + a MATERIALS
    # SELECTED table whose rows would otherwise validate as yields
    setup = [
        word("SETUP", 700, 60, 90, 22),
        word("WORK ORDER", 620, 95, 100, 12),
        word("0", 740, 95, 12, 12),
        word("IN MANIFEST", 640, 130, 90, 12),
        word("MATERIALS SELECTED", 630, 200, 150, 11),
        word("QUALITY", 790, 200, 60, 11),
        word("STILERON (ORE)", 650, 230, 110, 14),
        word("330", 800, 230, 30, 14),
        word("2191", 840, 230, 36, 14),
        word("CANCEL", 660, 500, 60, 14),
        word("GET QUOTE", 760, 500, 80, 14),
    ]
    assert is_setup_panel(setup)
    assert not is_setup_panel(icarus_words())
    # a single stray marker word must not disqualify a real panel
    assert not is_setup_panel(icarus_words() + [word("CANCEL", 900, 500, 60, 14)])


def _panel(order_value, conf=0.9):
    from bosun.extract.models import Field, FieldStatus, WorkOrderPanel, missing_field

    if order_value is None:
        order = missing_field("rapidocr")
    else:
        order = Field(order_value, str(order_value), conf, FieldStatus.OK, "rapidocr")
    return WorkOrderPanel(
        order_no=order, rows=[], total_yield_cscu=missing_field(),
        time_remaining_s=missing_field(),
    )


def test_order_inference_is_relative_never_positional():
    from bosun.extract.local_ocr.layout import infer_missing_order_numbers

    # leftmost visible panel is order 2 (order 1 scrolled off): the
    # unanchored neighbours derive from the read "3", not from position
    panels = [_panel(None), _panel(3), _panel(None)]
    infer_missing_order_numbers(panels)
    assert [p.order_no.value for p in panels] == [2, 3, 4]

    # no anchor at all -> honest MISSING, nothing invented
    blind = [_panel(None), _panel(None)]
    infer_missing_order_numbers(blind)
    assert [p.order_no.value for p in blind] == [None, None]


def test_conflicting_order_anchors_resolved_by_confidence():
    from bosun.extract.local_ocr.layout import infer_missing_order_numbers

    # panel 0 read "2" confidently; panel 1 misread "1" (e.g. a DETAILS
    # tag) at lower conf — consecutive-ascending rule keeps the best
    panels = [_panel(2, conf=0.95), _panel(1, conf=0.6)]
    infer_missing_order_numbers(panels)
    assert [p.order_no.value for p in panels] == [2, 3]


def test_a_clipped_yield_label_still_ends_the_rows():
    # the footer label read as "ELD": the unit on its line marks the
    # footer, so the total and the keypad strip never become materials
    words = [w for w in icarus_words() if not (w.cy > 390 and w.cy < 420)]
    footer_y = 408
    words += [
        word("ELD", 620, footer_y - 8, 24, 16),
        word("5.58", 800, footer_y - 8, 40, 16),
        word("cscu", 850, footer_y - 8, 40, 16),
        word("08-08", 620, footer_y + 200, 40, 14),
        word("AD-CE", 700, footer_y + 200, 40, 14),
        word("41", 760, footer_y + 200, 20, 14),
    ]
    panel = reconstruct(words, img_width=1100, img_height=900).panels[0]
    assert [r.material.raw for r in panel.rows] == ["TUNGSTEN", "TUNGSTEN"]
    assert panel.total_yield_cscu.raw == "5.58"
