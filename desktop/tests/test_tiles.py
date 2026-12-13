"""Tile labels on the kiosk grid (042): quality labels, stack chips,
the grid pitch, pairing a label with its own tile's chip, counts per
quality, the hovered tile's count, and the sharpest-frame pick."""

from __future__ import annotations

import cv2
import numpy as np

from bosun.extract.boxes.tiles import (
    GridTile,
    chip_box,
    count_tiles,
    grid_tiles,
    merge_counts,
    quality_labels,
    reread_chip,
    second_look,
    sharpest,
    stack_chips,
    stack_count_near,
    tile_at,
    tile_cells,
    tile_pitch,
    tiles_per_quality,
)
from conftest import word

PITCH = 350


def label(q: str, col: int, row: int, text: str | None = None):
    """A quality label bottom-left of tile (col, row), 39 px tall."""
    return word(text or f"{q}Q", col * PITCH + 40, row * PITCH + 310, 90, 39)


def chip(n: str, col: int, row: int):
    """A stack chip top-right of tile (col, row), 31 px tall."""
    return word(n, col * PITCH + 300, row * PITCH + 20, 40, 31)


def test_quality_labels_read_the_grid_form_only():
    words = [
        word("874Q", 0, 0), word("970 Q", 0, 50), word("1000Q", 0, 100), word("874O", 0, 150),
        word("970", 0, 200), word("1SCU", 0, 250), word("0/0", 0, 300), word("12345Q", 0, 350),
        word("1200Q", 0, 400), word("PPB-116", 0, 450),
        # the whole-frame read turns the Q into a 0: four digits or more only
        word("8740", 0, 500), word("10000", 0, 550), word("500", 0, 600),
    ]
    assert [lb.quality for lb in quality_labels(words)] == [874, 970, 1000, 874, 874, 1000]
    # the one ambiguous form ("1000": q100 or a q1000 chip) yields to the tooltip's quad
    chip = word("1000", 300, 60)
    tooltip = ((280.0, 40.0), (600.0, 40.0), (600.0, 120.0), (280.0, 120.0))
    assert [lb.quality for lb in quality_labels([chip])] == [100]
    assert quality_labels([chip], exclude=[tooltip]) == []


def test_stack_chips_tolerate_the_lookalikes_the_ocr_returns():
    words = [word("X1", 0, 0), word("X3", 0, 50), word("x12", 0, 100), word("X!", 0, 150),
             word("X?", 0, 200), word("X", 0, 250), word("XRAY", 0, 300), word("X1000", 0, 350)]
    assert [c.count for c in stack_chips(words)] == [1, 3, 12, 1, 1, None]


def test_tile_pitch_comes_from_row_neighbours_then_label_height_then_default():
    chips = [chip("X1", c, 0) for c in range(4)] + [chip("X1", c, 1) for c in range(2)]
    assert tile_pitch(chips) == PITCH
    assert tile_pitch([label("874", c, 0) for c in range(3)]) == PITCH
    assert tile_pitch([label("874", 0, 0)]) == 39 * 9.0
    assert tile_pitch([word("Iron", 0, 0)], default=123.0) == 123.0
    assert tile_pitch([]) is None


def test_a_chip_on_the_elevator_panel_does_not_stretch_the_pitch():
    # 2026-12-13, Everus Harbor: a box on the elevator panel (far left)
    # and one warehouse chip were the only chips read on a row
    words = [word("X1", 1381, 770, 40, 24), word("X1", 3601, 780, 40, 24),
             word("854Q", 2666, 1075, 90, 39), word("854Q", 3385, 1059, 90, 39),
             word("854Q", 3739, 1051, 90, 39)]
    assert 330 <= tile_pitch(words, default=350.0) <= 370
    # with no label to judge by, the default is the yardstick
    assert tile_pitch(words[:2], default=350.0) == 350.0


