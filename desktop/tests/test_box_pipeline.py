"""read_sweep (042) with fake readers: tiles from cursor clusters, the
grid's counts and coverage warnings, empties skipped, the helper
once per tile with failure degrading to OCR-only, the location
ladder (header → remembered → none), and the sidecars."""

from __future__ import annotations

import time

import numpy as np

from bosun.capture.sweep import Sweep, SweepFrame
from bosun.extract.boxes.helper import read_from_json
from bosun.extract.boxes.models import BoxRead
from bosun.extract.boxes.pipeline import TooltipRead, header_location, read_sweep
from bosun.extract.models import Field, FieldStatus
from conftest import word

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"
PITCH = 350
QUAD = ((0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0))


def label(q, col, row):
    return word(f"{q}Q", col * PITCH + 40, row * PITCH + 310, 90, 39)


def chip(n, col, row):
    return word(n, col * PITCH + 300, row * PITCH + 20, 40, 31)


def centre(col, row):
    return (col * PITCH + 175, row * PITCH + 175)


# two 874 tiles on the top row, one 970 tile below; all single boxes
GRID = [label("874", 0, 0), chip("X1", 0, 0), label("874", 1, 0), chip("X1", 1, 0),
        label("970", 0, 1), chip("X1", 0, 1)]
A, B, C = centre(0, 0), centre(1, 0), centre(0, 1)


def frame(cursor, t=0.0):
    return SweepFrame(np.zeros((40, 40, 3), np.uint8), cursor, t)


def ocr_read(material=IRON, quality=970, capacity=1, fill=1.0, empty=False,
             conf=0.95) -> BoxRead:
    def f(v):
        status = FieldStatus.OK if v is not None else FieldStatus.MISSING
        return Field(v, "" if v is None else str(v), conf, status, "rapidocr")

    return BoxRead(material=f(material), quality=f(quality), capacity=f(capacity),
                   fill=f(fill), count=Field(1, "", 1.0, FieldStatus.OK, ""), empty=empty)


class Tiles:
    """A fake frame reader: a tooltip wherever the cursor is within a
    tile's reach, read by that tile's factory (per visit)."""

    def __init__(self, tiles: dict[tuple[int, int], object]):
        self.tiles = tiles
        self.visits: dict[tuple[int, int], int] = {}

    def __call__(self, img, cursor, vocab, scale):
        for xy, factory in self.tiles.items():
            if abs(xy[0] - cursor[0]) <= 100 and abs(xy[1] - cursor[1]) <= 100:
                n = self.visits[xy] = self.visits.get(xy, 0) + 1
                read = factory(n) if callable(factory) else factory
                crop = np.full((10, 10, 3), hash(xy) % 255, np.uint8)
                return TooltipRead(-1, QUAD, crop, read)
        return None


def grid(img):
    return list(GRID)


def sweep(cursors):
    return Sweep(frames=[frame(c, i * 0.25) for i, c in enumerate(cursors)],
                 ended_by="release", duration_s=0.25 * len(cursors))


def test_two_tiles_three_frames_each_become_two_boxes(vocab):
    tiles = Tiles({A: lambda n: ocr_read(quality=874), C: lambda n: ocr_read(quality=970)})
    cursors = [A, (A[0] + 5, A[1] - 3), A, (C[0] - 4, C[1]), C, C]
    out = read_sweep(sweep(cursors), vocab, frame_reader=tiles, grid_reader=grid)
    s = out.screen
    assert [b.quality.value for b in s.boxes] == [874, 970]
    assert s.tiles_per_quality == {874: 2, 970: 1}
    assert s.warnings == ["1 of 2 tiles of q874 hovered"]
    assert out.frames == 6 and out.tooltips == 6 and out.tiles == 3
    assert out.readers_line().endswith("6 tooltips / 3 tiles")
    assert s.extractor == "boxes:rapidocr"
    assert set(out.crops) == {b.frame_index for b in s.boxes}


def test_a_misread_frame_is_outvoted(vocab):
    tiles = Tiles({A: lambda n: ocr_read(quality=847 if n == 2 else 874)})
    out = read_sweep(sweep([A, A, A]), vocab, frame_reader=tiles, grid_reader=grid)
    assert [b.quality.value for b in out.screen.boxes] == [874]
    assert out.screen.boxes[0].quality.alt == (847, "vote")


