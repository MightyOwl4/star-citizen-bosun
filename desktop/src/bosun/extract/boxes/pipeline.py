"""The sweep pipeline (042): frames → tooltips → OCR, one vote per
tile → helper per tile ‖ merge → empties out → grid counts →
location → warnings. The headless heart of the box scan, shared by
the GUI worker, the extract CLI and the replay harness.

Order of reading: every frame's tooltip goes through OCR (cheap: a
small crop), the OCR reads are clustered by cursor into tiles and
voted, and only then is the helper asked — once per tile, on the
voted read's crop, blind to OCR's values. A twenty-second sweep is
eighty frames and five tiles: five helper calls, not eighty.

The grid (tile labels, stack chips) is read off three frames — the
sharpest, the first and the last — and the counts take the max per
quality, since a tooltip hides a label in any one frame and never
adds one. The location is the header strip when it names a station
the vocabulary knows, else the remembered last pick, else none; the
kiosk seen so far prints the placeholder `LOCATION` there.

Seams (`read_frame`, `read_grid`, `helper`) are injectable so the
pipeline's rules test without the OCR runtime.
"""

from __future__ import annotations

import copy
import re
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass, field

import numpy as np
from rapidfuzz import fuzz

from bosun.capture.sweep import Sweep, SweepFrame
from bosun.extract.boxes.dedupe import dedupe
from bosun.extract.boxes.merge import merge_box, settle_quality
from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.extract.boxes.tiles import (
    PITCH_AT_5120,
    GridTile,
    grid_tiles,
    second_look,
    sharpest,
    stack_count_near,
    tile_at,
    tile_pitch,
    tile_words,
    tiles_per_quality,
)
from bosun.extract.boxes.tooltip import (
    OCR,
    REFERENCE_WIDTH,
    crop_tooltip,
    find_tooltip,
    finder_window,
    guess_tooltip,
    lines_of,
    read_tooltip,
)
from bosun.extract.helper.merge import MergeReport
from bosun.extract.local_ocr import engine
from bosun.extract.models import Field, FieldStatus, Quad, WordBox
from bosun.extract.validate import match_station
from bosun.vocab import Vocab

#: a cluster is a tile: half a pitch, minus a little, keeps neighbours apart
CLUSTER_RADIUS_PITCHES = 0.45
HEADER_WORD = "INVENTORY"
HEADER_PLACEHOLDER = "LOCATION"
EXTRACTOR = "boxes"


@dataclass
class TooltipRead:
    frame_index: int
    quad: Quad
    crop: np.ndarray
    read: BoxRead


FrameReader = Callable[[np.ndarray, tuple[int, int], Vocab, float | None], TooltipRead | None]
GridReader = Callable[[np.ndarray], list[WordBox]]
ChipReader = Callable[[np.ndarray], list[WordBox]]


class BoxHelper:
    """The vision helper as the pipeline sees it: a tag and one read
    per tooltip crop (fakes in tests share this shape)."""

    def __init__(self, client, vocab: Vocab, *, constrain: bool = True):
        from bosun.extract.boxes import helper as box_helper

        self._client, self._vocab, self._constrain = client, vocab, constrain
        self._mod = box_helper
        self.tag = box_helper.tag(client)

    def read(self, crop: np.ndarray) -> BoxRead:
        return self._mod.read_tooltip(crop, self._client, self._vocab, constrain=self._constrain)


