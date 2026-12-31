"""A collecting session (042): the shots a dwell capture takes, each
read at once for the live window, and the sweep they add up to.

Two steps, as the owner asked after the first field test: the
collecting window validates each shot as it lands ("Iron · q970 · 1
SCU · full", "empty box, skipped", "not a box", "no tooltip"), with
the grid's tile counts as the progress bar; Done turns the shots into
a `Sweep` and the existing pipeline (vote, helper, dedupe, location,
retention) and diff dialog take it from there. The interim read is
OCR only and per shot — fast enough to feel immediate; the final
read re-reads the same crops with the helper and the votes.
"""

from __future__ import annotations

import copy
import time
from dataclasses import dataclass, field

import numpy as np

from bosun.capture.sweep import Sweep, SweepFrame
from bosun.extract.boxes import ahead as ahead_kinds
from bosun.extract.boxes.dedupe import cluster
from bosun.extract.boxes.merge import merge_box, settle_quality
from bosun.extract.boxes.models import BoxRead
from bosun.extract.boxes.pipeline import (
    CLUSTER_RADIUS_PITCHES,
    FrameReader,
    GridReader,
    _is_other_item,
    read_frame,
    sum_counts,
)
from bosun.extract.boxes.tiles import (
    PITCH_AT_5120,
    GridTile,
    grid_tiles,
    sharpest,
    tile_at,
    tile_pitch,
    tile_words,
    tiles_per_quality,
)
from bosun.extract.boxes.tooltip import REFERENCE_WIDTH, finder_window
from bosun.extract.boxes.vocab import cap_text
from bosun.vocab import Vocab

BOX, EMPTY, OTHER, NONE = "box", "empty", "other", "none"
#: what the collecting window shows for a torn line while the vision
#: helper reads ahead (075): waiting for it, and completed by it. Never
#: a `Shot.status` — the session's own reads stay what OCR made them.
PENDING, HELPED = "pending", "helped"
#: whole-frame grid reads per page: enough to see past one tooltip and
#: one misread chip, few enough to stay cheap (each is a full-frame OCR)
GRID_READS = 3


@dataclass
class Shot:
    index: int
    frame: SweepFrame
    status: str  # BOX | EMPTY | OTHER | NONE
    line: str  # what the window shows
    read: BoxRead | None = None
    stop: int = 0  # the cursor rest this shot belongs to (retries share it)


