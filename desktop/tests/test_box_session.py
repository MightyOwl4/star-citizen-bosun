"""The collecting session (042): shots read at once with a status
line, the grid read from the first shot, progress per quality, and
the sweep the shots add up to."""

from __future__ import annotations

import numpy as np

from bosun.extract.boxes.session import BOX, EMPTY, NONE, OTHER, BoxSession
from conftest import word
from test_box_pipeline import GRID, PITCH, A, B, C, Tiles, ocr_read

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"


def img():
    return np.zeros((40, 40, 3), np.uint8)


def test_shots_are_read_at_once_with_a_line_each(vocab):
    tiles = Tiles({A: ocr_read(quality=874, fill=0.5), B: ocr_read(quality=None, fill=None,
                                                                   empty=True)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    a = s.add_shot(img(), A, 0.5)
    assert a.status == BOX and a.line == "IRON · q874 · 1 SCU · 0.5"
    b = s.add_shot(img(), B, 1.0)
    assert b.status == EMPTY and "skipped" in b.line
    n = s.add_shot(img(), (10, 10), 1.5)
    assert n.status == NONE and n.read is None
    other = ocr_read(material=None, quality=None, capacity=None, fill=None)
    other.material.raw = "Good Gift Sweater Blue"
    s.frame_reader = Tiles({C: other})
    o = s.add_shot(img(), C, 2.0)
    assert o.status == OTHER and o.line == "not a box: Good Gift Sweater Blue"
    assert s.summary() == "4 stops · 1 box · 1 empty · 1 other · 1 no tooltip"
    assert s.boxes == 1 and [sh.index for sh in s.shots] == [0, 1, 2, 3]
    assert a.read.frame_index == 0 and a.read.tile_xy == A


def test_grid_from_the_first_shot_drives_progress(vocab):
    tiles = Tiles({A: ocr_read(quality=874), C: ocr_read(quality=970)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    assert s.tiles == {}
    s.add_shot(img(), A, 0.0)
    assert s.tiles == {874: 2, 970: 1} and s.pitch == PITCH
    assert s.progress_lines() == ["q874: 1 of 2 tiles", "q970: 0 of 1 tile"]
    s.add_shot(img(), (A[0] + 5, A[1] - 3), 0.5)  # the same tile again: counts once
    s.add_shot(img(), C, 1.0)
    assert s.progress_lines() == ["q874: 1 of 2 tiles", "q970: 1 of 1 tile"]
    assert s.hovered() == {874: 1, 970: 1}


def test_unlabelled_quality_shows(vocab):
    tiles = Tiles({A: ocr_read(quality=517)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    assert s.add_shot(img(), A, 0.0).status == BOX
    assert s.progress_lines()[-1] == "q517: 1 hovered, no tile label read"


def test_a_torn_read_is_a_miss_to_retry_not_a_box(vocab):
    """Field 2026-11-14: a panel cut at its left edge read "aranite"
    with no quality, twice at one rest. Such a shot is a miss (the
    watcher shoots the rest again, the buzz only when it gives up),
    and a whole retry lifts the stop."""
    reads = [ocr_read(quality=None, fill=None), ocr_read(quality=874, fill=0.5)]
    tiles = Tiles({A: lambda n: reads[n - 1]})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    shot = s.add_shot(img(), A, 0.0, stop=1)
    assert shot.status == NONE and shot.read is reads[0]
    assert shot.line == ("half a tooltip — quality, fill unread; hold still "
                         "or hover lower on the tile")
    assert s.boxes == 0 and s.stops() == {1: NONE}
    again = s.add_shot(img(), A, 0.6, stop=1)
    assert again.status == BOX and s.stops() == {1: BOX} and s.boxes == 1


def test_to_sweep_carries_every_frame_in_order(vocab):
    tiles = Tiles({A: ocr_read(quality=874)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    assert s.to_sweep().frames == []
    s.add_shot(img(), A, 0.4)
    s.add_shot(img(), (10, 10), 1.2)  # no tooltip: still a frame for the grid
    sw = s.to_sweep()
    assert [f.cursor_xy for f in sw.frames] == [A, (10, 10)]
    assert (sw.mode, sw.ended_by, sw.duration_s) == ("dwell", "done", 1.2)


def test_evidence_keeps_the_first_frame_and_each_shots_finder_window(vocab):
    tiles = Tiles({A: ocr_read(quality=874)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    first, crops, sidecar = s.evidence()
    assert first is None and crops == {} and sidecar["shots"] == []
    big = np.zeros((300, 400, 3), np.uint8)  # a 40-px frame has no finder window to crop
    s.add_shot(big, (10, 10), 0.4)  # no tooltip
    s.add_shot(big.copy(), (40, 60), 1.0)
    first, crops, sidecar = s.evidence()
    assert first is s.frames[0].img
    assert sorted(crops) == [0, 1]
    assert sidecar["kind"] == "boxes" and sidecar["outcome"] == "nothing collected"
    assert [sh["cursor"] for sh in sidecar["shots"]] == [[10, 10], [40, 60]]
    assert all(sh["status"] == NONE for sh in sidecar["shots"])
    x0, y0, x1, y1 = sidecar["shots"][1]["window"]
    assert crops[1].shape[:2] == (y1 - y0, x1 - x0)


def test_a_retry_that_reads_lifts_its_stop(vocab):
    """Two shots of one cursor rest: the first before the tooltip was
    drawn, the retry after. The rest counts once and as a box."""
    tiles = Tiles({A: ocr_read(quality=874)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    first = s.add_shot(img(), (10, 10), 0.4, stop=1)  # the same rest, tooltip not up yet
    assert first.status == NONE and first.stop == 1
    again = s.add_shot(img(), A, 0.75, stop=1)
    assert again.status == BOX and again.stop == 1
    assert s.stops() == {1: BOX}
    assert s.boxes == 1
    assert s.summary() == "1 stop · 1 box"
    assert len(s.to_sweep().frames) == 2  # both frames still feed the pipeline


def test_a_page_flip_rereads_the_grid_sums_the_tiles_and_never_merges(vocab):
    tiles = Tiles({A: ocr_read(quality=874)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    s.add_shot(img(), A, 0.0)
    page1 = dict(s.tiles)
    assert page1[874] >= 1 and s.page == 1
    assert s.flip_page() == 2
    s.frame_reader = Tiles({A: ocr_read(quality=874)})  # a fresh read, as a real shot gives
    s.add_shot(img(), A, 1.0)  # the same screen spot after the scroll: another box
    assert s.page == 2 and s.frames[-1].page == 2 and s.shots[-1].read.page == 2
    assert s.tiles == {q: 2 * n for q, n in page1.items()}
    assert s.hovered() == {874: 2}
    assert s.summary().startswith("2 pages · 2 stops · 2 boxes")
    sw = s.to_sweep()
    assert [f.page for f in sw.frames] == [1, 2]


def test_two_hovers_on_one_tile_count_once_whatever_the_spot(vocab):
    """Field, 2026-11-14: a q965 box hovered at its centre and again near
    its top-left corner, 225 px apart, came out as two boxes."""
    lab = GRID[0]  # the 874Q label of tile A
    spots = [(lab.cx + 165, lab.cy - 115), (lab.cx - 17, lab.cy - 247)]
    tiles = Tiles({A: ocr_read(quality=874)})
    tiles.tiles = {s: ocr_read(quality=874) for s in spots}
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    for i, spot in enumerate(spots):
        tiles.tiles = {spot: ocr_read(quality=874)}
        s.add_shot(img(), spot, float(i))
    assert s.hovered() == {874: 1}


def test_the_grid_is_read_off_the_first_shots_and_a_later_shot_corrects_a_misread_chip(vocab):
    """The progress line said 'q796: 1 of 10 tiles' after a first shot
    whose chip OCR'd as X10; the second shot's read brings it to 1."""
    bad = [GRID[0], word("X10", 300, 20, 50, 31), *GRID[2:]]  # tile A's chip misread
    reads = iter([bad, GRID, GRID, GRID])
    tiles = Tiles({A: lambda n: ocr_read(quality=874), C: lambda n: ocr_read(quality=970)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: next(reads))
    s.add_shot(img(), A, 0.0)
    assert s.tiles == {874: 11, 970: 1}
    s.add_shot(img(), C, 1.0)
    assert s.tiles == {874: 2, 970: 1}  # the smallest chip read wins
    s.add_shot(img(), A, 2.0)
    s.add_shot(img(), A, 3.0)  # a fourth shot reads no grid (GRID_READS = 3)
    assert len(s._grid_frames[1]) == 3


def test_a_gems_line_says_pieces_not_scu(vocab):
    """User 2026-11-14: "BERADOM · q881 · 0 SCU · full" for a gem; the
    stack size is the tile's label, read at review."""
    tiles = Tiles({A: ocr_read(quality=881, capacity=0.001, fill=0.001)})
    s = BoxSession(vocab, frame_reader=tiles, grid_reader=lambda im: GRID)
    a = s.add_shot(img(), A, 0.5)
    assert a.status == BOX and a.line == "IRON · q881 · ?? pcs"


# ---- 075: one OCR read per shot ---------------------------------------------


def _same_scan(vocab, carried: bool):
    """Five shots over two pages — a whole read, a torn one retaken, a
    miss, another tile — collected, then read by the final read with or
    without what the session read."""
    from bosun.capture.sweep import Sweep
    from bosun.extract.boxes.pipeline import read_sweep
    from test_box_pipeline import FakeHelper

    def tiles():
        return Tiles({
            A: lambda n: ocr_read(quality=874, fill=0.5),
            B: lambda n: ocr_read(quality=None) if n == 1 else ocr_read(quality=874),
            C: lambda n: ocr_read(quality=970),
        })

    grid_calls = []

    def grid(im):
        grid_calls.append(1)
        return list(GRID)

    session_tiles = tiles()
    s = BoxSession(vocab, frame_reader=session_tiles, grid_reader=grid)
    s.add_shot(img(), A, 0.4, stop=1)
    s.add_shot(img(), B, 0.9, stop=2)   # torn
    s.add_shot(img(), B, 1.3, stop=2)   # retaken, whole
    s.add_shot(img(), (10, 10), 1.8, stop=3)  # no tooltip
    s.flip_page()
    s.add_shot(img(), C, 2.6, stop=4)
    sw = s.to_sweep()
    collected = (dict(session_tiles.visits), len(grid_calls))
    if not carried:
        sw = Sweep(frames=sw.frames, mode=sw.mode, ended_by=sw.ended_by, duration_s=sw.duration_s)
    final_tiles = tiles()
    out = read_sweep(sw, vocab, FakeHelper(vocab), frame_reader=final_tiles, grid_reader=grid)
    return out, final_tiles, len(grid_calls) - collected[1], s


def _comparable(out) -> tuple:
    ocr = {k: v for k, v in out.ocr.items() if k != "frame_reads"}
    reads = [{k: v for k, v in e.items() if k != "ocr_ms"} for e in out.ocr["frame_reads"]]
    return out.screen.to_dict(), ocr, reads, out.helper, sorted(out.crops)


def test_the_final_read_takes_the_sessions_reads_and_gives_the_same_review(vocab):
    with_reads, tiles_a, grids_a, session = _same_scan(vocab, carried=True)
    without, tiles_b, grids_b, _ = _same_scan(vocab, carried=False)
    assert _comparable(with_reads) == _comparable(without)
    assert len(with_reads.screen.boxes) == 3
    # no shot's tooltip was read a second time…
    assert tiles_a.visits == {} and with_reads.tooltips_reused == 5
    assert tiles_b.visits == {A: 1, B: 2, C: 1} and without.tooltips_reused == 0
    # …and no grid frame the session had read
    assert grids_a == len(with_reads.grid_frames) - with_reads.grids_reused
    assert with_reads.grids_reused >= 2 and grids_b == len(without.grid_frames)
    # the session's own reads are untouched by the final read's merge
    assert session.shots[0].read.quality.source == "rapidocr"
    assert with_reads.screen.boxes[0].quality.source == "agreed"


def test_each_shot_carries_how_long_its_read_took(vocab):
    out, _tiles, _grids, session = _same_scan(vocab, carried=True)
    assert sorted(session.to_sweep().read_ms) == [0, 1, 2, 3, 4]
    assert all(isinstance(e["ocr_ms"], int) for e in out.ocr["frame_reads"])
    assert out.tooltip_ms <= out.ocr_ms and out.grid_ms == out.ocr_ms - out.tooltip_ms