@dataclass
class SweepOutcome:
    screen: BoxScreen
    ocr: dict  # sidecar: the voted OCR reads as read, plus the sweep's shape
    helper: dict | None = None  # sidecar: the helper's read per tile
    report: MergeReport | None = None
    ocr_ms: int = 0
    helper_ms: int = 0
    #: the OCR's time split (075): the shots' tooltips and the grid's
    #: whole frames, and how many of each came read from the session
    tooltip_ms: int = 0
    grid_ms: int = 0
    tooltips_reused: int = 0
    grids_reused: int = 0
    helper_error: str = ""
    helper_tag: str = ""
    #: helper reads the collecting session had read ahead (075), of
    #: `helper_wanted` the final read needed
    helper_reused: int = 0
    helper_wanted: int = 0
    engaged: bool = False
    frames: int = 0
    tooltips: int = 0  # frames a tooltip was found in
    sharpest_index: int = -1
    #: one tooltip crop per tile, by the representative read's frame index
    crops: dict[int, np.ndarray] = field(default_factory=dict)
    #: the finder window of every frame that read NO tooltip (frame index →
    #: crop): kept beside the capture so a miss can be replayed
    misses: dict[int, np.ndarray] = field(default_factory=dict)
    #: the finder window of every frame whose tooltip read TORN (found,
    #: but a field unread): the finder's own failures — 2026-11-28, a
    #: scrollbar taken for the panel's right side cut the fill's unit off
    #: eleven reads running, and none of them kept a pixel
    torn: dict[int, np.ndarray] = field(default_factory=dict)
    #: the frames the grid was read off (each page's sharpest, first and
    #: last), so a label that did not read can be looked at
    grid_frames: list[int] = field(default_factory=list)

    @property
    def tiles(self) -> int:
        return sum(self.screen.tiles_per_quality.values())

    def readers_line(self) -> str:
        """One line for the scan log's ``readers`` column."""
        bits = [f"ocr {self.ocr_ms / 1000:.1f}s"]
        if not self.engaged:
            bits.append("helper off")
        elif self.helper_error:
            bits.append(f"{self.helper_tag or 'helper'} FAILED: {self.helper_error}")
        else:
            bits.append(f"{self.helper_tag} {self.helper_ms / 1000:.1f}s")
            if self.report is not None:
                bits.append(self.report.summary())
        bits.append(f"{self.tooltips} tooltip{'s' if self.tooltips != 1 else ''} / "
                    f"{self.tiles} tile{'s' if self.tiles != 1 else ''}")
        return " · ".join(bits)

    def header_line(self) -> str:
        """The confirm dialog's provenance header."""
        if not self.engaged:
            return "read by OCR only (vision helper off)"
        if self.helper_error:
            return f"read by OCR only — helper failed: {self.helper_error}"
        model = self.helper_tag.split(":", 1)[1].split("@")[0] if ":" in self.helper_tag else ""
        parts = [f"read by OCR + {model}".rstrip(" +")]
        if self.report is not None:
            n = self.report.disagreed
            parts.append(f"{n} disagreement{'s' if n != 1 else ''}")
        return " · ".join(parts)


# how far right a torn finder quad is widened for a second read: the
# panel was seen to run ~80 px (of 5120) past the scrollbar that cut it
WIDEN_RIGHT = 140


def read_frame(frame: np.ndarray, cursor_xy: tuple[int, int], vocab: Vocab,
               scale: float | None = None) -> TooltipRead | None:
    """Find, crop and OCR the tooltip beside the cursor, or None. When
    the line finder finds nothing, or what it found reads torn (a
    material, quality or fill missing), the panel is read where the
    cursor says it must be (`guess_tooltip`) and that read stands if
    it is whole; a torn finder read stays, a torn guess is nothing (the
    guess exists for any cursor — only a whole box proves a tooltip).
    Between the two, a finder quad that reads torn is tried once more
    with its right edge moved out: in the rightmost column the panel
    lies over the kiosk's scrollbar, whose bright line ends the border
    runs early and leaves the fill chip outside the quad."""
    quad = find_tooltip(frame, cursor_xy, scale)
    found = None
    if quad is not None:
        crop = crop_tooltip(frame, quad)
        found = TooltipRead(-1, quad, crop, read_tooltip(crop, vocab))
        if found.read.whole():
            return found
        s = scale if scale is not None else frame.shape[1] / REFERENCE_WIDTH
        (x0, y0), (x1, _), (_, y1), _ = quad
        wx1 = min(frame.shape[1], x1 + int(WIDEN_RIGHT * s))
        if wx1 > x1:
            wide = ((x0, y0), (wx1, y0), (wx1, y1), (x0, y1))
            crop = crop_tooltip(frame, wide)
            read = read_tooltip(crop, vocab)
            if read.whole():
                return TooltipRead(-1, wide, crop, read)
    guess = guess_tooltip(frame, cursor_xy, scale)
    if guess is not None:
        crop = crop_tooltip(frame, guess)
        read = read_tooltip(crop, vocab)
        if read.whole():
            return TooltipRead(-1, guess, crop, read)
    return found


