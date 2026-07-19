"""Golden tests over the real screenshot fixtures — full local-OCR
pipeline including RapidOCR. Slow; marked `ocr`.

The fixtures are COMPRESSED JPGs of a dim in-world terminal — worst
case input. The contract they pin: every row the pipeline can prove is
exact (tier constants + arithmetic corroboration); anything degraded
beyond recovery is FLAGGED (low confidence / unresolved values), never
emitted as a confident wrong number. Native-resolution captures parse
fully; these prove the floor."""

import cv2
import pytest

from bosun.extract.local_ocr.pipeline import LocalOcrExtractor
from bosun.extract.models import FieldStatus
from bosun.extract.validate import validate_screen
from conftest import IMAGES

TUNGSTEN = "60f116f4-c02a-45b2-9ded-333747795124"
STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
ICARUS = "54ab7b59-e808-43c4-9e5b-fbfaa03eb3d5"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

pytestmark = pytest.mark.ocr


def parse(name, vocab):
    img = cv2.imread(str(IMAGES / name))
    assert img is not None, f"fixture missing: {name}"
    screen = LocalOcrExtractor(vocab).extract(img)
    validate_screen(screen, vocab)
    return screen


def as_tuple(r):
    return (r.material.value, r.quality.value, r.yield_cscu.value,
            r.todo_cscu.value, r.done_cscu.value)


def is_flagged(r) -> bool:
    """Degraded rows must be visibly uncertain for the confirm dialog."""
    fields = (r.quality, r.yield_cscu, r.todo_cscu, r.done_cscu)
    return any(f.value is None or f.conf < 0.7 for f in fields)


def test_icarus_single_order(vocab):
    screen = parse("icarus_1order.png", vocab)
    assert screen.station.value == ICARUS
    assert len(screen.panels) == 1
    panel = screen.panels[0]
    # the order glyph is unreadable in this capture, and with no other
    # anchored panel there is nothing to infer from: a lone panel can
    # be ANY order after horizontal scroll (seen live at Ruin), so the
    # honest answer is MISSING — the dialog's Order cell takes the fix
    assert panel.order_no.value is None
    assert panel.order_no.status is FieldStatus.MISSING
    assert len(panel.rows) == 2
    for row in panel.rows:
        assert row.material.value == TUNGSTEN
        # this dim, compressed capture loses row digits: exact parse or
        # honestly flagged — NEVER a confident wrong value
        assert as_tuple(row) in {
            (TUNGSTEN, 858, 253, 249, 4),
            (TUNGSTEN, 902, 73, 73, 1),
        } or is_flagged(row)
    assert panel.total_yield_cscu.value == 5.58
    assert panel.time_remaining_s.value == 12 * 60 + 57


def test_ruin_three_orders(vocab):
    screen = parse("ruin_3orders.png", vocab)
    assert screen.station.value == RUIN
    assert len(screen.panels) == 3
    assert [p.order_no.value for p in screen.panels] == [1, 2, 3]
    all_rows = [r for p in screen.panels for r in p.rows]
    assert len(all_rows) == 5
    exact = {as_tuple(r) for r in all_rows}
    # four of five rows recover exactly from this fixture
    assert (STILERON, 330, 1652, 1439, 213) in exact
    assert (STILERON, 681, 484, 474, 10) in exact
    assert (STILERON, 972, 102, 100, 2) in exact
    assert (STILERON, 330, 1687, 1681, 6) in exact
    # the q517 row's digit run is corrupted in the JPG: exact or flagged
    fifth = [r for r in all_rows if as_tuple(r) not in {
        (STILERON, 330, 1652, 1439, 213),
        (STILERON, 681, 484, 474, 10),
        (STILERON, 972, 102, 100, 2),
        (STILERON, 330, 1687, 1681, 6),
    }]
    assert all(
        as_tuple(r) in {(STILERON, 517, 217, 214, 4), (STILERON, 517, 218, 214, 4)}
        or is_flagged(r)
        for r in fifth
    )
    times = [p.time_remaining_s.value for p in screen.panels]
    assert times == [11 * 3600 + 29 * 60, 1 * 3600 + 20 * 60, 4 * 3600 + 42 * 60]
