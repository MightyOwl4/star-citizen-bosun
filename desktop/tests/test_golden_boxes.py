"""Golden tests over the Lorville freight-elevator fixtures (042): the
real OCR runtime finds and reads the box tooltip on the warehouse panel
crops. Slow; marked `ocr`.

Fixtures are native-resolution crops of the warehouse panel (1531 ×
1133 of a 5120 × 2160 frame), so sizes are scaled from the crop's
width as the finder scales from the frame's."""

from pathlib import Path

import cv2
import pytest

from bosun.extract.boxes.pipeline import read_frame
from bosun.extract.boxes.tiles import count_tiles, stack_count_near, tile_pitch, tile_words
from bosun.extract.boxes.tooltip import crop_tooltip, find_tooltip, guess_tooltip, read_tooltip
from bosun.extract.models import FieldStatus

KIOSK = Path(__file__).parent.parent / "fixtures" / "4.10.3-LIVE" / "kiosk"
IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
LARANITE = "7f4599b0-a2b2-4178-8c7e-13292054ab20"

pytestmark = pytest.mark.ocr


def _load(name):
    img = cv2.imread(str(KIOSK / name))
    assert img is not None, f"fixture missing: {name}"
    return img


def test_full_iron_box_reads_material_quality_capacity_fill(vocab):
    img = _load("lorville_iron_full_warehouse.png")
    # a native-resolution crop: the finder gets the frame's scale, not the crop's;
    # the cursor is not in the screenshot — placed by the corner rule (tooltip
    # top-left ≈ 660, 585)
    quad = find_tooltip(img, (645, 570), scale=1.0)
    assert quad is not None, "tooltip not found"
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert r.material.value == IRON
    assert r.quality.value == 970
    assert r.capacity.value == 1
    assert r.fill.value == 1.0
    assert not r.empty
    assert r.fill.status is FieldStatus.OK


def test_empty_container_reads_as_empty(vocab):
    img = _load("lorville_iron_empty_warehouse.png")
    quad = find_tooltip(img, (575, 340), scale=1.0)  # tooltip top-left ≈ 592, 355
    assert quad is not None, "tooltip not found"
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert r.empty
    assert r.capacity.value == 1
    assert r.fill.value is None
    assert r.material.value == IRON


def test_grid_counts_tiles_per_quality_and_the_hovered_stack():
    words = tile_words(_load("lorville_iron_full_warehouse.png"))
    pitch = tile_pitch(words)
    assert pitch is not None and 320 <= pitch <= 380, pitch
    # four 874Q tiles and the hovered 970Q one; the tooltip hides nothing here
    assert count_tiles(words, pitch) == {874: 4, 970: 1}
    assert stack_count_near(words, (645, 570), pitch) == 1


def test_closer_slanted_kiosk_reads_and_counts(vocab):
    """The second field test's frame: the player closer (pitch ~380),
    the panel slanted ~2°, the tooltip over the next column, the whole
    frame read for labels (the Q comes back as 0)."""
    img = _load("lorville_iron_midcol_warehouse.png")
    quad = find_tooltip(img, (1160, 610), scale=1.0)
    assert quad is not None, "tooltip not found"
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert (r.material.value, r.quality.value) == (IRON, 970)
    assert (r.capacity.value, r.fill.value) == (1, 1.0)
    # the cursor inside the panel (right-constrained case) finds it too
    assert find_tooltip(img, (1260, 690), scale=1.0) is not None
    words = tile_words(img)
    pitch = tile_pitch(words)
    assert pitch is not None and 360 <= pitch <= 400, pitch
    # one 874Q label hides under the tooltip; the tooltip's own "970" chip is not a label
    assert count_tiles(words, pitch, [quad]) == {874: 4, 970: 1}


def test_grid_without_ore_counts_nothing():
    words = tile_words(_load("lorville_items_warehouse.png"))
    assert count_tiles(words) == {}