def read_sweep(
    sweep: Sweep,
    vocab: Vocab,
    helper: BoxHelper | None = None,
    *,
    remembered: tuple[str, str] | None = None,
    helper_timeout_s: float = 30.0,
    tiebreak: bool = True,
    scale: float | None = None,
    frame_reader: FrameReader = read_frame,
    grid_reader: GridReader = tile_words,
    chip_reader: ChipReader | None = None,
    on_helper_read: Callable[[int, int], None] | None = None,
) -> SweepOutcome:
    """Read a sweep. `remembered` is (name, uuid) of the last confirmed
    location, used when the header names none. Helper failure is a
    warning, never an error. `on_helper_read(done, wanted)` is called
    as the helper's reads come in (the collecting window's bar)."""
    frames = sweep.frames
    if not frames:
        location, source = _location([], vocab, remembered)
        screen = BoxScreen(location, source, [], extractor=f"{EXTRACTOR}:{OCR}",
                           warnings=["no frames captured"])
        return SweepOutcome(screen=screen, ocr=_ocr_sidecar([], 0, 0, -1, None, 0.0, {}))

    t0 = time.perf_counter()
    reads: list[TooltipRead] = []
    frame_log: list[dict] = []  # every frame, found or not: the sidecar's evidence
    misses: dict[int, np.ndarray] = {}
    torn: dict[int, np.ndarray] = {}

    def window_of(i: int, fr: SweepFrame, into: dict[int, np.ndarray], entry: dict) -> None:
        s = scale if scale is not None else fr.img.shape[1] / REFERENCE_WIDTH
        x0, y0, x1, y1 = finder_window(fr.img.shape, fr.cursor_xy, s)
        if x1 - x0 >= 20 and y1 - y0 >= 20:
            into[i] = fr.img[y0:y1, x0:x1]
            entry["window"] = [x0, y0, x1, y1]

    # a shot the collecting session already read is not read again (075):
    # a copy of that read, since the vote and the merge write into it
    carried = sweep.tooltip_reads or {}
    carried_ms = sweep.read_ms or {}
    tooltips_reused = 0
    for i, fr in enumerate(frames):
        entry = {"frame": i, "page": fr.page, "cursor": list(fr.cursor_xy), "t": round(fr.t, 3)}
        if i in carried:
            tr = copy.deepcopy(carried[i])
            tooltips_reused += 1
            if i in carried_ms:
                entry["ocr_ms"] = carried_ms[i]
        else:
            t_read = time.perf_counter()
            tr = frame_reader(fr.img, fr.cursor_xy, vocab, scale)
            entry["ocr_ms"] = int((time.perf_counter() - t_read) * 1000)
        if tr is None:
            window_of(i, fr, misses, entry)
            entry["found"] = False
            frame_log.append(entry)
            continue
        if not tr.read.whole():
            # torn: the finder drew a quad and the read lost a field — keep
            # the window the finder saw, the quad is in the log beside it
            window_of(i, fr, torn, entry)
        tr.frame_index = i
        tr.read.frame_index = i
        tr.read.tile_xy = fr.cursor_xy
        tr.read.tooltip = tr.quad
        tr.read.page = fr.page
        reads.append(tr)
        r = tr.read
        entry.update(found=True, tooltip=[list(p) for p in tr.quad], text=r.text,
                     material=r.material.raw, quality=r.quality.raw,
                     capacity=r.capacity.raw, fill=r.fill.raw, fill_status=str(r.fill.status),
                     empty=r.empty)
        frame_log.append(entry)
    crops = {tr.frame_index: tr.crop for tr in reads}
    tooltip_ms = int((time.perf_counter() - t0) * 1000)

    # the grid, per page (042 T15): labels and chips off three frames of
    # each page (its sharpest, first and last), counts by max within a
    # page and SUMMED over pages — a scrolled warehouse is more tiles
    si = sharpest([f.img for f in frames])
    by_page: dict[int, list[int]] = {}
    for i, fr in enumerate(frames):
        by_page.setdefault(fr.page, []).append(i)
    grid_frames: set[int] = set()
    sharp_by_page: dict[int, int] = {}
    for p, idx in by_page.items():
        sharp_by_page[p] = idx[sharpest([frames[i].img for i in idx])]
        grid_frames |= {sharp_by_page[p], idx[0], idx[-1]}
    carried_grid = sweep.grid_words or {}
    grid_words = {i: (copy.deepcopy(carried_grid[i]) if i in carried_grid
                      else grid_reader(frames[i].img)) for i in sorted(grid_frames)}
    grids_reused = sum(1 for i in grid_frames if i in carried_grid)
    all_words = [w for ws in grid_words.values() for w in ws]
    width = frames[0].img.shape[1]
    fallback = PITCH_AT_5120 * (scale or width / REFERENCE_WIDTH)
    pitch = tile_pitch(all_words, default=fallback) or fallback
    # the tooltip's own chips sit inside its quad: not grid labels
    quads_in = {i: [tr.quad for tr in reads if tr.frame_index == i] for i in grid_words}
    # the grid's tiles per page, over that page's frames: a label hidden
    # under the tooltip in one frame counts from another, a chip misread
    # upward in one frame cannot inflate a tile (the smallest read wins)
    grid_by_page = {
        p: grid_tiles([(grid_words[i], quads_in[i]) for i in grid_words if frames[i].page == p],
                      pitch)
        for p in sorted(by_page)
    }
    # a chip the frame-scale OCR missed or garbled (`X 3` read as `EX`,
    # or not at all: Dolivine gems, 2026-11-14, pushed as one each) gets
    # a zoomed second look at its expected spot, sharpest frame first,
    # skipping frames where the tooltip covers it
    grid_by_page = {
        p: second_look(gt, [(frames[i].img, quads_in[i])
                            for i in sorted(grid_words, key=lambda i: (i != sharp_by_page[p], i))
                            if frames[i].page == p], pitch, chip_reader)
        for p, gt in grid_by_page.items()
    }
    tiles_by_page = {p: tiles_per_quality(gt) for p, gt in grid_by_page.items()}
    tiles = sum_counts(tiles_by_page.values())
    page_words = {p: [w for i in grid_words if frames[i].page == p for w in grid_words[i]]
                  for p in by_page}
    cells_by_page = {p: [t.xy for t in gt] for p, gt in grid_by_page.items()}

    def cell_index(r: BoxRead) -> int | None:
        return tile_at(cells_by_page.get(r.page, ()), r.tile_xy, pitch) if r.tile_xy else None

    def stack_count(r: BoxRead) -> int | None:
        i = cell_index(r)
        if i is not None:
            return grid_by_page[r.page][i].count
        words = page_words.get(r.page, all_words)
        return stack_count_near(words, r.tile_xy, pitch) if r.tile_xy else None

    # tile identity from the grid's cells: two hovers on one tile are one
    # box; a hover the labels cannot place falls back to the radius
    def cell_of(r: BoxRead):
        i = cell_index(r)
        return None if i is None else (r.page, i)

    voted = dedupe([tr.read for tr in reads], CLUSTER_RADIUS_PITCHES * pitch, stack_count,
                   cell_of)
    # a partial box never stacks (identical boxes stack; a partial is
    # unique), so its tile is one box whatever the chip read — and the
    # grid's count for that tile follows (field, 2026-11-14: `X1` read as
    # `X10` made an Agricium box at 0.189 a stack of ten)
    for r in voted:
        if _is_partial(r) and (r.count.value or 1) > 1:
            i = cell_index(r)
            if i is not None:
                gt = grid_by_page[r.page][i]
                grid_by_page[r.page][i] = GridTile(gt.xy, gt.quality, 1, gt.read)
            r.count = Field(1, r.count.raw, 1.0, FieldStatus.REPAIRED, "partial")
    # a gem's count is its chip: unread even zoomed, it is unknown, not
    # one — the review asks for it rather than pushing one gem
    for r in voted:
        if r.pieces:
            i = cell_index(r)
            read = grid_by_page[r.page][i].read if i is not None else stack_count(r) is not None
            if not read:
                r.count = Field(None, "X?", 0.0, FieldStatus.MISSING, "tile")
    tiles_by_page = {p: tiles_per_quality(gt) for p, gt in grid_by_page.items()}
    tiles = sum_counts(tiles_by_page.values())
    ocr_ms = int((time.perf_counter() - t0) * 1000)
    had_tooltip = any(tr.frame_index == si for tr in reads)
    outcome = SweepOutcome(
        screen=BoxScreen(None, "none", []),
        ocr=_ocr_sidecar(voted, len(frames), len(reads), si, frames[si].cursor_xy, pitch, tiles),
        ocr_ms=ocr_ms, tooltip_ms=tooltip_ms, grid_ms=max(0, ocr_ms - tooltip_ms),
        tooltips_reused=tooltips_reused, grids_reused=grids_reused,
        frames=len(frames), tooltips=len(reads), sharpest_index=si,
        crops={r.frame_index: crops[r.frame_index] for r in voted if r.frame_index in crops},
        misses=misses, torn=torn, grid_frames=sorted(grid_frames),
    )
    outcome.ocr["frame_reads"] = frame_log
    # the grid frames' words as read (evidence: a label that did not
    # read, 2026-11-14's unlabelled q698, can be seen as the OCR saw it)
    outcome.ocr["grid_words"] = {
        str(i): [[w.text, round(w.conf, 2), round(w.cx), round(w.cy)] for w in ws]
        for i, ws in grid_words.items()}
    outcome.ocr["sharpest_had_tooltip"] = had_tooltip
    outcome.ocr["pages"] = len(by_page)
    outcome.ocr["tiles_by_page"] = {str(p): {str(q): n for q, n in t.items()}
                                    for p, t in tiles_by_page.items()}
    outcome.ocr["grid_by_page"] = {
        str(p): [{"quality": t.quality, "count": t.count, "xy": [round(t.xy[0]), round(t.xy[1])]}
                 for t in gt]
        for p, gt in grid_by_page.items()}
    warnings: list[str] = []

    # the helper, once per tile, on the voted read's crop
    if helper is not None:
        outcome.engaged = True
        outcome.helper_tag = getattr(helper, "tag", "helper")
        t1 = time.perf_counter()
        helper_reads = _helper_reads(helper, outcome.crops, helper_timeout_s, outcome,
                                     have=sweep.helper_reads, dead=sweep.helper_error,
                                     on_read=on_helper_read)
        outcome.helper_ms = int((time.perf_counter() - t1) * 1000)
        ahead_ms = sweep.helper_ms or {}
        for entry in frame_log:
            if entry["frame"] in ahead_ms and entry["frame"] in helper_reads:
                entry["helper_ms"] = ahead_ms[entry["frame"]]
        if outcome.helper_error:
            warnings.append(f"helper {outcome.helper_error} — OCR only")
        if helper_reads:
            outcome.helper = {"kind": "boxes",
                              "boxes": {str(i): r.to_dict() for i, r in helper_reads.items()}}
            outcome.report = MergeReport()
            for r in voted:
                hr = helper_reads.get(r.frame_index)
                if hr is None:
                    continue
                crop = outcome.crops.get(r.frame_index)
                merge_box(r, hr, outcome.report,
                          tiebreak=_tiebreaker(crop) if tiebreak and crop is not None else None)
                # a disputed quality: the ore's tiers, then the grid's labels,
                # say which reading is the misread (user, 2026-11-14)
                settle_quality(r.quality, vocab.tiers.get(r.material.value, ()),
                               tiles_by_page.get(r.page))

    # another item's tooltip (a sweater, a helmet): no SCU capacity and no
    # material the vocabulary knows — passed over, never a red row
    others = [r for r in voted if _is_other_item(r)]
    boxes = [r for r in voted if not r.empty and not _is_other_item(r)]
    empties = len(voted) - len(boxes) - len(others)
    location, source = _location(grid_words.get(si, []), vocab, remembered)

    if not reads:
        warnings.append(f"no tooltip found in {len(frames)} frame{'s' if len(frames) != 1 else ''}")
    if empties:
        warnings.append(f"{empties} empty box{'es' if empties != 1 else ''} skipped")
    if others:
        warnings.append(f"{len(others)} other item{'s' if len(others) != 1 else ''} skipped "
                        "(not boxes)")
    warnings += coverage_warnings(boxes, tiles)
    _doubt_stacks_over_the_tiles(boxes, tiles)

    helped = outcome.engaged and not outcome.helper_error
    outcome.screen = BoxScreen(
        location=location, location_source=source, boxes=boxes, tiles_per_quality=tiles,
        empties_skipped=empties, others_skipped=len(others),
        extractor=f"{EXTRACTOR}:{OCR}" + ("+helper" if helped else ""),
        warnings=warnings,
    )
    return outcome


