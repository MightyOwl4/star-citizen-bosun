"""Golden test over the first NATIVE-resolution fixture (4K PNG, Ruin,
two completed orders, 2026-11-09) — the live parasite-row case that
motivated feature 041. Slow; marked `ocr`.

Contract (same as the compressed fixtures): every emitted row is
either exactly right or visibly flagged; a parasite row (panel
furniture read as a material) must never arrive as a confident
commodity. The exact-row count is reported, not asserted — the replay
harness tracks it, the vision helper is meant to move it."""

import json
from pathlib import Path

import cv2
import pytest

from bosun.extract.local_ocr.pipeline import LocalOcrExtractor
from bosun.extract.validate import validate_screen
from bosun.replay import Truth, score_screen

FIXTURE = Path(__file__).parent.parent / "fixtures" / "4.10.2-LIVE" / "refinery"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

pytestmark = pytest.mark.ocr


def test_native_two_completed_orders(vocab):
    img = cv2.imread(str(FIXTURE / "ruin_2completed_native.png"))
    assert img is not None
    truth = Truth.from_truth_json(
        json.loads((FIXTURE / "ruin_2completed_native.truth.json").read_text(encoding="utf-8")),
        vocab,
    )
    screen = LocalOcrExtractor(vocab).extract(img)
    validate_screen(screen, vocab)

    assert screen.station.value == RUIN
    assert len(screen.panels) == 2
    assert all(p.completed for p in screen.panels)
    assert [p.order_no.value for p in screen.panels] == [1, 2]

    sc = score_screen(screen, truth, 0.0)
    m = sc.metrics()
    # the one hard rule for a reader of numbers
    assert m["confident_wrong_cells"] == 0, m
    # a parasite row may exist only as an obviously unresolved row
    for panel in screen.panels:
        for row in panel.rows:
            if row.material.value is None:
                assert row.quality.conf < 0.9 or row.quality.value is None
    # the corpus floor on this capture: most rows recover exactly at
    # native resolution; if this drops, the OCR path regressed
    assert m["rows_exact"] >= 0.5, m
