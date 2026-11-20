"""OCR runtimes — the only module that touches RapidOCR / tesseract."""

from __future__ import annotations

import os
import shutil
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from bosun.extract.models import Quad, WordBox


def tesseract_path() -> str | None:
    """Where the optional tesseract binary is, or None. pytesseract calls
    the bare command, so PATH decides — but the UB Mannheim installer
    (and winget) never touch PATH, so the default folder is checked too
    and, when found there, told to pytesseract. The owner's own machine
    ran without the second opinion for four months this way."""
    found = shutil.which("tesseract")
    if found:
        return found
    default = (Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
               / "Tesseract-OCR" / "tesseract.exe")
    if default.is_file():
        import pytesseract

        pytesseract.pytesseract.tesseract_cmd = str(default)
        return str(default)
    return None


def extractor_status(extractor: str) -> str:
    """The window's and tray's extractor line, with the second opinion's
    presence spelled out for the one extractor that uses it."""
    if extractor != "local-ocr":
        return extractor
    return f"{extractor} · tesseract {'found' if tesseract_path() else 'not found'}"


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
    xs = [p[0] for p in bbox]
    ys = [p[1] for p in bbox]
    pad = 4
    x0, x1 = max(0, int(min(xs)) - pad), min(img_bgr.shape[1], int(max(xs)) + pad)
    y0, y1 = max(0, int(min(ys)) - pad), min(img_bgr.shape[0], int(max(ys)) + pad)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return "", 0.0
    gray = cv2.cvtColor(img_bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    whitelist = {"int": "0123456789", "decimal": "0123456789.", "time": "0123456789hms "}[kind]
    if _tesseract_available is not False:
        import pytesseract

        crop = cv2.resize(gray, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        _, binary = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        try:
            text = pytesseract.image_to_string(
                binary, config=f"--psm 7 -c tessedit_char_whitelist={whitelist}"
            ).strip()
            _tesseract_available = True
            if text:
                return text, 0.9
        except Exception:  # TesseractNotFoundError et al.
            _tesseract_available = False
    # tesseract absent OR blank (thin lone digits routinely defeat its
    # binarized pass) — rapidocr over a 6x zoom is the second chance;
    # measured on the MIC-L5 order digit: tesseract 0/4 PSMs, rapidocr
    # reads it at conf 0.83
    crop = cv2.resize(gray, None, fx=6, fy=6, interpolation=cv2.INTER_CUBIC)
    words = run_rapidocr(cv2.cvtColor(crop, cv2.COLOR_GRAY2BGR))
    raw = "".join(w.text for w in sorted(words, key=lambda w: w.left))
    if kind in ("int", "decimal"):
        # lone thin glyphs come back as lookalike letters — repair them
        raw = raw.translate(str.maketrans("OoIl|SZBGqA", "00111528694"))
    text = "".join(ch for ch in raw if ch in whitelist)
    return text, (0.75 if text else 0.0)