def _is_partial(r: BoxRead) -> bool:
    """A box with less in it than it holds (a full box is fill == capacity)."""
    cap, fill = r.capacity.value, r.fill.value
    return cap is not None and fill is not None and float(fill) < float(cap) - 0.0005


def _is_other_item(r: BoxRead) -> bool:
    return r.material.value is None and r.capacity.value is None and not r.empty


def _helper_reads(helper: BoxHelper, crops: dict[int, np.ndarray], timeout_s: float,
                  outcome: SweepOutcome, *, have: dict | None = None, dead: str = "",
                  on_read: Callable[[int, int], None] | None = None) -> dict[int, BoxRead]:
    """One read per crop on a single worker, each waited for `timeout_s`;
    the first failure stops the asking (a hung endpoint must not hold
    the sweep for tiles × timeout) and OCR stands for the rest.

    `have` is what the collecting session read ahead (075), by frame
    index: those crops are not asked about again (a copy is taken, the
    merge reads from it). `dead` says the helper stopped answering
    during the session: nothing more is asked."""
    reads: dict[int, BoxRead] = {i: copy.deepcopy(have[i]) for i in crops if have and i in have}
    outcome.helper_reused, outcome.helper_wanted = len(reads), len(crops)
    if dead:
        outcome.helper_error = dead
        return reads
    todo = {i: crop for i, crop in crops.items() if i not in reads}
    if on_read is not None:
        on_read(len(reads), len(crops))
    if not todo:
        return {i: reads[i] for i in crops}
    pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bosun-helper")
    futures = {i: pool.submit(helper.read, crop) for i, crop in todo.items()}
    pool.shutdown(wait=False)
    for i, fut in futures.items():
        try:
            reads[i] = fut.result(timeout=timeout_s)
            if on_read is not None:
                on_read(len(reads), len(crops))
        except FutureTimeout:
            outcome.helper_error = f"timed out after {timeout_s:.0f} s"
        except Exception as e:  # transport, HTTP, JSON — all non-fatal
            outcome.helper_error = f"{type(e).__name__}: {str(e)[:100]}"
        if outcome.helper_error:
            for other in futures.values():
                other.cancel()
            break
    # in the tiles' order whatever was read when: the sidecar and the
    # merge do not depend on what was read ahead
    return {i: reads[i] for i in crops if i in reads}


