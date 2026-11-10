"""Capture retention (feature 041): image + sidecars per capture,
pruned to the last N, never a dependency of the capture flow."""

from datetime import datetime

import numpy as np

from bosun.ledger.captures import list_captures, prune, retain_image, retain_result


def _img():
    return np.zeros((8, 8, 3), dtype=np.uint8)


def test_retain_writes_png_and_sidecars(tmp_path):
    when = datetime(2026, 11, 9, 18, 56, 35)
    path = retain_image(_img(), "hotkey", base=tmp_path, now=when)
    assert path is not None
    assert path.name == "20261109-185635-hotkey.png"
    assert path.read_bytes()[:4] == b"\x89PNG"

    side = retain_result(path, "confirmed", {"station": {"raw": "RUIN"}})
    assert side is not None and side.name == "20261109-185635-hotkey.confirmed.json"
    retain_result(path, "ocr", {"a": 1})

    stems = list_captures(tmp_path)
    assert [s for s, _ in stems] == ["20261109-185635-hotkey"]
    assert set(stems[0][1]) == {"png", "confirmed", "ocr"}


def test_same_second_captures_get_distinct_stems(tmp_path):
    when = datetime(2026, 11, 9, 18, 56, 35)
    a = retain_image(_img(), "file", base=tmp_path, now=when)
    b = retain_image(_img(), "file", base=tmp_path, now=when)
    c = retain_image(_img(), "file", base=tmp_path, now=when)
    assert len({a.name, b.name, c.name}) == 3
    assert len(list_captures(tmp_path)) == 3


def test_prune_keeps_newest_n_with_their_sidecars(tmp_path):
    for i in range(5):
        p = retain_image(_img(), "hotkey", base=tmp_path,
                         now=datetime(2026, 11, 9, 18, 0, i), keep=100)
        retain_result(p, "ocr", {"i": i})
    removed = prune(tmp_path, keep=2)
    assert removed == 6  # 3 captures × (png + sidecar)
    stems = [s for s, _ in list_captures(tmp_path)]
    assert stems == ["20261109-180003-hotkey", "20261109-180004-hotkey"]
    assert not list(tmp_path.glob("20261109-18000[012]*"))


def test_retain_prunes_as_it_goes(tmp_path):
    for i in range(4):
        retain_image(_img(), "hotkey", base=tmp_path,
                     now=datetime(2026, 11, 9, 18, 0, i), keep=3)
    assert len(list_captures(tmp_path)) == 3


def test_nothing_pruned_under_the_cap(tmp_path):
    for i in range(3):
        retain_image(_img(), "hotkey", base=tmp_path,
                     now=datetime(2026, 11, 9, 18, 0, i), keep=10)
    assert prune(tmp_path, keep=10) == 0
    assert len(list_captures(tmp_path)) == 3


def test_retain_result_without_image_is_a_noop():
    assert retain_result(None, "confirmed", {}) is None


def test_foreign_files_are_ignored(tmp_path):
    (tmp_path / "notes.txt").write_text("x")
    (tmp_path / "random.png").write_bytes(b"\x89PNG")
    retain_image(_img(), "hotkey", base=tmp_path, now=datetime(2026, 11, 9, 18, 0, 0))
    assert len(list_captures(tmp_path)) == 1
    prune(tmp_path, keep=0)
    assert (tmp_path / "notes.txt").exists() and (tmp_path / "random.png").exists()
