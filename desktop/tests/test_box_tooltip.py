"""Box tooltip (042): finding it beside the cursor, parsing its three
lines, the helper's JSON, and the OCR ‖ helper merge."""

from __future__ import annotations

import cv2
import numpy as np

from bosun.extract.boxes.helper import box_schema, read_from_json
from bosun.extract.boxes.merge import merge_box
from bosun.extract.boxes.tooltip import crop_tooltip, find_tooltip, lines_of, parse_tooltip
from bosun.extract.helper.merge import DISAGREE, MergeReport
from bosun.extract.helper.schema import UNKNOWN
from bosun.extract.models import FieldStatus
from conftest import word

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"


# ---- find -------------------------------------------------------------------

def _put(frame, text, xy, size, color, thick):
    cv2.putText(frame, text, xy, cv2.FONT_HERSHEY_SIMPLEX, size, color, thick)


def _frame_with_tooltip(w=2560, h=1080, box=(1200, 500, 1450, 570), extra_text=True):
    """A brownish kiosk panel with one tooltip: dark fill, thin light
    border, light text; plus the text-only furniture that must lose."""
    rng = np.random.default_rng(0)
    frame = np.full((h, w, 3), (30, 45, 70), np.uint8)
    frame = np.clip(frame.astype(int) + rng.integers(-12, 12, (h, w, 1)), 0, 255).astype(np.uint8)
    x0, y0, x1, y1 = box
    cv2.rectangle(frame, (x0, y0), (x1, y1), (28, 26, 24), -1)
    cv2.rectangle(frame, (x0, y0), (x1, y1), (150, 160, 150), 1)
    _put(frame, "Iron", (x0 + 10, y0 + 22), 0.6, (210, 210, 210), 1)
    _put(frame, "Capacity: 1.00SCU", (x0 + 10, y0 + 44), 0.5, (210, 210, 210), 1)
    _put(frame, "Iron   970   1 SCU", (x0 + 10, y0 + 62), 0.5, (210, 210, 210), 1)
    if extra_text:
        # the panel header (two bright text lines, no border) and a tile label
        _put(frame, "PERSONAL INVENTORY -", (40, 40), 0.7, (230, 170, 80), 2)
        _put(frame, "LOCATION", (40, 80), 1.0, (230, 230, 230), 2)
        _put(frame, "874Q", (1100, 640), 0.8, (230, 230, 230), 2)
        # the hovered tile's highlight frame (square-ish: not a tooltip)
        cv2.rectangle(frame, (1000, 380), (1180, 560), (120, 130, 120), 1)
    return frame


def test_find_tooltip_picks_the_bordered_panel_near_the_cursor():
    frame = _frame_with_tooltip()
    quad = find_tooltip(frame, (1192, 492))  # the corner sits ~8 px down-right of the cursor
    assert quad is not None
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    assert abs(min(xs) - 1200) <= 4 and abs(max(xs) - 1450) <= 4
    assert abs(min(ys) - 500) <= 4 and abs(max(ys) - 570) <= 4
    crop = crop_tooltip(frame, quad)
    assert crop.shape[0] >= 70 and crop.shape[1] >= 250


def test_find_tooltip_returns_none_without_one():
    frame = _frame_with_tooltip(box=(0, 0, 1, 1))  # degenerate: no tooltip drawn
    assert find_tooltip(frame, (1192, 492)) is None


def test_find_tooltip_ignores_a_tooltip_far_from_the_cursor():
    frame = _frame_with_tooltip(box=(100, 900, 350, 970))
    assert find_tooltip(frame, (2400, 100)) is None


def _slanted_tooltip(w=4096, h=1728, box=(2247, 1240, 2640, 1345), lean=0.04):
    """The 2026-11-13 miss: a kiosk seen from the side, the tooltip's
    one-pixel border leaning 4 % (a row every 25 px), on a dim orange
    panel at 0.8 of the reference width."""
    rng = np.random.default_rng(1)
    frame = np.full((h, w, 3), (20, 40, 60), np.uint8)
    frame = np.clip(frame.astype(int) + rng.integers(-8, 8, (h, w, 1)), 0, 255).astype(np.uint8)
    x0, y0, x1, y1 = box
    dy = int((x1 - x0) * lean)
    quad = np.array([(x0, y0), (x1, y0 + dy), (x1, y1 + dy), (x0, y1)], np.int32)
    cv2.fillPoly(frame, [quad], (22, 20, 18))
    cv2.polylines(frame, [quad], True, (150, 160, 150), 1, cv2.LINE_AA)
    _put(frame, "Iron", (x0 + 12, y0 + 30), 0.6, (210, 210, 210), 1)
    _put(frame, "Capacity: 1.00SCU", (x0 + 12, y0 + 62), 0.5, (210, 210, 210), 1)
    _put(frame, "Iron   874   0.333 SCU", (x0 + 12, y0 + 90), 0.5, (210, 210, 210), 1)
    return frame


