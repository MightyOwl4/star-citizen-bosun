"""Sweep retention (042): tooltip crops beside the sweep's image, pruned
with it; a sweep dumped to a folder loads back."""

from datetime import datetime

import numpy as np

from bosun.capture.sweep import Sweep, SweepFrame, dump_sweep, load_sweep
from bosun.ledger.captures import (
    crop_path,
    list_captures,
    prune,
    retain_crops,
    retain_image,
    retain_result,
)


def _img(v=0):
    return np.full((8, 8, 3), v, dtype=np.uint8)


def test_crops_sit_beside_the_image_and_prune_with_it(tmp_path):
    when = datetime(2026, 11, 13, 20, 1, 2)
    path = retain_image(_img(), "sweep", base=tmp_path, now=when)
    assert path.name == "20261113-200102-sweep.png"
    written = retain_crops(path, {3: _img(1), 12: _img(2)})
    assert sorted(p.name for p in written.values()) == [
        "20261113-200102-sweep.tip12.png", "20261113-200102-sweep.tip3.png"]
    retain_result(path, "ocr", {"kind": "boxes"})

    entries = list_captures(tmp_path)
    assert [s for s, _ in entries] == ["20261113-200102-sweep"]
    files = entries[0][1]
    assert set(files) == {"png", "tip3", "tip12", "ocr"}
    assert crop_path(files, 12) == written[12] and crop_path(files, 7) is None

    later = retain_image(_img(), "sweep", base=tmp_path, now=datetime(2026, 11, 13, 20, 5, 0))
    assert prune(tmp_path, keep=1) == 4
    assert [p.name for p in sorted(tmp_path.iterdir())] == [later.name]


def test_retain_crops_without_an_image_is_a_noop():
    assert retain_crops(None, {0: _img()}) == {}


def test_dump_and_load_sweep_round_trip(tmp_path):
    sw = Sweep(frames=[SweepFrame(_img(1), (10, 20), 0.0), SweepFrame(_img(2), (30, 40), 0.25)],
               mode="toggle", ended_by="cap", duration_s=0.5)
    dump_sweep(sw, tmp_path / "sweep")
    assert (tmp_path / "sweep" / "frames.json").exists()
    back = load_sweep(tmp_path / "sweep")
    assert [f.cursor_xy for f in back.frames] == [(10, 20), (30, 40)]
    assert [f.t for f in back.frames] == [0.0, 0.25]
    assert back.frames[1].img[0, 0, 0] == 2
    assert (back.mode, back.ended_by, back.duration_s) == ("toggle", "cap", 0.5)


def test_retain_crops_takes_a_kind_for_the_misses(tmp_path):
    path = tmp_path / "20261114-014423-sweep.png"
    path.write_bytes(b"x")
    written = retain_crops(path, {2: _img(1)}, kind="miss")
    assert written[2].name == "20261114-014423-sweep.miss2.png"
