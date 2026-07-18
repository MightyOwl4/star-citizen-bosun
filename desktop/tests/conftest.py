import json
from pathlib import Path

import pytest

from bosun.extract.models import WordBox
from bosun.vocab import Vocab

FIXTURES = Path(__file__).parent / "fixtures"
IMAGES = Path(__file__).parent.parent / "fixtures" / "4.9.0-LIVE" / "refinery"


@pytest.fixture(scope="session")
def vocab() -> Vocab:
    return Vocab.from_dict(json.loads((FIXTURES / "vocab.json").read_text()))


def word(text: str, x: float, y: float, w: float = 60, h: float = 16,
         conf: float = 0.95) -> WordBox:
    return WordBox(
        text=text,
        conf=conf,
        quad=((x, y), (x + w, y), (x + w, y + h), (x, y + h)),
    )


def icarus_words() -> list[WordBox]:
    """Synthetic replica of the single-order Icarus screen layout."""
    return [
        # top banner strip
        word("// REFINERY SYSTEM C47.02", 40, 10, 200, 12),
        word("MIC-L5 MODERN ICARUS STATION", 40, 30, 320, 24),
        word("REFINEMENT CENTER", 500, 20, 180, 14),
        # panel title + order
        word("PROCESSING", 700, 60, 140, 22),
        word("WORK ORDER", 620, 95, 100, 12),
        word("1", 740, 95, 12, 12),
        # table header
        word("MATERIALS YIELDED (CSCU)", 620, 120, 180, 11),
        word("QUALITY", 820, 120, 60, 11),
        word("YIELD", 890, 120, 40, 11),
        word("TO DO", 940, 120, 40, 11),
        word("DONE", 990, 120, 38, 11),
        # rows
        word("TUNGSTEN", 640, 150, 90, 14),
        word("858", 830, 150, 30, 14),
        word("253", 895, 150, 30, 14),
        word("249", 945, 150, 30, 14),
        word("4", 1000, 150, 12, 14),
        word("TUNGSTEN", 640, 180, 90, 14),
        word("902", 830, 180, 30, 14),
        word("73", 895, 180, 24, 14),
        word("73", 945, 180, 24, 14),
        word("1", 1000, 180, 12, 14),
        # footer
        word("YIELD", 630, 400, 46, 13),
        word("5.58 cSCU", 900, 400, 80, 16),
        word("// PROCESSING", 630, 440, 100, 10),
        word("TIME REMAINING", 630, 470, 120, 13),
        word("12m 57s", 900, 470, 80, 16),
    ]