def test_find_tooltip_survives_a_slanted_border():
    frame = _slanted_tooltip()
    quad = find_tooltip(frame, (2229, 1225))  # the recorded cursor: 18 px up-left of the corner
    assert quad is not None
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    assert abs(min(xs) - 2247) <= 6 and abs(min(ys) - 1240) <= 6
    assert abs(max(xs) - 2640) <= 8


def test_find_tooltip_follows_the_corner_rule():
    frame = _frame_with_tooltip()  # box (1200, 500)-(1450, 570), 2560 px wide → s = 0.5
    # bottom-constrained: the tooltip slid up, the cursor sits below its top edge
    assert find_tooltip(frame, (1195, 560)) is not None
    # right-constrained: it slid left, the cursor sits inside, at the end of the
    # title or on the left border (rightmost column, second field test)
    assert find_tooltip(frame, (1260, 510)) is not None
    assert find_tooltip(frame, (1201, 505)) is not None
    # a cursor clear of the panel: not its tooltip
    assert find_tooltip(frame, (1100, 492)) is None
    assert find_tooltip(frame, (1540, 492)) is None
    assert find_tooltip(frame, (1300, 640)) is None


# ---- parse ------------------------------------------------------------------

def _tooltip_words(fill="1 SCU", quality="970", content=True, name="Iron"):
    words = [
        word(name, 20, 10, 50, 18),
        word("Capacity: 1.00SCU", 20, 40, 160, 14),
    ]
    if content:
        words += [word(name, 24, 66, 40, 14), word(quality, 120, 66, 30, 14),
                  word(fill, 300, 66, 50, 14)]
    return words


def test_lines_group_by_vertical_centre():
    lines = lines_of(_tooltip_words())
    assert [[w.text for w in ln] for ln in lines] == [
        ["Iron"], ["Capacity: 1.00SCU"], ["Iron", "970", "1 SCU"]]


def test_parse_full_box(vocab):
    r = parse_tooltip(_tooltip_words(), vocab)
    assert r.material.value == IRON and r.material.status is not FieldStatus.UNMATCHED
    assert r.quality.value == 970 and r.quality.status in (FieldStatus.OK, FieldStatus.SNAPPED)
    assert r.capacity.value == 1 and r.capacity.status is FieldStatus.OK
    assert r.fill.value == 1.0 and r.fill.status is FieldStatus.OK
    assert r.count.value == 1
    assert not r.empty
    assert r.material.source == "rapidocr"


def test_parse_partial_fill_and_split_scu_word(vocab):
    words = _tooltip_words(fill="0.722", quality="874")
    words.append(word("SCU", 345, 66, 30, 14))
    r = parse_tooltip(words, vocab)
    assert r.fill.value == 0.722
    assert r.quality.value == 874


def test_parse_empty_container(vocab):
    r = parse_tooltip(_tooltip_words(content=False), vocab)
    assert r.empty
    assert r.capacity.value == 1
    assert r.fill.value is None and r.fill.status is FieldStatus.MISSING
    assert r.material.value == IRON  # the title still names it


def test_parse_flags_a_capacity_off_the_vocabulary_and_an_overfill(vocab):
    words = [
        word("Iron", 20, 10, 50, 18),
        word("Capacity: 5.00SCU", 20, 40, 160, 14),
        word("Iron", 24, 66, 40, 14), word("970", 120, 66, 30, 14), word("6 SCU", 300, 66, 50, 14),
    ]
    r = parse_tooltip(words, vocab)
    assert r.capacity.value is None and r.capacity.status is FieldStatus.UNMATCHED
    assert r.fill.value == 6.0  # read as printed, the dialog shows it red
    words[1] = word("Capacity: 4.00SCU", 20, 40, 160, 14)
    r = parse_tooltip(words, vocab)
    assert r.capacity.value == 4
    assert r.fill.status is FieldStatus.UNMATCHED  # 6 > 4