def test_empty_boxes_are_skipped_and_counted(vocab):
    tiles = Tiles({A: ocr_read(quality=874), B: ocr_read(quality=None, fill=None, empty=True)})
    out = read_sweep(sweep([A, B]), vocab, frame_reader=tiles, grid_reader=grid)
    assert len(out.screen.boxes) == 1 and out.screen.empties_skipped == 1
    assert "1 empty box skipped" in out.screen.warnings


def test_other_items_are_passed_over_not_shown_red(vocab):
    sweater = ocr_read(material=None, quality=None, capacity=None, fill=None)
    sweater.capacity.raw = "Capacity: 1000 µSCU"
    tiles = Tiles({A: ocr_read(quality=874), B: sweater})
    out = read_sweep(sweep([A, B]), vocab, frame_reader=tiles, grid_reader=grid)
    assert [b.quality.value for b in out.screen.boxes] == [874]
    assert out.screen.others_skipped == 1 and out.screen.empties_skipped == 0
    assert "1 other item skipped (not boxes)" in out.screen.warnings
    assert out.screen.to_dict()["others_skipped"] == 1


def test_a_stacked_tile_multiplies_and_covers_its_tiles(vocab):
    stacked = [label("874", 0, 0), chip("X3", 0, 0)]
    tiles = Tiles({A: ocr_read(quality=874)})
    out = read_sweep(sweep([A, A]), vocab, frame_reader=tiles, grid_reader=lambda img: stacked)
    box = out.screen.boxes[0]
    assert (box.count.value, box.count.source) == (3, "tile")
    assert out.screen.tiles_per_quality == {874: 3}
    assert out.screen.warnings == []


def test_more_hovered_than_tiles_and_unlabelled_qualities_warn(vocab):
    tiles = Tiles({A: ocr_read(quality=874), B: ocr_read(quality=874),
                   C: ocr_read(quality=517)})
    one = [label("874", 0, 0), chip("X1", 0, 0)]
    out = read_sweep(sweep([A, B, C]), vocab, frame_reader=tiles, grid_reader=lambda img: one)
    assert out.screen.warnings == ["2 boxes hovered, 1 tile of q874",
                                   "q517 hovered, no tile label read"]


def test_no_tooltip_and_no_frames(vocab):
    out = read_sweep(sweep([A, B]), vocab, frame_reader=Tiles({}), grid_reader=grid)
    assert out.screen.boxes == []
    assert out.screen.warnings[0] == "no tooltip found in 2 frames"
    empty = read_sweep(Sweep(), vocab, remembered=("RUIN STATION", RUIN))
    assert empty.screen.warnings == ["no frames captured"]
    assert empty.screen.location_source == "remembered"


# ---- helper -----------------------------------------------------------------


class FakeHelper:
    tag = "helper:qwen3-vl:8b@042.1"

    def __init__(self, vocab, quality=874, delay=0.0, fail=None):
        self.vocab, self.quality, self.delay, self.fail = vocab, quality, delay, fail
        self.reads = 0

    def read(self, crop):
        self.reads += 1
        if self.delay:
            time.sleep(self.delay)
        if self.fail:
            raise self.fail
        return read_from_json({"material": "IRON", "quality": self.quality, "capacity_scu": 1,
                               "fill_scu": 1, "empty": False}, self.vocab)


def test_helper_reads_once_per_tile_and_agreement_lifts(vocab):
    tiles = Tiles({A: lambda n: ocr_read(quality=874), B: lambda n: ocr_read(quality=874)})
    helper = FakeHelper(vocab)
    out = read_sweep(sweep([A, A, A, B, B]), vocab, helper, frame_reader=tiles, grid_reader=grid)
    assert helper.reads == 2
    assert all(b.quality.source == "agreed" for b in out.screen.boxes)
    assert out.engaged and not out.helper_error
    assert out.screen.extractor == "boxes:rapidocr+helper"
    assert out.helper is not None and len(out.helper["boxes"]) == 2
    assert out.header_line().startswith("read by OCR + qwen3-vl:8b")
    # the OCR sidecar keeps OCR's provenance, untouched by the merge
    assert out.ocr["boxes"][0]["quality"]["source"] == "rapidocr"


