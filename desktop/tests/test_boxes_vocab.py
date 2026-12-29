"""Box capacity vocabulary (042): the desktop copy equals the shared file."""

import json
from pathlib import Path

import pytest

from bosun.extract.boxes.vocab import CAPACITIES_SCU, is_capacity, snap_capacity

SHARED = Path(__file__).resolve().parents[2] / "shared" / "vocab" / "box-capacities.json"


def test_copy_matches_shared_vocab():
    if not SHARED.exists():
        pytest.skip("repo root not mounted (desktop/ only); the copy is checked on the host")
    shared = json.loads(SHARED.read_text(encoding="utf-8"))
    assert tuple(shared["capacities_scu"]) == CAPACITIES_SCU


def test_set_is_the_eight_box_sizes():
    assert CAPACITIES_SCU == (0.125, 1, 2, 4, 8, 16, 24, 32)


def test_is_capacity_accepts_floats_and_rejects_others():
    assert is_capacity(4)
    assert is_capacity(4.0)
    assert not is_capacity(5)
    assert not is_capacity(None)


def test_snap_capacity_tolerates_ocr_noise_but_not_a_wrong_size():
    assert snap_capacity(4.0) == 4
    assert snap_capacity(3.97) == 4
    assert snap_capacity(24.04) == 24
    assert snap_capacity(5) is None
    assert snap_capacity(None) is None


def test_the_eighth_snaps_tightly_and_prints_as_a_decimal():
    from bosun.extract.boxes.vocab import cap_text
    assert snap_capacity(0.125) == 0.125 and snap_capacity(0.13) == 0.125
    assert snap_capacity(0.1) is None and snap_capacity(0.2) is None
    assert is_capacity(0.125)
    assert cap_text(0.125) == "0.125" and cap_text(4.0) == "4" and cap_text(None) == "?"