def test_parse_ocr_noise_on_capacity_snaps(vocab):
    words = _tooltip_words()
    words[1] = word("Capacity: 24.0SCU", 20, 40, 160, 14)
    assert parse_tooltip(words, vocab).capacity.value == 24
    words[1] = word("Capacity:1,00 SCU", 20, 40, 160, 14)
    assert parse_tooltip(words, vocab).capacity.value == 1


def test_parse_another_items_tooltip_is_not_a_box(vocab):
    words = [
        word("Good Gift Sweater Blue", 20, 10, 200, 18),
        word("Capacity: 1000 µSCU", 20, 40, 160, 14),
        word("Contents Remaining: 0/1000", 20, 60, 200, 14),
        word("Registered To You", 40, 80, 150, 14),
    ]
    r = parse_tooltip(words, vocab)
    assert r.capacity.value is None and r.capacity.status is FieldStatus.UNMATCHED
    assert "µSCU" in r.capacity.raw
    assert r.material.value is None
    assert not r.empty
    words[1] = word("Capacity: 1000 uSCU", 20, 40, 160, 14)  # the µ read as u
    assert parse_tooltip(words, vocab).capacity.value is None


def test_parse_nothing(vocab):
    r = parse_tooltip([], vocab)
    assert r.material.status is FieldStatus.MISSING and not r.empty


# ---- helper -----------------------------------------------------------------

def hj(material, quality, capacity_scu, fill_scu, empty):
    return {"material": material, "quality": quality, "capacity_scu": capacity_scu,
            "fill_scu": fill_scu, "empty": empty}


def test_box_schema_enumerates_the_vocabulary(vocab):
    s = box_schema(vocab)
    assert "IRON" in s["properties"]["material"]["enum"]
    assert UNKNOWN in s["properties"]["material"]["enum"]
    assert s["required"] == ["material", "quality", "capacity_scu", "fill_scu", "empty"]


def test_helper_json_to_read(vocab):
    r = read_from_json(hj("IRON", 970, 1.0, 1, False), vocab)
    assert r.material.value == IRON and r.material.source == "helper"
    assert (r.quality.value, r.capacity.value, r.fill.value) == (970, 1, 1.0)
    assert r.quality.status in (FieldStatus.OK, FieldStatus.LOW_CONF, FieldStatus.SNAPPED)
    assert not r.empty

    e = read_from_json(hj(UNKNOWN, None, "1.00", None, True), vocab)
    assert e.empty and e.material.status is FieldStatus.MISSING and e.capacity.value == 1

    off = read_from_json(hj("IRON", 970, 5, 1, False), vocab)
    assert off.capacity.value is None and off.capacity.status is FieldStatus.UNMATCHED


# ---- merge ------------------------------------------------------------------

def test_merge_agreement_lifts_and_disagreement_pins(vocab):
    ocr = parse_tooltip(_tooltip_words(), vocab)
    helper = read_from_json(hj("IRON", 970, 1, 1, False), vocab)
    report = MergeReport()
    r = merge_box(ocr, helper, report)
    assert r.quality.source == "agreed" and r.fill.source == "agreed"
    assert r.material.source == "agreed"
    assert report.agreed == 4 and report.disagreed == 0

    ocr = parse_tooltip(_tooltip_words(), vocab)
    helper = read_from_json(hj("IRON", 907, 1, 1, False), vocab)
    r = merge_box(ocr, helper, MergeReport())
    assert r.quality.source == DISAGREE
    assert r.quality.status is FieldStatus.LOW_CONF
    assert {r.quality.value, r.quality.alt[0]} == {970, 907}


def test_merge_without_helper_leaves_ocr_alone(vocab):
    ocr = parse_tooltip(_tooltip_words(), vocab)
    assert merge_box(ocr, None) is ocr
    assert ocr.quality.source == "rapidocr"