def test_count_tiles_sums_per_quality_times_the_stack_and_ignores_chips_without_a_label():
    words = [
        label("874", 0, 0), chip("X1", 0, 0),
        label("874", 1, 0), chip("X3", 1, 0),
        label("874", 2, 0), chip("X", 2, 0),  # unread digits → one box
        label("970", 0, 1), chip("X!", 0, 1),
        chip("X1", 1, 1),  # an empty container: chip, no label
        label("517", 2, 1),  # label whose chip the tooltip hides
        word("970", 520, 420), word("1SCU", 700, 420),  # tooltip chips on the grid
    ]
    assert count_tiles(words) == {517: 1, 874: 5, 970: 1}


def test_count_tiles_never_claims_one_chip_twice():
    # two labels 0.6 pitch apart both reach the one chip; the one whose
    # expected spot is nearer wins it, the other counts one
    words = [label("874", 0, 0), word("874Q", 250, 310, 90, 39), word("X3", 400, 20, 40, 31)]
    assert count_tiles(words, pitch=PITCH) == {874: 4}


def test_count_tiles_without_a_pitch_is_empty():
    assert count_tiles([word("Iron", 0, 0)]) == {}


def test_stack_count_near_reads_the_hovered_tiles_chip_only():
    words = [chip("X3", 1, 1), chip("X1", 0, 1), chip("X1", 1, 0), chip("X1", 2, 1),
             chip("X", 2, 0)]
    centre = (1 * PITCH + 175, 1 * PITCH + 175)
    assert stack_count_near(words, centre, PITCH) == 3
    # the cursor near the tile's top-right corner still sees its own chip
    assert stack_count_near(words, (1 * PITCH + 330, 1 * PITCH + 30), PITCH) == 3
    assert stack_count_near(words, (2 * PITCH + 175, 175), PITCH) is None  # unread digits
    assert stack_count_near(words, (175, 175), PITCH) is None  # tile (0,0) has no chip
    assert stack_count_near([], centre, PITCH) is None


def test_merge_counts_takes_the_max_per_quality():
    assert merge_counts([{874: 3, 970: 1}, {874: 4}, {517: 2}]) == {517: 2, 874: 4, 970: 1}
    assert merge_counts([]) == {}


def test_sharpest_prefers_the_unblurred_frame():
    rng = np.random.default_rng(1)
    sharp = rng.integers(0, 255, (200, 300, 3), np.uint8)
    blurred = cv2.GaussianBlur(sharp, (9, 9), 0)
    assert sharpest([blurred, sharp, blurred]) == 1


def test_tile_cells_merge_a_label_seen_twice_and_tile_at_places_any_spot_on_the_tile():
    p = 350
    words = [word("874Q", 40, 310, 90, 39), word("874Q", 43, 312, 90, 39),  # one label, two frames
             word("965Q", 40 + p, 310, 90, 39), word("870Q", 40, 310 + p, 90, 39)]
    cells = tile_cells(words, p)
    assert len(cells) == 3
    assert [round(c[0]) for c in cells] == [86, 435, 85]  # row 0 left to right, then row 1
    lx, ly = cells[0]
    # the field case: two hovers 225 px apart on one tile
    assert tile_at(cells, (lx + 165, ly - 115), p) == 0
    assert tile_at(cells, (lx - 17, ly - 247), p) == 0
    assert tile_at(cells, (lx + 165 + p, ly - 115), p) == 1  # the next column
    assert tile_at(cells, (lx + 165, ly - 115 + p), p) == 2  # the next row
    assert tile_at(cells, (lx + 165, ly - 115 + 2 * p), p) is None  # off the grid
    assert tile_at([], (10, 10), p) is None