def test_far_slanted_kiosk_from_the_recording_reads_a_partial_box(vocab):
    """The 2026-11-13 evening miss: a ShadowPlay frame at 0.8 scale, the
    kiosk seen from the side so the border leans ~4 %. The straight-run
    opening erased the one-pixel line; the tilt band keeps it."""
    img = _load("lorville_iron_partial_slanted_video.png")
    quad = find_tooltip(img, (329, 265), scale=0.8)
    assert quad is not None, "tooltip not found"
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    assert abs(min(xs) - 349) <= 6 and abs(min(ys) - 282) <= 6, quad
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert r.material.value == IRON
    assert r.quality.value == 874
    assert r.capacity.value == 1
    assert r.fill.value == 0.333
    assert not r.empty


def test_bottom_row_tooltip_a_hair_beyond_the_old_cursor_margin(vocab):
    """2026-11-14 02:12: forty-five shots on the bottom row read 'no
    tooltip' while the tooltip stood 31 px right of the cursor and the
    containment margin was 30. Its fill chip also OCRs as `0.336 S0U`."""
    img = _load("lorville_riccite_bottom_row_miss.png")
    quad = find_tooltip(img, (200, 150), scale=1.0)
    assert quad is not None, "tooltip not found"
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    assert abs(min(xs) - 231) <= 6 and abs(min(ys) - 176) <= 6, quad
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert r.quality.value == 870
    assert r.capacity.value == 1
    assert r.fill.value == 0.336
    assert not r.empty


def test_tooltip_whose_top_border_runs_through_the_ore_icon(vocab):
    """2026-11-14 04:40: ten misses on one tile. The cursor sat high on
    the tile, the tooltip's top border crossed the bright ore icon, and
    the merged blob failed the thin-line filter. Thick blobs are now
    stripped before the line search."""
    img = _load("lorville_iron_icon_on_border.png")
    quad = find_tooltip(img, (200, 200), scale=1.0)
    assert quad is not None, "tooltip not found"
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    assert abs(min(xs) - 234) <= 6 and abs(min(ys) - 222) <= 6, quad
    assert abs(max(xs) - 739) <= 8, quad  # the whole border, not the icon-cut segment
    r = read_tooltip(crop_tooltip(img, quad), vocab)
    assert r.material.value == IRON and r.quality.value == 874
    assert r.capacity.value == 1 and r.fill.value == 0.333


def test_tooltip_over_a_bright_crystal_is_read_where_the_cursor_says_it_is(vocab):
    """2026-11-14 10:46: eighteen misses on one Laranite tile. The cursor
    sat high on the tile and the translucent tooltip lay over the next
    tile's bright crystal: its border there is a step in the crystal's
    brightness, not a line on the panel, and the line finder paired
    nothing. The fallback reads the panel where the cursor says it is,
    each edge snapped to the border runs that are visible."""
    img = _load("lorville_laranite_crystal_under_tooltip.png")
    tr = read_frame(img, (480, 172), vocab, scale=1.0)
    assert tr is not None, "tooltip not read"
    xs = [p[0] for p in tr.quad]
    ys = [p[1] for p in tr.quad]
    assert abs(min(xs) - 503) <= 8 and abs(min(ys) - 200) <= 8, tr.quad
    assert abs(max(xs) - 989) <= 10 and abs(max(ys) - 336) <= 8, tr.quad
    r = tr.read
    assert r.whole()
    assert r.material.value == LARANITE
    assert r.quality.value == 510
    assert r.capacity.value == 1
    assert r.fill.value == 0.009


def test_the_guess_never_invents_a_box_where_no_tooltip_is(vocab):
    """The guessed quad exists for any cursor; only a whole read proves
    a tooltip. Off a tile the crop holds grid labels at best."""
    img = _load("lorville_iron_full_warehouse.png")
    quad = guess_tooltip(img, (300, 300), scale=1.0)
    assert quad is not None
    assert not read_tooltip(crop_tooltip(img, quad), vocab).whole()
    black = img * 0
    assert read_frame(black, (300, 300), vocab, scale=1.0) is None