def test_merge_disputed_emptiness_is_not_empty(vocab):
    ocr = parse_tooltip(_tooltip_words(content=False), vocab)
    helper = read_from_json(hj("IRON", 970, 1, 1, False), vocab)
    r = merge_box(ocr, helper, MergeReport())
    assert not r.empty
    assert r.fill.value == 1.0 and r.fill.status is FieldStatus.LOW_CONF  # helper's, one-sided


def test_merge_tiebreak_settles_a_disputed_quality(vocab):
    ocr = parse_tooltip(_tooltip_words(), vocab)
    helper = read_from_json(hj("IRON", 907, 1, 1, False), vocab)
    r = merge_box(ocr, helper, MergeReport(), tiebreak=lambda bbox: "907")
    assert r.quality.value == 907
    assert r.quality.source.startswith("tiebreak→")


def test_parse_capacity_with_an_O_for_a_zero(vocab):
    """Field, 2026-11-14: `Capacity: 1.0OSCU` read as no capacity."""
    words = [word("Riccite", 10, 10), word("Capacity:", 10, 40), word("1.0OSCU", 90, 40),
             word("Riccite", 10, 70), word("870", 120, 70), word("O.624", 200, 70),
             word("SCU", 250, 70)]
    r = parse_tooltip(words, vocab)
    assert r.capacity.value == 1 and r.capacity.status == FieldStatus.OK
    assert r.fill.value == 0.624 and r.quality.value == 870


def test_parse_fill_whose_scu_reads_as_500(vocab):
    """Field, 2026-11-14: `Iron 874 0.580500` — the chip's SCU as digits."""
    words = [word("Iron", 10, 10), word("Capacity:", 10, 40), word("1.00SCU", 90, 40),
             word("1r00", 10, 70), word("874", 120, 70), word("0.580500", 200, 70)]
    r = parse_tooltip(words, vocab)
    assert r.fill.value == 0.58 and r.fill.status == FieldStatus.OK
    assert r.quality.value == 874 and r.capacity.value == 1


def test_parse_a_gems_tooltip_is_a_piece(vocab):
    """Field 2026-11-14 (Aphorite): `Capacity: 1.00mSCU`, `0.001 SCU`,
    the tile `X13`. A piece: capacity 0.001, whole, not empty; the
    helper's 1 SCU for it is no dispute."""
    words = _tooltip_words(fill="0.001 SCU", quality="874")
    words[1] = word("Capacity: 1.00mSCU", 20, 40, 160, 14)
    r = parse_tooltip(words, vocab)
    assert r.pieces and r.capacity.value == 0.001 and r.capacity.status is FieldStatus.OK
    assert r.fill.value == 0.001 and r.fill.status is FieldStatus.OK
    assert r.quality.value == 874 and not r.empty and r.whole()
    words[1] = word("Capacity: 1.0CmSCU", 20, 40, 160, 14)  # the 0 read as C
    assert parse_tooltip(words, vocab).pieces
    helper = read_from_json(hj("IRON", 874, 1, 0.001, False), vocab)
    report = MergeReport()
    m = merge_box(parse_tooltip(words, vocab), helper, report)
    assert m.capacity.value == 0.001 and m.capacity.status is FieldStatus.OK
    assert m.fill.source == "agreed" and report.disagreed == 0


def test_parse_an_eighth_scu_box_is_a_box_not_a_piece(vocab):
    """Field 2026-12-29 (hand-gathered Hephaestanite): `Capacity:
    125.00mSCU`, `0.014 SCU`. A box of an eighth holding SCU; the
    helper returns the 125 as it stands."""
    words = _tooltip_words(fill="0.014 SCU", quality="874")
    words[1] = word("Capacity: 125.00mSCU", 20, 40, 160, 14)
    r = parse_tooltip(words, vocab)
    assert not r.pieces and r.capacity.value == 0.125 and r.capacity.status is FieldStatus.OK
    assert r.fill.value == 0.014 and r.fill.status is FieldStatus.OK and r.whole()
    helper = read_from_json(hj("IRON", 874, 125.0, 0.014, False), vocab)
    assert helper.capacity.value == 0.125
    report = MergeReport()
    m = merge_box(r, helper, report)
    assert m.capacity.value == 0.125 and report.disagreed == 0
    # a size that is no box stays unmatched, never a piece
    words[1] = word("Capacity: 500.00mSCU", 20, 40, 160, 14)
    odd = parse_tooltip(words, vocab)
    assert odd.capacity.value is None and odd.capacity.status is FieldStatus.UNMATCHED