def _tiebreaker(crop: np.ndarray) -> Callable[[Quad], str | None]:
    """A third opinion on a disputed number: the zoomed digit re-read
    (tesseract when present, else rapidocr at 6×) over the crop."""
    def third(bbox: Quad) -> str | None:
        try:
            text, _conf = engine.reread_digits(crop, bbox, "decimal")
        except Exception:
            return None
        return text or None

    return third


def sum_counts(counts) -> dict[int, int]:
    """Tiles per quality added up over pages."""
    out: dict[int, int] = {}
    for c in counts:
        for q, n in c.items():
            out[q] = out.get(q, 0) + n
    return dict(sorted(out.items()))


def _ocr_sidecar(voted: list[BoxRead], frames: int, tooltips: int, si: int,
                 cursor, pitch: float, tiles: dict[int, int]) -> dict:
    return {
        "kind": "boxes",
        "boxes": [copy.deepcopy(r).to_dict() for r in voted],
        "frames": frames,
        "tooltips": tooltips,
        "sharpest": si,
        "sharpest_cursor": list(cursor) if cursor else None,
        "pitch": round(pitch, 1),
        "tiles_per_quality": {str(k): v for k, v in tiles.items()},
    }


def _doubt_stacks_over_the_tiles(boxes: list[BoxRead], tiles: dict[int, int]) -> None:
    """A stack chip misread (`X1` → `X7` at the kiosk's distorted edge,
    2026-11-14) pushes a quality past its tile count: every count above
    one of that quality turns amber, the chip being the likely culprit."""
    hovered: dict[int, int] = {}
    for b in boxes:
        if b.quality.value is not None:
            hovered[b.quality.value] = hovered.get(b.quality.value, 0) + (b.count.value or 1)
    for b in boxes:
        q = b.quality.value
        if (q in tiles and hovered.get(q, 0) > tiles[q] and (b.count.value or 1) > 1
                and b.count.status == FieldStatus.OK):
            b.count.status = FieldStatus.LOW_CONF


