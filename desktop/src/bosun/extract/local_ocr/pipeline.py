"""Local OCR extractor: scale-normalize → RapidOCR pass → layout →
validate → lazy tesseract re-reads of still-uncertain numeric cells →
re-validate. Boxes are mapped back to original-image coordinates.

Perspective rectification is a gated future upgrade (needs glare/angle
fixtures at native res); near-frontal captures parse without it and the
rank-order layout tolerates mild skew.
"""

from __future__ import annotations

import cv2
import numpy as np

from bosun.extract.local_ocr import engine
from bosun.extract.local_ocr.layout import (
    explode_words,
    find_panels,
    find_station,
    infer_missing_order_numbers,
    is_setup_panel,
    parse_panel,
)
from bosun.extract.models import Field, FieldStatus, Quad, RefineryScreen, WordBox
from bosun.extract.validate import parse_int, validate_screen
from bosun.vocab import Vocab

MAX_WIDTH = 2600
PANEL_ZOOM = 2.5  # second-pass magnification per panel crop


def _enhance(img: np.ndarray) -> np.ndarray:
    """CLAHE on the L channel — the terminal panel is dark and small
    digits vanish at full-frame scale without it."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    lab[:, :, 0] = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(lab[:, :, 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


class LocalOcrExtractor:
    name = "local-ocr"

    def __init__(self, vocab: Vocab, reread: bool = True):
        self._vocab = vocab
        self._reread = reread

    def extract(self, img_bgr: np.ndarray) -> RefineryScreen:
        scale = 1.0
        work = img_bgr
        if img_bgr.shape[1] > MAX_WIDTH:
            scale = MAX_WIDTH / img_bgr.shape[1]
            work = cv2.resize(img_bgr, None, fx=scale, fy=scale,
                              interpolation=cv2.INTER_AREA)
        # pass 1: whole frame — station + panel locations
        words = explode_words(engine.run_rapidocr(work))
        station = find_station(words, work.shape[0])
        bounds = find_panels(words, work.shape[1])
        # pass 2: per-panel crops, zoomed + contrast-enhanced — recovers
        # the small digits the full-frame pass loses on dark panels
        panels = []
        setup_skipped = False
        for left, right in bounds:
            x0 = max(0, int(left))
            x1 = min(work.shape[1], int(right))
            if x1 - x0 < 40:
                continue
            crop = _enhance(work[:, x0:x1])
            crop = cv2.resize(crop, None, fx=PANEL_ZOOM, fy=PANEL_ZOOM,
                              interpolation=cv2.INTER_CUBIC)
            panel_words = [
                WordBox(
                    text=w.text,
                    conf=w.conf,
                    quad=tuple(
                        (p[0] / PANEL_ZOOM + x0, p[1] / PANEL_ZOOM) for p in w.quad
                    ),  # type: ignore[arg-type]
                )
                for w in engine.run_rapidocr(crop)
            ]
            exploded = explode_words(panel_words)
            if is_setup_panel(exploded):
                setup_skipped = True
                continue
            panels.append(parse_panel(exploded))
        panels = [p for p in panels if p.rows or p.order_no.value is not None]
        infer_missing_order_numbers(panels)
        screen = RefineryScreen(station=station, panels=panels, extractor="local-ocr")
        if setup_skipped:
            screen.warnings.append("order-setup panel on screen — ignored")
        validate_screen(screen, self._vocab)
        if self._reread:
            self._reread_uncertain(screen, work)
            validate_screen(screen, self._vocab)
        if scale != 1.0:
            _rescale_boxes(screen, 1.0 / scale)
            screen.warnings.append(f"downscaled ×{scale:.3f} for OCR")
        return screen

    def _reread_uncertain(self, screen: RefineryScreen, img: np.ndarray) -> None:
        """Second opinion for numeric cells validation could not bless."""
        # missing order numbers carry a hunting region (right of the
        # WORK ORDER label) — the lone digit is routinely too small for
        # the full pass, and without a number a new order can't push
        for panel in screen.panels:
            f = panel.order_no
            if f.value is not None or f.bbox is None:
                continue
            text, conf = engine.reread_digits(img, f.bbox, "int")
            value = parse_int(text) if text else None
            # zero-padded hits are the "// DETAILS 01" tags, not orders
            if value is not None and value >= 1 and not text.startswith("0"):
                f.raw, f.value, f.conf = text, value, conf
                f.source = "reread"
                f.status = FieldStatus.LOW_CONF
        infer_missing_order_numbers(screen.panels)
        for panel in screen.panels:
            for row in panel.rows:
                for f in (row.quality, row.yield_cscu, row.todo_cscu, row.done_cscu):
                    if f.bbox is None or f.conf >= 0.85:
                        continue
                    text, conf = engine.reread_digits(img, f.bbox, "int")
                    if not text:
                        continue
                    reread_value = parse_int(text)
                    if reread_value is None:
                        continue
                    if str(reread_value) == str(parse_int(f.raw)):
                        f.conf = max(f.conf, conf + 0.05)  # consensus
                        f.source = "consensus"
                    else:
                        f.raw = text
                        f.value = None  # let validation re-derive
                        f.conf = conf
                        f.source = "tesseract"
                        f.status = FieldStatus.LOW_CONF


def _rescale_boxes(screen: RefineryScreen, factor: float) -> None:
    def scale_quad(q: Quad | None) -> Quad | None:
        if q is None:
            return None
        return tuple((p[0] * factor, p[1] * factor) for p in q)  # type: ignore[return-value]

    def scale_field(f: Field) -> None:
        f.bbox = scale_quad(f.bbox)

    scale_field(screen.station)
    for p in screen.panels:
        scale_field(p.order_no)
        scale_field(p.total_yield_cscu)
        scale_field(p.time_remaining_s)
        for r in p.rows:
            for f in (r.material, r.quality, r.yield_cscu, r.todo_cscu, r.done_cscu):
                scale_field(f)
