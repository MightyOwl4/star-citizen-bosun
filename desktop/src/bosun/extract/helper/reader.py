"""HelperReader: capture image -> RefineryScreen with helper
provenance, plus the zoomed cell re-read used as a tiebreak."""

from __future__ import annotations

import json
import re

import cv2
import numpy as np

from bosun.extract.helper.client import HelperClient
from bosun.extract.helper.prompt import CELL_PROMPT, PROMPT_VERSION, READ_PROMPT, ROW_PROMPT
from bosun.extract.helper.schema import (
    UNKNOWN,
    digits_schema,
    refinery_schema,
    response_format,
    row_numbers_schema,
)
from bosun.extract.models import Quad, RefineryScreen
from bosun.extract.vision_api import _extract_json, _screen_from_json
from bosun.vocab import Vocab

SOURCE = "helper"
CELL_PAD = 4
CELL_ZOOM = 4


class HelperReader:
    name = SOURCE

    def __init__(self, client: HelperClient, vocab: Vocab, *, constrain: bool = True):
        self._client = client
        self._vocab = vocab
        self._constrain = constrain  # schema-enforced decoding; False = prompt-only

    @property
    def model(self) -> str:
        return self._client.model

    @property
    def client(self) -> HelperClient:
        """The endpoint client, for the other readers built on it (042 boxes)."""
        return self._client

    @property
    def tag(self) -> str:
        return f"{SOURCE}:{self.model}@{PROMPT_VERSION}"

    def read(self, img_bgr: np.ndarray) -> RefineryScreen:
        schema = refinery_schema(self._vocab)
        fmt = response_format(schema, "refinery_screen") if self._constrain else None
        text = self._client.read_image(img_bgr, READ_PROMPT, fmt)
        data = _extract_json(text)
        # UNKNOWN is the enum's escape hatch: a row the model saw but
        # could not name. Keep the row, blank the name — validation
        # marks it MISSING and the merge treats it as a helper-only
        # row for the user to resolve.
        for p in data.get("panels", []):
            for r in p.get("rows", []):
                if r.get("material") == UNKNOWN:
                    r["material"] = ""
        screen = _screen_from_json(data, extractor=SOURCE, source=SOURCE)
        screen.warnings.append(self.tag)
        return screen

    def reread_cell(self, img_bgr: np.ndarray, bbox: Quad) -> str | None:
        """Fresh read of one zoomed cell (never "A or B?": small models
        have position bias). Returns the digits or None."""
        crop = _zoomed_crop(img_bgr, bbox)
        if crop is None:
            return None
        fmt = response_format(digits_schema(), "cell_digits") if self._constrain else None
        text = self._client.read_image(crop, CELL_PROMPT, fmt, max_tokens=16,
                                       max_width=10_000)
        try:
            digits = str(json.loads(text).get("digits", ""))
        except (ValueError, AttributeError):
            digits = text
        digits = re.sub(r"\D", "", digits)
        return digits or None

    def reread_numbers(self, img_bgr: np.ndarray, bbox: Quad) -> list[str] | None:
        """Fresh read of a zoomed strip holding several numbers — the
        fused OCR cell of a row the helper's own read did not produce.
        Returns the digit groups left to right, or None."""
        crop = _zoomed_crop(img_bgr, bbox)
        if crop is None:
            return None
        fmt = response_format(row_numbers_schema(), "row_numbers") if self._constrain else None
        text = self._client.read_image(crop, ROW_PROMPT, fmt, max_tokens=48,
                                       max_width=10_000)
        try:
            numbers = json.loads(text).get("numbers", [])
        except (ValueError, AttributeError):
            numbers = re.findall(r"\d+", text)
        cleaned = [re.sub(r"\D", "", str(n)) for n in numbers]
        cleaned = [n for n in cleaned if n]
        return cleaned or None


def _zoomed_crop(img_bgr: np.ndarray, bbox: Quad) -> np.ndarray | None:
    xs = [p[0] for p in bbox]
    ys = [p[1] for p in bbox]
    x0 = max(0, int(min(xs)) - CELL_PAD)
    x1 = min(img_bgr.shape[1], int(max(xs)) + CELL_PAD)
    y0 = max(0, int(min(ys)) - CELL_PAD)
    y1 = min(img_bgr.shape[0], int(max(ys)) + CELL_PAD)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return None
    return cv2.resize(img_bgr[y0:y1, x0:x1], None, fx=CELL_ZOOM, fy=CELL_ZOOM,
                      interpolation=cv2.INTER_CUBIC)
