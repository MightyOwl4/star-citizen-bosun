"""Box capacity vocabulary (042).

A copy of `shared/vocab/box-capacities.json`: the desktop container
mounts only `desktop/`, so the shared file is out of reach at runtime.
`tests/test_boxes_vocab.py` keeps the two equal whenever the repo root
is reachable. A capacity outside the set is a misread by construction.
"""

from __future__ import annotations

CAPACITIES_SCU: tuple[float, ...] = (0.125, 1, 2, 4, 8, 16, 24, 32)
# what the review's error lines offer
CAPACITY_CHOICES = "0.125/1/2/4/8/16/24/32"


def cap_text(value: float | int | None) -> str:
    """A capacity as the dialogs print it: '4', '0.125', '?'."""
    if value is None:
        return "?"
    v = float(value)
    return str(int(v)) if v == int(v) else f"{v:g}"


def is_capacity(value: float | int | None) -> bool:
    return value is not None and float(value) in {float(c) for c in CAPACITIES_SCU}


def snap_capacity(value: float | None, *, tolerance: float = 0.05) -> float | None:
    """The vocabulary entry a read capacity stands for, or None when it
    is not within `tolerance` of any (an OCR'd '4.0' or '4' snaps to 4;
    a '5' snaps to nothing). The eighth gets a tenth of itself: 0.1 is
    not a box."""
    if value is None:
        return None
    for c in CAPACITIES_SCU:
        if abs(float(value) - c) <= min(tolerance, c / 10):
            return c
    return None