@dataclass
class BoxSession:
    vocab: Vocab
    scale: float | None = None
    frame_reader: FrameReader = read_frame
    grid_reader: GridReader = tile_words
    frames: list[SweepFrame] = field(default_factory=list)
    shots: list[Shot] = field(default_factory=list)
    #: tiles per quality, per page (the grid is read once per page)
    tiles_by_page: dict[int, dict[int, int]] = field(default_factory=dict)
    #: the grid's tiles per page, as the page's first shots saw them
    grid_by_page: dict[int, list[GridTile]] = field(default_factory=dict)
    pitch: float | None = None
    page: int = 1
    _grid_frames: dict[int, list] = field(default_factory=dict)  # page → [(words, exclude)]
    # what was read, by frame index, for the final read to take (075)
    _tooltip_reads: dict[int, object] = field(default_factory=dict)
    _grid_words: dict[int, list] = field(default_factory=dict)
    _read_ms: dict[int, int] = field(default_factory=dict)
    #: torn stops the vision helper completed while collecting (075):
    #: stop → the merged read, a copy. They count as boxes for the
    #: window's progress and for Done; the final read does not use them.
    completed: dict[int, BoxRead] = field(default_factory=dict)

    @property
    def cells_by_page(self) -> dict[int, list[tuple[float, float]]]:
        return {p: [t.xy for t in gt] for p, gt in self.grid_by_page.items()}

    @property
    def tiles(self) -> dict[int, int]:
        """Tiles per quality over every page scrolled so far."""
        return sum_counts(self.tiles_by_page.values())

    def flip_page(self) -> int:
        """The player scrolled the warehouse: what follows is another
        page, its grid read afresh and its tiles added to the total.
        Nothing merges across pages — a tile hovered on two pages is two
        boxes, by design (spec 042, "Scrolling: pages")."""
        self.page += 1
        return self.page

    def add_shot(self, img: np.ndarray, cursor_xy: tuple[int, int], t: float,
                 stop: int | None = None) -> Shot:
        """Read one shot now (OCR only) and keep its frame for the sweep.
        `stop` numbers the cursor rest (a retry of the same rest shares
        it); without one each shot is its own stop."""
        frame = SweepFrame(img, cursor_xy, t, page=self.page)
        self.frames.append(frame)
        index = len(self.shots)
        t0 = time.perf_counter()
        tr = self.frame_reader(img, cursor_xy, self.vocab, self.scale)
        self._read_ms[index] = int((time.perf_counter() - t0) * 1000)
        self._tooltip_reads[index] = tr
        if len(self._grid_frames.get(self.page, ())) < GRID_READS:
            self._read_grid(img, [tr.quad] if tr is not None else [], index)
        stop = stop if stop is not None else index + 1
        if tr is None:
            shot = Shot(index, frame, NONE, "no tooltip — hover a tile and hold still", stop=stop)
        else:
            r = tr.read
            r.frame_index = index
            r.tile_xy = cursor_xy
            r.tooltip = tr.quad
            r.page = self.page
            if r.empty:
                shot = Shot(index, frame, EMPTY, "empty box — skipped", r, stop=stop)
            elif _is_other_item(r):
                shot = Shot(index, frame, OTHER, f"not a box: {r.material.raw or '?'}", r,
                            stop=stop)
            elif not r.whole():
                # a panel cut at an edge or lost under a bright icon reads
                # torn (field, 2026-11-14: "aranite", no quality): a miss
                # to retry like a tooltip not yet drawn, never a box
                unread = [n for n in ("material", "quality", "fill")
                          if getattr(r, n).value is None]
                shot = Shot(index, frame, NONE,
                            f"half a tooltip — {', '.join(unread)} unread; hold still "
                            "or hover lower on the tile", r, stop=stop)
            else:
                shot = Shot(index, frame, BOX, self._describe(r), r, stop=stop)
        self.shots.append(shot)
        return shot

    def _read_grid(self, img: np.ndarray, exclude: list, index: int | None = None) -> None:
        """One more whole-frame read of this page's grid; the page's tiles
        are the union of its reads (a label under the tooltip in one shot
        shows in the next; a chip misread upward in one cannot inflate)."""
        words = self.grid_reader(img)
        if index is not None:
            self._grid_words[index] = words
        reads = self._grid_frames.setdefault(self.page, [])
        reads.append((words, list(exclude)))
        all_words = [w for ws, _ex in reads for w in ws]
        fallback = PITCH_AT_5120 * (self.scale or img.shape[1] / REFERENCE_WIDTH)
        self.pitch = tile_pitch(all_words, default=fallback) or fallback
        self.grid_by_page[self.page] = grid_tiles(reads, self.pitch)
        self.tiles_by_page[self.page] = tiles_per_quality(self.grid_by_page[self.page])

    # ---- reading ahead (075) -------------------------------------------

    def read_page_grid(self, page: int) -> int:
        """Read the grid frames of a page the player has left that the
        final read will ask for and nobody has read yet: the page's
        first, last and sharpest shot (the collecting itself reads the
        first few). Kept for the final read only; the window's counts
        stay as they were. Returns how many were read."""
        idx = [i for i, fr in enumerate(self.frames) if fr.page == page]
        if not idx:
            return 0
        wanted = {idx[0], idx[-1], idx[sharpest([self.frames[i].img for i in idx])]}
        todo = sorted(i for i in wanted if i not in self._grid_words)
        for i in todo:
            self._grid_words[i] = self.grid_reader(self.frames[i].img)
        return len(todo)

    def kind(self, shot: Shot) -> str:
        """What a shot is to the reading-ahead scheduler."""
        if shot.read is None:
            return ahead_kinds.SKIP
        if shot.status == BOX:
            return ahead_kinds.WHOLE
        return ahead_kinds.TORN if shot.status == NONE else ahead_kinds.REST

    def crop(self, index: int) -> np.ndarray | None:
        """The tooltip crop of a shot: what the helper is asked about,
        the same pixels the final read would send it."""
        tr = self._tooltip_reads.get(index)
        return None if tr is None else tr.crop

    def pending_line(self, shot: Shot) -> str:
        """A torn shot's line while the helper has yet to look at it:
        what was read, and what is waited for."""
        unread = [n for n in ("material", "quality", "fill")
                  if getattr(shot.read, n).value is None]
        return self._describe(shot.read, tail=f" · {', '.join(unread)}: vision helper…")

    def retaken(self, stop: int) -> None:
        """A newer shot took the stop over: what the helper completed
        for the older one no longer counts."""
        self.completed.pop(stop, None)

    def helper_read(self, index: int, helper: BoxRead) -> tuple[int, str, str]:
        """The helper's read of a shot, for the window: (stop, status,
        line). Merged as the final read merges — on a COPY, so the final
        read starts from the reads OCR made. A whole shot stays a box
        (its line says when the two readers differ); a torn one the
        helper completed is HELPED and counts as a box; one it could not
        complete is the miss it was."""
        shot = self.shots[index]
        merged = merge_box(copy.deepcopy(shot.read), helper)
        settle_quality(merged.quality, self.vocab.tiers.get(merged.material.value, ()),
                       self.tiles_by_page.get(merged.page))
        differs = any(f.alt is not None for n, f in merged.fields() if n != "count")
        if shot.status == BOX:
            return shot.stop, BOX, self._describe(merged) + (" · ≠ helper" if differs else "")
        if shot.status != NONE:
            return shot.stop, shot.status, shot.line
        if merged.whole() and not merged.empty and not _is_other_item(merged):
            self.completed[shot.stop] = merged
            return shot.stop, HELPED, self._describe(merged) + " · read by the vision helper"
        unread = [n for n in ("material", "quality", "fill") if getattr(merged, n).value is None]
        return shot.stop, NONE, (f"half a tooltip — {', '.join(unread) or 'a value'} unread, by "
                                 "the vision helper too; hover the tile again")

    def _describe(self, r: BoxRead, tail: str | None = None) -> str:
        name_of = {u: n for n, u in self.vocab.materials.items()}
        name = name_of.get(r.material.value, r.material.raw or "?") if r.material.value \
            else (r.material.raw or "?")
        q = f"q{r.quality.value}" if r.quality.value is not None else "q?"
        flags = [n for n, f in r.fields() if n != "count" and f.value is None]
        if tail is None:
            tail = f" · ⚠ {', '.join(flags)} unread" if flags else ""
        if r.pieces:
            # a gem: the stack size is the tile's label, read at review
            # (user 2026-11-14: "0 SCU · full" for a gem confuses)
            return f"{name} · {q} · ?? pcs{tail}"
        cap = f"{cap_text(r.capacity.value)} SCU"
        if r.fill.value is None:
            fill = "?"
        elif r.capacity.value is not None and abs(float(r.fill.value) - r.capacity.value) < 0.0005:
            fill = "full"
        else:
            fill = f"{float(r.fill.value):.3f}".rstrip("0").rstrip(".")
        return f"{name} · {q} · {cap} · {fill}{tail}"

    # ---- progress ------------------------------------------------------

    def hovered(self) -> dict[int, int]:
        """Boxes per quality among the shots, one per cursor cluster (a
        revisit of a tile counts once)."""
        reads = [s.read for s in self.shots if s.status == BOX and s.read is not None]
        reads += list(self.completed.values())
        pitch = self.pitch or PITCH_AT_5120
        radius = CLUSTER_RADIUS_PITCHES * pitch

        def cell_of(r: BoxRead):
            i = tile_at(self.cells_by_page.get(r.page, ()), r.tile_xy, pitch) if r.tile_xy else None
            return None if i is None else (r.page, i)

        out: dict[int, int] = {}
        for group in cluster(reads, radius, cell_of):
            q = group[-1].quality.value
            if q is not None:
                out[q] = out.get(q, 0) + 1
        return out

    def progress_lines(self) -> list[str]:
        hov = self.hovered()
        lines = []
        for q, n in sorted(self.tiles.items()):
            lines.append(f"q{q}: {hov.get(q, 0)} of {n} tile{'s' if n != 1 else ''}")
        for q in sorted(set(hov) - set(self.tiles)):
            lines.append(f"q{q}: {hov[q]} hovered, no tile label read")
        return lines

    def stops(self) -> dict[int, str]:
        """Each cursor rest's best status: a retry that read something
        outranks the shots of that rest that read nothing."""
        rank = {NONE: 0, OTHER: 1, EMPTY: 2, BOX: 3}
        out: dict[int, str] = {}
        for sh in self.shots:
            if rank[sh.status] >= rank.get(out.get(sh.stop, NONE), 0):
                out[sh.stop] = sh.status
        for stop in self.completed:  # the helper completed a torn read (075)
            if rank[out.get(stop, NONE)] < rank[BOX]:
                out[stop] = BOX
        return out

    def summary(self) -> str:
        stops = self.stops()
        n = len(stops)
        counts = {k: sum(1 for st in stops.values() if st == k)
                  for k in (BOX, EMPTY, OTHER, NONE)}
        nb = counts[BOX]
        bits = [f"{n} stop{'s' if n != 1 else ''}", f"{nb} box{'es' if nb != 1 else ''}"]
        if self.page > 1:
            bits.insert(0, f"{self.page} pages")
        if counts[EMPTY]:
            bits.append(f"{counts[EMPTY]} empty")
        if counts[OTHER]:
            bits.append(f"{counts[OTHER]} other")
        if counts[NONE]:
            bits.append(f"{counts[NONE]} no tooltip")
        return " · ".join(bits)

    @property
    def boxes(self) -> int:
        return sum(1 for st in self.stops().values() if st == BOX)

    def to_sweep(self) -> Sweep:
        """The shots as a sweep for the pipeline; the frames that read
        nothing stay in (the pipeline drops them itself and they still
        feed the grid read)."""
        duration = self.frames[-1].t if self.frames else 0.0
        return Sweep(frames=list(self.frames), mode="dwell", ended_by="done",
                     duration_s=duration, tooltip_reads=dict(self._tooltip_reads),
                     grid_words=dict(self._grid_words), read_ms=dict(self._read_ms))

    def evidence(self) -> tuple[np.ndarray | None, dict[int, np.ndarray], dict]:
        """What to keep when a session ends with no box: the first frame
        whole, each shot's finder window (where the tooltip could have
        been, with the cursor it was anchored to) as a crop, and a
        sidecar naming every shot. The field test of 2026-11-13 lost its
        evidence because a session that read nothing kept nothing."""
        if not self.frames:
            return None, {}, {"kind": "boxes", "outcome": "nothing collected", "shots": []}
        first = self.frames[0].img
        scale = self.scale if self.scale is not None else first.shape[1] / REFERENCE_WIDTH
        crops: dict[int, np.ndarray] = {}
        shots = []
        for shot in self.shots:
            fr = shot.frame
            x0, y0, x1, y1 = finder_window(fr.img.shape, fr.cursor_xy, scale)
            if x1 - x0 >= 20 and y1 - y0 >= 20:
                crops[shot.index] = fr.img[y0:y1, x0:x1]
            shots.append({"index": shot.index, "stop": shot.stop, "page": fr.page,
                          "cursor": list(fr.cursor_xy), "t": round(fr.t, 3),
                          "status": shot.status, "line": shot.line, "window": [x0, y0, x1, y1]})
        sidecar = {"kind": "boxes", "outcome": "nothing collected", "summary": self.summary(),
                   "scale": round(scale, 4), "tiles_per_quality": dict(self.tiles),
                   "pages": self.page,
                   "pitch": self.pitch, "shots": shots}
        return first, crops, sidecar