def test_helper_disagreement_pins_and_failure_degrades(vocab):
    tiles = Tiles({A: ocr_read(quality=874)})
    out = read_sweep(sweep([A]), vocab, FakeHelper(vocab, quality=907),
                     frame_reader=tiles, grid_reader=grid)
    q = out.screen.boxes[0].quality
    assert q.source == "ocr≠helper" and {q.value, q.alt[0]} == {874, 907}

    tiles = Tiles({A: ocr_read(quality=874)})
    out = read_sweep(sweep([A]), vocab, FakeHelper(vocab, fail=RuntimeError("boom")),
                     frame_reader=tiles, grid_reader=grid)
    assert out.helper_error.startswith("RuntimeError")
    assert out.screen.boxes[0].quality.source == "rapidocr"
    assert any(w.startswith("helper RuntimeError") for w in out.screen.warnings)
    assert out.screen.extractor == "boxes:rapidocr"
    assert "FAILED" in out.readers_line()


def test_helper_timeout_keeps_ocr(vocab):
    tiles = Tiles({A: ocr_read(quality=874), B: ocr_read(quality=874)})
    out = read_sweep(sweep([A, B]), vocab, FakeHelper(vocab, delay=0.3),
                     frame_reader=tiles, grid_reader=grid, helper_timeout_s=0.05)
    assert out.helper_error.startswith("timed out")
    assert [b.quality.source for b in out.screen.boxes] == ["rapidocr", "rapidocr"]


# ---- location ---------------------------------------------------------------


def test_location_ladder_header_then_remembered_then_none(vocab):
    tiles = Tiles({A: ocr_read(quality=874)})
    header = [word("PERSONAL", 10, 10, 100, 20), word("INVENTORY -", 120, 10, 120, 20),
              word("RUIN STATION", 10, 40, 200, 30)]
    out = read_sweep(sweep([A]), vocab, remembered=("ICARUS", "x"),
                     frame_reader=tiles, grid_reader=lambda img: header + GRID)
    assert out.screen.location_source == "header"
    assert out.screen.location.value == RUIN and out.screen.location.source == "header"

    placeholder = [word("PERSONAL INVENTORY -", 10, 10, 220, 20), word("LOCATION", 10, 40, 150, 30)]
    out = read_sweep(sweep([A]), vocab, remembered=("RUIN STATION", RUIN),
                     frame_reader=tiles, grid_reader=lambda img: placeholder + GRID)
    assert out.screen.location_source == "remembered"
    assert out.screen.location.value == RUIN and out.screen.location.source == "remembered"

    out = read_sweep(sweep([A]), vocab, frame_reader=tiles, grid_reader=grid)
    assert out.screen.location is None and out.screen.location_source == "none"


def test_header_location_reads_a_fused_or_unknown_name(vocab):
    fused = [word("PERSONAL INVENTORY - RUIN STATION", 10, 10, 400, 20)]
    assert header_location(fused, vocab).value == RUIN
    unknown = [word("PERSONAL INVENTORY -", 10, 10, 220, 20), word("ELSEWHERE", 10, 40, 150, 30)]
    assert header_location(unknown, vocab) is None
    assert header_location([], vocab) is None


def test_a_stack_that_overshoots_the_tiles_doubts_its_chip(vocab):
    """`X1` read as `X7` at the kiosk's edge (2026-11-14): seven boxes
    hovered against eleven tiles plus five singles — the chip count
    turns amber; a stack that fits its tiles is left alone."""
    from bosun.extract.boxes.pipeline import _doubt_stacks_over_the_tiles

    seven = ocr_read(quality=874)
    seven.count = Field(7, "X7", 0.9, FieldStatus.OK, "tile")
    singles = [ocr_read(quality=874) for _ in range(5)]
    _doubt_stacks_over_the_tiles([seven, *singles], {874: 11})
    assert seven.count.status == FieldStatus.LOW_CONF
    assert all(b.count.status == FieldStatus.OK for b in singles)
    three = ocr_read(quality=874)
    three.count = Field(3, "X3", 0.9, FieldStatus.OK, "tile")
    _doubt_stacks_over_the_tiles([three], {874: 3})
    assert three.count.status == FieldStatus.OK


