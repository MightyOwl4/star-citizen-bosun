"""Replay scoring (feature 041): truth loading from both shapes, the
corpus walk, and the per-class metrics on screens with known errors."""

import json

import cv2
import numpy as np

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
    missing_field,
)
from bosun.replay import Score, Truth, load_corpus, markdown_table, score_screen

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
CORUNDUM = "4236c16b-c47f-4083-9e26-4313733f2326"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

TRUTH_JSON = {
    "station": "RUIN STATION", "panels_truncated": False,
    "panels": [
        {"order_no": 1, "completed": True, "total_yield_cscu": 636, "time_remaining_s": None,
         "rows": [
             {"material": "STILERON", "quality": 330, "yield_cscu": 253, "todo_cscu": 0,
              "done_cscu": 253},
             {"material": "CORUNDUM", "quality": 793, "yield_cscu": 54, "todo_cscu": 0,
              "done_cscu": 54},
         ]},
    ],
}


def fld(v, conf=0.97, status=FieldStatus.OK, raw=None):
    return Field(v, str(v) if raw is None else raw, conf, status, "rapidocr")


def row(m, q, y, t, d, **kw):
    return MaterialRow(material=fld(m), quality=fld(q, **kw), yield_cscu=fld(y),
                       todo_cscu=fld(t), done_cscu=fld(d))


def screen(rows, order=1, order_conf=0.97, station=RUIN):
    return RefineryScreen(
        station=fld(station), extractor="x",
        panels=[WorkOrderPanel(order_no=fld(order, order_conf), rows=rows,
                               total_yield_cscu=fld(636.0), time_remaining_s=fld(None, raw=""),
                               completed=True)],
    )


def test_truth_from_hand_written_json(vocab):
    t = Truth.from_truth_json(TRUTH_JSON, vocab)
    assert t.station == RUIN
    assert t.panels[0].rows[0].material == STILERON
    assert t.panels[0].rows[1] .material == CORUNDUM
    assert t.panels[0].rows[0].done_cscu == 253


def test_truth_from_confirmed_sidecar():
    data = screen([row(STILERON, 330, 253, 0, 253)]).to_dict()
    t = Truth.from_confirmed(data)
    assert t.station == RUIN and t.panels[0].order_no == 1
    assert t.panels[0].rows[0].quality == 330 and t.panels[0].completed


def test_perfect_read_scores_perfect(vocab):
    truth = Truth.from_truth_json(TRUTH_JSON, vocab)
    sc = score_screen(screen([row(STILERON, 330, 253, 0, 253), row(CORUNDUM, 793, 54, 0, 54)]),
                      truth, 1.5)
    m = sc.metrics()
    assert m["rows_exact"] == 1.0 and m["parasite_rows"] == 0 and m["missed_rows"] == 0
    assert m["quality_exact"] == 1.0 and m["done_exact"] == 1.0
    assert m["confident_wrong_cells"] == 0 and m["flagged_right_cells"] == 0
    assert m["order_correct"] == 1.0 and m["order_false_flag"] == 0.0
    assert m["station_match"] == 1.0 and m["s_per_capture"] == 1.5


def test_failure_classes_are_counted_separately(vocab):
    truth = Truth.from_truth_json(TRUTH_JSON, vocab)
    parasite = MaterialRow(material=Field(None, "ESULTS", 0.0, FieldStatus.UNMATCHED, "rapidocr"),
                           quality=fld(2, 0.5, FieldStatus.LOW_CONF), yield_cscu=missing_field(),
                           todo_cscu=missing_field(), done_cscu=missing_field())
    fused = MaterialRow(material=fld(CORUNDUM),
                        quality=Field(None, "79354", 0.6, FieldStatus.LOW_CONF, "merged-digits"),
                        yield_cscu=missing_field(), todo_cscu=missing_field(),
                        done_cscu=missing_field())
    # STILERON quality transposed AND confident: the dangerous class
    s = screen([row(STILERON, 303, 253, 0, 253), fused, parasite], order_conf=0.6)
    sc = score_screen(s, truth, 2.0)
    m = sc.metrics()
    assert m["parasite_rows"] == 1
    assert m["missed_rows"] == 0  # CORUNDUM paired by material despite the fused cell
    assert m["fused_unsplit"] == 1
    assert m["quality_exact"] == 0.0  # 303 wrong, fused None wrong
    assert m["confident_wrong_cells"] == 1  # the transposed 303 at conf 0.97
    assert m["rows_exact"] == 0.0
    assert m["order_correct"] == 1.0 and m["order_false_flag"] == 1.0  # right but amber


def test_flagged_right_is_the_busywork_class(vocab):
    truth = Truth.from_truth_json(TRUTH_JSON, vocab)
    s = screen([row(STILERON, 330, 253, 0, 253, conf=0.5, status=FieldStatus.LOW_CONF),
                row(CORUNDUM, 793, 54, 0, 54)])
    m = score_screen(s, truth, 1.0).metrics()
    assert m["rows_exact"] == 1.0 and m["flagged_right_cells"] == 1


def test_missing_row_and_wrong_station(vocab):
    truth = Truth.from_truth_json(TRUTH_JSON, vocab)
    s = screen([row(STILERON, 330, 253, 0, 253)], station="nope")
    m = score_screen(s, truth, 1.0).metrics()
    assert m["missed_rows"] == 1 and m["station_match"] == 0.0


def test_scores_aggregate_and_render(vocab):
    truth = Truth.from_truth_json(TRUTH_JSON, vocab)
    total = Score()
    total.add(score_screen(screen([row(STILERON, 330, 253, 0, 253),
                                   row(CORUNDUM, 793, 54, 0, 54)]), truth, 1.0))
    total.add(score_screen(screen([row(STILERON, 330, 253, 0, 253)]), truth, 3.0))
    m = total.metrics()
    assert m["captures"] == 2 and m["s_per_capture"] == 2.0
    assert m["rows_truth"] == 4 and m["rows_exact"] == 0.75 and m["missed_rows"] == 1
    table = markdown_table({"ocr": total, "merged": Score()})
    assert table.splitlines()[0] == "| metric | ocr | merged |"
    assert "| rows_exact | 0.750 | — |" in table


def test_corpus_discovery_from_both_sources(tmp_path, vocab):
    captures = tmp_path / "captures"
    captures.mkdir()
    img = np.zeros((4, 4, 3), dtype=np.uint8)
    cv2.imwrite(str(captures / "20261109-180000-hotkey.png"), img)
    (captures / "20261109-180000-hotkey.confirmed.json").write_text(
        json.dumps(screen([row(STILERON, 330, 253, 0, 253)]).to_dict()), encoding="utf-8")
    (captures / "20261109-180100-hotkey.png").write_bytes(b"")  # no confirmed sidecar: skipped
    fixtures = tmp_path / "fixtures" / "4.10.2-LIVE" / "refinery"
    fixtures.mkdir(parents=True)
    cv2.imwrite(str(fixtures / "ruin.png"), img)
    (fixtures / "ruin.truth.json").write_text(json.dumps(TRUTH_JSON), encoding="utf-8")
    (fixtures / "orphan.truth.json").write_text("{}", encoding="utf-8")  # no image: skipped

    corpus = load_corpus(captures, tmp_path / "fixtures", vocab)
    assert [s.name for s in corpus] == ["20261109-180000-hotkey", "fixture:4.10.2-LIVE/ruin"]
    assert corpus[0].truth.station == RUIN and corpus[1].truth.panels[0].rows[1].quality == 793