# ---- the rightmost column (field, 2026-12-29, Pyro kiosks) -------------------

def test_find_tooltip_prefers_the_panel_under_the_cursor_to_the_tile_frame():
    """In the rightmost column the panel is pushed left over the hovered
    tile: the tile's bright highlight frame, closed underneath by the
    panel's own top edge, is a better rectangle than the panel. The one
    whose top edge is where the cursor puts it is the tooltip."""
    rng = np.random.default_rng(0)
    noise = rng.integers(-12, 12, (1080, 2560, 1))
    frame = np.clip(np.full((1080, 2560, 3), (30, 45, 70)) + noise, 0, 255).astype(np.uint8)
    cv2.rectangle(frame, (1180, 400), (1525, 620), (215, 225, 215), 2)  # the hovered tile
    x0, y0, x1, y1 = 1090, 500, 1600, 640  # the panel, pushed left
    cv2.rectangle(frame, (x0, y0), (x1, y1), (28, 26, 24), -1)
    cv2.rectangle(frame, (x0, y0), (x1, y1), (150, 160, 150), 1)
    # its far end lies over the kiosk's frame, where the border is lost
    cv2.line(frame, (x1, y0 + 8), (x1, y1 - 8), (28, 26, 24), 3)
    cv2.line(frame, (x1 - 60, y1), (x1, y1), (28, 26, 24), 3)
    _put(frame, "Stileron", (x0 + 10, y0 + 30), 0.6, (210, 210, 210), 1)
    quad = find_tooltip(frame, (1270, 489))
    assert quad is not None
    ys = [p[1] for p in quad]
    assert abs(min(ys) - 500) <= 4 and abs(max(ys) - 640) <= 4
    assert abs(min(p[0] for p in quad) - 1090) <= 4


def test_parse_a_full_box_whose_one_reads_as_a_letter(vocab):
    for fill in ("I SCU", "ISCU", "LSCU", "l SCU"):
        r = parse_tooltip(_tooltip_words(fill=fill), vocab)
        assert r.fill.value == 1.0, fill
        assert r.quality.value == 970, fill


def test_a_torn_finder_read_is_tried_again_wider(vocab, monkeypatch):
    """The scrollbar ends the border runs early and the fill chip is left
    outside the quad: one more read with the right edge moved out."""
    from bosun.extract.boxes import pipeline

    narrow = ((100, 100), (300, 100), (300, 170), (100, 170))
    monkeypatch.setattr(pipeline, "find_tooltip", lambda *a, **k: narrow)
    monkeypatch.setattr(pipeline, "guess_tooltip", lambda *a, **k: None)
    whole = parse_tooltip(_tooltip_words(), vocab)
    torn = parse_tooltip(_tooltip_words(fill="--"), vocab)
    assert whole.whole() and not torn.whole()
    monkeypatch.setattr(pipeline, "read_tooltip",
                        lambda crop, v: whole if crop.shape[1] > 260 else torn)
    frame = np.zeros((400, 5120, 3), np.uint8)
    tr = pipeline.read_frame(frame, (90, 90), vocab)
    assert tr is not None and tr.read.whole()
    assert max(p[0] for p in tr.quad) == 300 + pipeline.WIDEN_RIGHT
    # a quad that reads whole is left as the finder drew it
    monkeypatch.setattr(pipeline, "read_tooltip", lambda crop, v: whole)
    assert pipeline.read_frame(frame, (90, 90), vocab).quad == narrow


def test_a_tooltip_is_read_without_the_direction_guess(monkeypatch):
    """The direction classifier turned short words over (`681` → `189`)."""
    from bosun.extract.boxes import tooltip
    from bosun.extract.local_ocr import engine

    seen = {}

    def fake(img, **kw):
        seen.update(kw)
        return [], None

    monkeypatch.setattr(engine, "_rapidocr", lambda: fake)
    tooltip.ocr_tooltip(np.zeros((60, 200, 3), np.uint8))
    assert seen == {"use_cls": False}
    seen.clear()
    engine.run_rapidocr(np.zeros((60, 200, 3), np.uint8))
    assert seen == {"use_cls": True}