def test_pages_sum_their_tiles_and_keep_their_reads_apart(vocab):
    """Two pages of the same screen: the grid read twice and summed,
    the same cursor spot on each page voted as two boxes."""
    tiles = Tiles({A: lambda n: ocr_read(quality=874)})  # a fresh read per visit
    frames = [frame(A, 0.0), SweepFrame(np.zeros((40, 40, 3), np.uint8), A, 0.5, page=2)]
    out = read_sweep(Sweep(frames=frames, mode="dwell", ended_by="done", duration_s=0.5),
                     vocab, frame_reader=tiles, grid_reader=lambda img: GRID)
    one_page = read_sweep(sweep([A]), vocab, frame_reader=tiles, grid_reader=lambda img: GRID)
    assert out.screen.tiles_per_quality == {q: 2 * n
                                            for q, n in one_page.screen.tiles_per_quality.items()}
    assert len(out.screen.boxes) == 2 and [b.page for b in out.screen.boxes] == [1, 2]
    assert out.ocr["pages"] == 2 and set(out.ocr["tiles_by_page"]) == {"1", "2"}


def test_the_sidecar_logs_every_frame_and_the_misses_keep_their_window(vocab):
    """Evidence for the field (2026-11-14): a frame that read nothing
    leaves its finder window as a crop and a log line; a frame that read
    leaves the raw fields it read."""
    tiles = Tiles({A: ocr_read(quality=874, fill=0.336)})
    big = SweepFrame(np.zeros((400, 600, 3), np.uint8), (300, 200), 0.5)  # no tile near
    sw = Sweep(frames=[frame(A, 0.0), big], mode="dwell", ended_by="done", duration_s=0.5)
    out = read_sweep(sw, vocab, frame_reader=tiles, grid_reader=lambda img: GRID)
    log = out.ocr["frame_reads"]
    assert [e["found"] for e in log] == [True, False]
    assert log[0]["fill"] == "0.336" and log[0]["quality"] == "874" and "text" in log[0]
    assert log[1]["cursor"] == [300, 200] and "window" in log[1]
    assert set(out.misses) == {1}
    x0, y0, x1, y1 = log[1]["window"]
    assert out.misses[1].shape[:2] == (y1 - y0, x1 - x0)
    assert out.torn == {}
    # the grid frames (sharpest, first, last of the page) and their words
    assert out.grid_frames == [0, 1]
    assert set(out.ocr["grid_words"]) == {"0", "1"}
    assert [w[0] for w in out.ocr["grid_words"]["0"]] == [w.text for w in GRID]
    assert all(len(w) == 4 for w in out.ocr["grid_words"]["0"])


def test_a_torn_read_keeps_the_finder_window_too(vocab):
    """2026-11-28: a scrollbar taken for the tooltip's right side cut
    the fill's unit off eleven reads of one tile, and none kept a pixel
    — the finder's failures are exactly the ones to collect. A torn
    read (found, a field unread) leaves its window like a miss does,
    apart from the misses."""
    torn = ocr_read(quality=874, fill=0.336)
    torn.fill = Field(None, "0.138", 0.0, FieldStatus.MISSING, "rapidocr")
    tiles = Tiles({A: torn})
    big = SweepFrame(np.zeros((400, 600, 3), np.uint8), A, 0.0)  # room for a window
    sw = Sweep(frames=[big], mode="dwell", ended_by="done", duration_s=0.5)
    out = read_sweep(sw, vocab, frame_reader=tiles, grid_reader=lambda img: GRID)
    log = out.ocr["frame_reads"]
    assert log[0]["found"] is True and log[0]["fill_status"] == "missing"
    assert out.misses == {} and set(out.torn) == {0}
    x0, y0, x1, y1 = log[0]["window"]
    assert out.torn[0].shape[:2] == (y1 - y0, x1 - x0)


def test_a_partial_box_never_stacks_whatever_the_chip_says(vocab):
    """Field, 2026-11-14: the Agricium tile's `X1` OCR'd as `X10`; the box
    inside is at 0.189 of 1 SCU, and a partial box is always alone."""
    ten = [label("796", 0, 0), chip("X10", 0, 0), label("874", 1, 0), chip("X3", 1, 0)]
    tiles = Tiles({A: ocr_read(quality=796, fill=0.189), B: ocr_read(quality=874)})
    out = read_sweep(sweep([A, B]), vocab, frame_reader=tiles, grid_reader=lambda img: ten)
    by_q = {b.quality.value: b for b in out.screen.boxes}
    assert by_q[796].count.value == 1 and by_q[796].count.status == FieldStatus.REPAIRED
    assert by_q[874].count.value == 3  # a full stack keeps its chip
    assert out.screen.tiles_per_quality == {796: 1, 874: 3}
    assert out.screen.warnings == []


