"""OCR runtimes — the only module that touches RapidOCR / tesseract."""

from __future__ import annotations

from functools import lru_cache

import cv2
import numpy as np

from bosun.extract.models import Quad, WordBox


@lru_cache(maxsize=1)
def _rapidocr():
    from rapidocr_onnxruntime import RapidOCR

    # bounded side lengths keep bursts short while preserving small text
    return RapidOCR(det_limit_side_len=2600, det_limit_type="max")


def run_rapidocr(img_bgr: np.ndarray) -> list[WordBox]:
    result, _elapse = _rapidocr()(img_bgr)
    words: list[WordBox] = []
    for entry in result or []:
        box, text, score = entry
        quad: Quad = tuple((float(p[0]), float(p[1])) for p in box)  # type: ignore[assignment]
        if text and text.strip():
            words.append(WordBox(text=text.strip(), conf=float(score), quad=quad))
    return words


_tesseract_available: bool | None = None


def reread_digits(img_bgr: np.ndarray, bbox: Quad, kind: str = "int") -> tuple[str, float]:
    """Targeted tesseract re-read of a numeric cell: crop, binarize,
    upscale, PSM 7 with a whitelist. Cheap and strong on single lines.
    OPTIONAL: the host may lack the tesseract binary (the dev container
    bundles it) — then this second opinion silently sits out."""
    global _tesseract_available
    if _tesseract_available is False:
        return "", 0.0
    import pytesseract

    xs = [p[0] for p in bbox]
    ys = [p[1] for p in bbox]
    pad = 4
    x0, x1 = max(0, int(min(xs)) - pad), min(img_bgr.shape[1], int(max(xs)) + pad)
    y0, y1 = max(0, int(min(ys)) - pad), min(img_bgr.shape[0], int(max(ys)) + pad)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return "", 0.0
    crop = cv2.cvtColor(img_bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    crop = cv2.resize(crop, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
    _, crop = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    whitelist = {"int": "0123456789", "decimal": "0123456789.", "time": "0123456789hms "}[kind]
    try:
        text = pytesseract.image_to_string(
            crop, config=f"--psm 7 -c tessedit_char_whitelist={whitelist}"
        ).strip()
    except Exception:  # TesseractNotFoundError et al. — sit out
        _tesseract_available = False
        return "", 0.0
    _tesseract_available = True
    return text, (0.9 if text else 0.0)