def coverage_warnings(boxes: list[BoxRead], tiles: dict[int, int]) -> list[str]:
    """The tile-count warnings: hovered boxes per quality against the
    grid's tiles. Pure, so the review can recompute it after an edit."""
    hovered: dict[int, int] = {}
    for b in boxes:
        q = b.quality.value
        if q is None:
            continue
        hovered[q] = hovered.get(q, 0) + (b.count.value or 1)
    out = []
    for q, n in tiles.items():
        h = hovered.get(q, 0)
        if h < n:
            out.append(f"{h} of {n} tile{'s' if n != 1 else ''} of q{q} hovered")
        elif h > n:
            out.append(f"{h} boxes hovered, {n} tile{'s' if n != 1 else ''} of q{q}")
    for q in sorted(set(hovered) - set(tiles)):
        out.append(f"q{q} hovered, no tile label read")
    return out


# ---- location ----------------------------------------------------------------


def header_location(words: list[WordBox], vocab: Vocab) -> Field[str] | None:
    """The name after `PERSONAL INVENTORY -` when the strip carries one
    the vocabulary knows; None for the `LOCATION` placeholder, a
    missing strip or an unknown name."""
    lines = lines_of(words)
    for n, line in enumerate(lines):
        texts = [w.text for w in line]
        hit = next((i for i, t in enumerate(texts)
                    if fuzz.partial_ratio(t.upper(), HEADER_WORD) >= 85), None)
        if hit is None:
            continue
        # the name follows on the line (sometimes fused to the word) or sits
        # below it, as a run of words with no gap wider than two letter heights
        anchor = line[hit]
        gap = anchor.height * 2
        fused = re.split(r"INVENT\w*", anchor.text, maxsplit=1, flags=re.IGNORECASE)
        parts = [fused[1]] if len(fused) > 1 else []
        parts += [w.text for w in _run(line[hit + 1:], anchor.right, gap)]
        text = " ".join(parts).strip(" -–—:")
        if not text and n + 1 < len(lines):
            below = lines[n + 1]
            if abs(below[0].cy - anchor.cy) <= anchor.height * 3:
                first = next((w for w in below if abs(w.left - line[0].left) <= gap * 1.5), None)
                if first is not None:
                    run = [first, *_run(below[below.index(first) + 1:], first.right, gap)]
                    text = " ".join(w.text for w in run).strip(" -–—:")
        if not text or text.upper() == HEADER_PLACEHOLDER:
            return None
        conf = min(w.conf for w in line)
        f = Field(None, text, conf, FieldStatus.LOW_CONF, OCR)
        match_station(f, vocab)
        return f if f.value else None
    return None


def _run(words: list[WordBox], right: float, gap: float) -> list[WordBox]:
    """The leading words that follow one another with no gap wider than `gap`."""
    out = []
    for w in words:
        if w.left - right > gap:
            break
        out.append(w)
        right = w.right
    return out


def _location(words: list[WordBox], vocab: Vocab,
              remembered: tuple[str, str] | None) -> tuple[Field[str] | None, str]:
    f = header_location(words, vocab) if words else None
    if f is not None:
        f.source = "header"
        return f, "header"
    if remembered:
        name, uuid = remembered
        return Field(uuid, name, 1.0, FieldStatus.OK, "remembered"), "remembered"
    return None, "none"