def test_a_disputed_quality_is_settled_by_the_ores_tiers_then_the_grid(vocab):
    """Field 2026-11-14: OCR 998, the helper 866, the tiebreak sided with
    OCR; Titanium has no 998 tier. The tier reading is shown, flagged,
    the other still one click away. Both tiers: the grid's labels decide
    (907 is an iron tier the grid does not show; 874 it does)."""
    from bosun.extract.boxes.merge import settle_quality
    from bosun.extract.helper.merge import DISAGREE

    tiles = Tiles({A: ocr_read(quality=998)})
    out = read_sweep(sweep([A]), vocab, FakeHelper(vocab, quality=874),
                     frame_reader=tiles, grid_reader=grid)
    q = out.screen.boxes[0].quality
    assert (q.value, q.raw, q.source, q.status) == (874, "874", "tier→helper", FieldStatus.LOW_CONF)
    assert q.alt == (998, "ocr") and q.conf <= 0.85

    tiles = Tiles({A: ocr_read(quality=907)})
    out = read_sweep(sweep([A]), vocab, FakeHelper(vocab, quality=874),
                     frame_reader=tiles, grid_reader=grid)
    q = out.screen.boxes[0].quality
    assert (q.value, q.source) == (874, "grid→helper") and q.alt == (907, "ocr")

    # the shown reading being the tier, or neither, nothing moves
    f = Field(874, "874", 0.95, FieldStatus.LOW_CONF, DISAGREE, alt=(998, "helper"))
    settle_quality(f, (874, 907), {874: 1})
    assert (f.value, f.source, f.alt) == (874, DISAGREE, (998, "helper"))
    f = Field(991, "991", 0.95, FieldStatus.LOW_CONF, DISAGREE, alt=(998, "helper"))
    settle_quality(f, (874, 907), {874: 1})
    assert (f.value, f.source) == (991, DISAGREE)
    f = Field(991, "991", 0.95, FieldStatus.OK, "agreed")
    settle_quality(f, (874,), {874: 1})
    assert f.value == 991


def test_a_gems_chip_the_frame_missed_is_reread_or_its_count_is_unread(vocab):
    """Field 2026-11-14 (Dolivine, two `X 3` tiles): whole-frame OCR read
    the chips as `EX` or not at all and the gems pushed as one each. The
    chip gets a zoomed second look; unread even then, a gem's count is
    unknown — the review asks, nothing pushes as one."""
    labels_only = [label("874", 0, 0), label("970", 1, 0)]
    big = Sweep(frames=[SweepFrame(np.zeros((400, 800, 3), np.uint8), A, 0.0),
                        SweepFrame(np.zeros((400, 800, 3), np.uint8), B, 0.25)],
                ended_by="release", duration_s=0.5)

    def gem(q):
        return ocr_read(quality=q, capacity=0.001, fill=0.001)

    out = read_sweep(big, vocab, frame_reader=Tiles({A: gem(874), B: gem(970)}),
                     grid_reader=lambda im: list(labels_only),
                     chip_reader=lambda crop: [word("X 3", 10, 10, 60, 30)])
    assert [(b.quality.value, b.count.value, b.count.raw) for b in out.screen.boxes] \
        == [(874, 3, "X3"), (970, 3, "X3")]
    assert out.screen.tiles_per_quality == {874: 3, 970: 3}

    out = read_sweep(big, vocab, frame_reader=Tiles({A: gem(874)}),
                     grid_reader=lambda im: list(labels_only), chip_reader=lambda crop: [])
    c = out.screen.boxes[0].count
    assert (c.value, c.raw, c.status) == (None, "X?", FieldStatus.MISSING)
    # an ore box on an unread tile is still one box (boxes never stack)
    out = read_sweep(big, vocab, frame_reader=Tiles({A: ocr_read(quality=874)}),
                     grid_reader=lambda im: list(labels_only), chip_reader=lambda crop: [])
    assert out.screen.boxes[0].count.value == 1