def test_grid_tiles_union_frames_and_take_the_smallest_chip_read():
    """Field, 2026-11-14: one frame read a chip as X10 (q796: 1 of 10
    tiles) and hid an 870 label under the tooltip (3 of 2 tiles)."""
    p = 350
    a = [word("796Q", 40, 310, 90, 39), word("X10", 300, 20, 50, 31),
         word("870Q", 40 + p, 310, 90, 39), word("X1", 300 + p, 20, 40, 31)]
    b = [word("796Q", 42, 311, 90, 39), word("X1", 300, 20, 40, 31),
         word("870Q", 40 + p, 310, 90, 39), word("X1", 300 + p, 20, 40, 31),
         word("870Q", 40 + 2 * p, 310, 90, 39), word("X1", 300 + 2 * p, 20, 40, 31)]
    tiles = grid_tiles([(a, []), (b, [])], p)
    assert [(t.quality, t.count) for t in tiles] == [(796, 1), (870, 1), (870, 1)]
    assert tiles_per_quality(tiles) == {796: 1, 870: 2}
    # one frame alone keeps the stack a true X3 reads
    c = [word("874Q", 40, 310, 90, 39), word("X3", 300, 20, 40, 31)]
    assert tiles_per_quality(grid_tiles([(c, [])], p)) == {874: 3}


def test_a_label_with_a_speck_after_its_q_or_its_q_under_a_tooltip_still_reads():
    """Field 2026-11-14: `510Q°` (a speck) failed the label form, and the
    q698 tile's `Q` sat under the tooltip's left border so its label
    read as a bare `698` — the tile went uncounted both ways. Bare
    digits elsewhere are still not labels."""
    quad = ((3384, 1019), (3858, 1019), (3858, 1153), (3384, 1153))
    ws = [word("510Q°", 2640, 1085, 90, 28), word("698", 3315, 1100, 72, 28),
          word("869", 3550, 1110, 50, 28), word("698", 2000, 1100, 72, 28),
          word("5100", 2300, 1085, 90, 28)]
    labels = quality_labels(ws, [quad])
    assert [(lb.quality, round(lb.xy[0])) for lb in labels] == [
        (510, 2685), (698, 3351), (510, 2345)]
    # no quad to end at: the bare digits are not labels
    assert [lb.quality for lb in quality_labels(ws)] == [510, 510]


def test_an_unread_chip_gets_a_zoomed_second_look():
    """Field 2026-11-14 (Dolivine gems, two `X 3` tiles): whole-frame OCR
    read the chips as `EX` or not at all. The chip's spot is known from
    the label; a zoomed crop there reads it; a frame whose tooltip covers
    the spot is skipped; the first frame that reads settles it."""
    p = 350
    img = np.zeros((700, 1050, 3), np.uint8)
    lb = (40.0, 310.0)
    x0, y0, x1, y1 = chip_box(lb, p)
    assert x0 < 40 + 0.65 * p < x1 and y0 < 310 - 0.8 * p < y1
    shapes = []

    def reader(crop):
        shapes.append(crop.shape)
        return [word("X 3", 10, 10, 60, 30)]

    assert reread_chip(img, lb, p, reader) == 3
    assert shapes[0][0] == 3 * (y1 - max(0, y0)) and shapes[0][1] == 3 * (x1 - x0)
    assert reread_chip(img, lb, p, lambda c: [word("EX", 10, 10, 40, 30)]) is None
    split = [word("X", 10, 10, 20, 30), word("3", 40, 10, 20, 30)]
    assert reread_chip(img, lb, p, lambda c: split) == 3
    assert reread_chip(img, lb, p, lambda c: []) is None

    tiles = [GridTile(lb, 886, 1), GridTile((40.0 + p, 310.0), 577, 1),
             GridTile((40.0 + 2 * p, 310.0), 577, 2, True)]
    covering = ((x0 - 5.0, y0 - 5.0), (x1 + 5.0, y0 - 5.0),
                (x1 + 5.0, y1 + 5.0), (x0 - 5.0, y1 + 5.0))
    calls = []

    def r3(crop):
        calls.append(1)
        return [word("X3", 10, 10, 40, 30)]

    out = second_look(tiles, [(img, [covering]), (img, [])], p, r3)
    assert [(t.quality, t.count, t.read) for t in out] == [(886, 3, True), (577, 3, True),
                                                           (577, 2, True)]
    assert len(calls) == 2  # tile 1 from the second frame only; tile 2 from the first
    still = second_look(tiles, [(img, [])], p, lambda c: [])
    assert [(t.count, t.read) for t in still] == [(1, False), (1, False), (2, True)]
