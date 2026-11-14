"""Box capacity vocabulary (042).

A copy of `shared/vocab/box-capacities.json`: the desktop container
mounts only `desktop/`, so the shared file is out of reach at runtime.
`tests/test_boxes_vocab.py` keeps the two equal whenever the repo root
is reachable. A capacity outside the set is a misread by construction.
"""

from __future__ import annotations

CAPACITIES_SCU: tuple[int, ...] = (1, 2, 4, 8, 16, 24, 32)


def is_capacity(value: float | int | None) -> bool:
    return value is not None and float(value) in {float(c) for c in CAPACITIES_SCU}


def snap_capacity(value: float | None, *, tolerance: float = 0.05) -> int | None:
    """The vocabulary entry a read capacity stands for, or None when it
    is not within `tolerance` of any (an OCR'd '4.0' or '4' snaps to 4;
    a '5' snaps to nothing)."""
    if value is None:
        return None
    for c in CAPACITIES_SCU:
        if abs(float(value) - c) <= tolerance:
            return c
    return None
