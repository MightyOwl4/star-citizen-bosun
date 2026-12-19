"""read_capture (feature 041): both readers in parallel, helper
failure degrades to OCR-only, merged screen is NOT re-validated."""

import time

import numpy as np

from bosun.extract.helper.pipeline import read_capture, read_helper
from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
)

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
BOX = ((10.0, 10.0), (50.0, 10.0), (50.0, 22.0), (10.0, 22.0))
OBOX = ((60.0, 10.0), (80.0, 10.0), (80.0, 22.0), (60.0, 22.0))  # the order number
IMG = np.zeros((20, 20, 3), dtype=np.uint8)


def _screen(quality, qconf, source, completed=False):
    def fld(v, raw=None, conf=qconf, box=BOX if source == "rapidocr" else None):
        return Field(v, str(v) if raw is None else raw, conf, FieldStatus.LOW_CONF, source, box)

    row = MaterialRow(material=fld(None, "STILERON"), quality=fld(quality),
                      yield_cscu=fld(217), todo_cscu=fld(214), done_cscu=fld(3))
    panel = WorkOrderPanel(order_no=fld(1, box=OBOX if source == "rapidocr" else None),
                           rows=[row], total_yield_cscu=fld(None, ""),
                           time_remaining_s=fld(None, ""), completed=completed)
    return RefineryScreen(station=fld(None, "RUIN STATION"), panels=[panel],
                          extractor="local-ocr" if source == "rapidocr" else "helper")


class FakeOcr:
    name = "local-ocr"

    def __init__(self, quality=968, conf=0.6):
        self.quality, self.conf = quality, conf

    def extract(self, img):
        return _screen(self.quality, self.conf, "rapidocr")


class FakeHelper:
    tag = "helper:qwen3-vl:8b@041.1"

    def __init__(self, quality=896, delay=0.0, fail=None, cell="896", order="1"):
        self.quality, self.delay, self.fail, self.cell = quality, delay, fail, cell
        self.order = order
        self.cells = []  # tiebreak re-reads (the order-number re-read is kept apart)
        self.orders = []
        self.reads = []  # the images handed to read(): panel crops, banner crop

    def read(self, img):
        if self.delay:
            time.sleep(self.delay)
        if self.fail:
            raise self.fail
        self.reads.append(img.shape)
        return _screen(self.quality, 0.9, "helper")

    def reread_cell(self, img, bbox):
        if bbox == OBOX:
            self.orders.append(bbox)
            return self.order
        self.cells.append(bbox)
        return self.cell


def test_ocr_only_when_no_helper(vocab):
    out = read_capture(IMG, FakeOcr(), vocab)
    assert not out.engaged and out.helper is None and out.report is None
    assert out.readers_line().endswith("helper off")
    assert out.header_line() == "read by OCR only (vision helper off)"
    # validated: material resolved, yield row arithmetic blessed
    row = out.screen.panels[0].rows[0]
    assert row.material.value == STILERON
    assert row.yield_cscu.value == 217 and row.yield_cscu.status is FieldStatus.OK


def test_both_readers_merge_and_tiebreak(vocab):
    helper = FakeHelper(quality=896, cell="896")
    out = read_capture(IMG, FakeOcr(quality=968, conf=0.6), vocab, helper)
    assert out.engaged and not out.helper_error
    assert out.helper is not None and out.report is not None
    q = out.screen.panels[0].rows[0].quality
    # OCR 968 is off-tier (UNMATCHED after validation), helper 896 is a
    # tier: helper pre-filled, OCR offered, tiebreak sided with helper,
    # and the cell is STILL highlighted (no re-validation blessed it)
    assert q.value == 896 and q.alt is not None and q.alt[0] == 968
    assert q.source == "tiebreak→helper"
    assert q.conf < 0.9 and q.status is FieldStatus.LOW_CONF
    assert helper.cells == [BOX]
    assert out.screen.extractor == "local-ocr+helper"
    line = out.readers_line()
    assert line.startswith("ocr ") and "helper:qwen3-vl:8b@041.1" in line and "disagreed 1" in line
    assert out.header_line().startswith("read by OCR + qwen3-vl")
    assert "1 disagreement" in out.header_line()
    assert out.ocr["extractor"] == "local-ocr" and out.helper["extractor"] == "helper"


def test_helper_exception_degrades_to_ocr_only(vocab):
    out = read_capture(IMG, FakeOcr(), vocab, FakeHelper(fail=ConnectionError("refused")))
    assert out.engaged and out.helper_error.startswith("ConnectionError")
    assert out.helper is None and out.report is None
    assert out.screen.extractor == "local-ocr"
    assert any("OCR only" in w for w in out.screen.warnings)
    assert "FAILED" in out.readers_line()
    assert out.header_line().startswith("read by OCR only — helper failed")


def test_helper_timeout_degrades_to_ocr_only(vocab):
    out = read_capture(IMG, FakeOcr(), vocab, FakeHelper(delay=1.5), helper_timeout_s=0.1)
    assert out.helper_error.startswith("timed out")
    assert out.screen.extractor == "local-ocr"


def test_tiebreak_errors_are_swallowed(vocab):
    class Flaky(FakeHelper):
        def reread_cell(self, img, bbox):
            raise RuntimeError("boom")

    out = read_capture(IMG, FakeOcr(quality=968, conf=0.6), vocab, Flaky(quality=896))
    q = out.screen.panels[0].rows[0].quality
    assert q.value == 896 and q.source == "ocr≠helper"  # unchanged by the failed tiebreak
    assert out.report.tiebreaks[0][3] is None



def test_helper_reads_panel_crops_from_ocr_geometry(vocab):
    big = np.zeros((400, 400, 3), dtype=np.uint8)
    helper = FakeHelper()
    out = read_capture(big, FakeOcr(), vocab, helper)
    # one crop per OCR panel (boxes 10..80 x 10..22, pad 40 → 0..120 x 0..62)
    # and one banner crop for the station; never the whole frame
    assert helper.reads[0] == (62, 120, 3)
    assert len(helper.reads) == 2 and all(s != big.shape for s in helper.reads)
    # the order number is a fresh digit read of OCR's box, so it can agree
    assert helper.orders == [OBOX]
    assert out.screen.panels[0].order_no.value == 1
    assert out.screen.panels[0].order_no.source == "agreed"
    assert any("1 panel crop" in w for w in out.screen.warnings)


def test_the_whole_frame_never_goes_to_the_helper_without_ocr_panels(vocab):
    # F-37: with no panel there is nothing to crop, and a frame that is
    # not known to be a refinery screen stays on this machine — the
    # helper is not asked at all, and the capture says why
    class BlankOcr(FakeOcr):
        def extract(self, img):
            s = _screen(968, 0.6, "rapidocr")
            s.panels = []
            return s

    helper = FakeHelper()
    out = read_capture(IMG, BlankOcr(), vocab, helper)
    assert helper.reads == [] and helper.cells == [] and helper.orders == []
    assert out.helper is None and out.report is None and not out.engaged
    assert out.screen.panels == [] and out.screen.extractor == "local-ocr"
    assert out.helper_skipped == "OCR found no refinery panel"
    assert out.header_line() == ("read by OCR only — vision helper not asked: "
                                 "OCR found no refinery panel")
    assert out.readers_line().endswith("helper not asked: OCR found no refinery panel")
    assert any("not asked" in w for w in out.warnings)
    # the reader behind it holds the same line on its own (the replay harness calls it)
    blank = BlankOcr().extract(IMG)
    assert read_helper(IMG, blank, helper).panels == [] and helper.reads == []
