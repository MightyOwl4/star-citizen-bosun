"""Extractor protocol + factory.

An extractor turns a screenshot into an UNVALIDATED RefineryScreen —
raw text, best-effort values, backend-honest confidences. The shared
validation layer then snaps/repairs against the domain vocabulary, the
same way for every backend.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    import numpy as np

    from bosun.config import Config
    from bosun.extract.models import RefineryScreen
    from bosun.vocab import Vocab


class RefineryExtractor(Protocol):
    name: str

    def extract(self, img_bgr: np.ndarray) -> RefineryScreen: ...


def make_extractor(config: Config, vocab: Vocab) -> RefineryExtractor:
    """Resolve the configured backend. Imports are lazy so the OCR
    runtime never loads when a vision API is selected (and vice versa)."""
    if config.extractor == "local-ocr":
        from bosun.extract.local_ocr.pipeline import LocalOcrExtractor

        return LocalOcrExtractor(vocab)
    provider = next((p for p in config.providers if p.id == config.extractor), None)
    if provider is None:
        raise ValueError(
            f"unknown extractor '{config.extractor}' — use 'local-ocr' or a "
            f"configured provider id ({[p.id for p in config.providers]})"
        )
    from bosun.extract.vision_api import VisionApiExtractor

    return VisionApiExtractor(provider)
