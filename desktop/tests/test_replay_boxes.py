"""Replay for boxes (042): truth from both shapes, the corpus walk over
retained sweeps and kiosk fixtures, and the per-field score with the
confident-wrong class."""

import json
from datetime import datetime

import numpy as np

from bosun.extract.boxes.models import BoxRead
from bosun.extract.models import Field, FieldStatus
from bosun.ledger.captures import retain_crops, retain_image, retain_result
from bosun.replay import markdown_table
from bosun.replay.boxes import BoxScore, BoxTruth, load_box_corpus, score_box

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"


def fld(v, conf=0.97, status=FieldStatus.OK):
    return Field(v, "" if v is None else str(v), conf, status, "rapidocr")


def read(material=IRON, quality=970, capacity=1, fill=1.0, empty=False) -> BoxRead:
    """Plain values are wrapped as confident OK fields; a Field passes through."""
    def f(v):
        return v if isinstance(v, Field) else fld(v)

    return BoxRead(material=f(material), quality=f(quality), capacity=f(capacity),
                   fill=f(fill), count=fld(1), empty=empty)


def test_truth_from_both_shapes(vocab):
    t = BoxTruth.from_truth_json({"material": "iron", "quality": 970, "capacity_scu": 1,
                                  "fill_scu": 0.722, "empty": False}, vocab)
    assert (t.material, t.quality, t.capacity, t.fill, t.empty) == (IRON, 970, 1, 0.722, False)
    c = BoxTruth.from_confirmed(read(fill=0.5).to_dict())
    assert (c.material, c.quality, c.capacity, c.fill, c.empty) == (IRON, 970, 1, 0.5, False)


def test_corpus_walks_sweeps_and_fixtures(tmp_path, vocab):
    caps = tmp_path / "caps"
    img = retain_image(np.zeros((8, 8, 3), np.uint8), "sweep", base=caps,
                       now=datetime(2026, 11, 13, 20, 0, 0))
    retain_crops(img, {4: np.zeros((6, 6, 3), np.uint8)})
    box = read()
    box.frame_index = 4
    retain_result(img, "ocr", {"kind": "boxes", "sharpest_cursor": [5, 5],
                               "sharpest_had_tooltip": True})
    retain_result(img, "confirmed", {"kind": "boxes", "boxes": [box.to_dict()]})
    # a refinery capture in the same folder is not a box sample
    ref = retain_image(np.zeros((8, 8, 3), np.uint8), "hotkey", base=caps,
                       now=datetime(2026, 11, 13, 20, 0, 1))
    retain_result(ref, "confirmed", {"station": {"value": "x"}, "panels": []})

    fx = tmp_path / "fixtures" / "4.10.3-LIVE" / "kiosk"
    fx.mkdir(parents=True)
    (fx / "a.png").write_bytes(b"\x89PNG")
    (fx / "a.boxes.truth.json").write_text(json.dumps({
        "cursor": [1, 2], "scale": 1.0, "material": "IRON", "quality": 970,
        "capacity_scu": 1, "fill_scu": 1.0, "empty": False}))
    (fx / "b.png").write_bytes(b"\x89PNG")
    (fx / "b.boxes.truth.json").write_text(json.dumps({"cursor": [3, 4], "tooltip": False}))
    (fx / "orphan.boxes.truth.json").write_text("{}")

    samples = load_box_corpus(caps, tmp_path / "fixtures", vocab)
    names = [s.name for s in samples]
    assert names == ["20261113-200000-sweep/tip4", "20261113-200000-sweep/frame",
                     "fixture:4.10.3-LIVE/a", "fixture:4.10.3-LIVE/b"]
    tip, frame, a, b = samples
    assert tip.is_crop and tip.truth.quality == 970 and tip.cursor is None
    assert not frame.is_crop and frame.cursor == (5, 5) and frame.truth is None
    assert frame.tooltip_expected is True
    assert a.cursor == (1, 2) and a.scale == 1.0 and a.truth.material == IRON
    assert b.truth is None and b.tooltip_expected is False


def test_score_fields_detection_and_the_confident_wrong_class(vocab):
    truth = BoxTruth(IRON, 970, 1, 1.0, False)
    sc = score_box(read(), truth, 0.5, found=True, expected=True)
    m = sc.metrics()
    assert m["boxes_exact"] == 1.0 and m["detection"] == 1.0 and m["confident_wrong_cells"] == 0
    assert m["fill_exact"] == 1.0 and m["empty_exact"] == 1.0

    # wrong quality, confidently: the dangerous class; wrong fill but flagged: fine
    sc = score_box(read(quality=907, fill=fld(0.5, 0.6)), truth, 0.5)
    m = sc.metrics()
    assert m["quality_exact"] == 0.0 and m["confident_wrong_cells"] == 1
    assert m["boxes_exact"] == 0.0 and m["detection"] is None

    # right but highlighted: busywork, counted apart
    sc = score_box(read(quality=fld(970, 0.5)), truth, 0.5)
    assert sc.flagged_right == 1 and sc.boxes_exact == 1

    # fill tolerance, empty truth skips the None fields, emptiness disagreement
    sc = score_box(read(fill=1.0004), truth, 0.1)
    assert sc.field_right["fill"] == 1
    empty_truth = BoxTruth(IRON, None, 1, None, True)
    sc = score_box(read(quality=None, fill=None, empty=True), empty_truth, 0.1)
    assert sc.field_total["quality"] == 0 and sc.boxes_exact == 1
    sc = score_box(read(), empty_truth, 0.1)
    assert sc.empty_right == 0 and sc.boxes_exact == 0

    # the finder lost the box: missed, never scored as read
    sc = score_box(None, truth, 0.1, found=False, expected=True)
    assert sc.missed == 1 and sc.detect_right == 0
    # a detection-only sample
    sc = score_box(None, None, 0.1, found=False, expected=False)
    assert sc.detect_right == 1 and sc.truth_boxes == 0


def test_scores_add_and_tabulate():
    total = BoxScore()
    truth = BoxTruth(IRON, 970, 1, 1.0, False)
    total.add(score_box(read(), truth, 1.0, True, True))
    total.add(score_box(read(quality=907), truth, 1.0, True, True))
    m = total.metrics()
    assert m["samples"] == 2 and m["quality_exact"] == 0.5 and m["boxes_exact"] == 0.5
    table = markdown_table({"ocr": total})
    assert "| quality_exact | 0.500 |" in table
