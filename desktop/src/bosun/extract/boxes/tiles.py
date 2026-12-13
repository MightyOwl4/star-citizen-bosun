"""Tile labels on the kiosk grid (042): the quality label bottom-left
of each ore tile (`874Q`) and the stack count chip top-right (`X1`,
`X3`), read off one frame's OCR words.

Seen on screen (Lorville, 2026-11-13, 5120 px frame): tiles on a
≈350 px pitch; the quality label is ≈39 px tall and reads cleanly
(`874Q` at conf 0.99); the stack chip is a small dark badge whose
`1` the OCR returns as `X1`, `X!`, `X?` or a bare `X`. An empty
container has a chip but no quality label, so a chip without a label
is not a tile of ore. Material is artwork, not text: counts are per
quality.

A tooltip hides whatever lies under it, so counts over one frame are
a floor: `merge_counts` takes the max per quality over several frames.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from statistics import median

import cv2
import numpy as np

from bosun.extract.local_ocr import engine
from bosun.extract.models import Quad, WordBox

# the Q reads as Q, O or — on a whole 5120 px frame, where the label is
# small — as 0 ("8740"). A bare number is never a label, so the trailing
# glyph is required; the 0 form needs four digits or more (a three-digit
# "970" is the tooltip's own chip), and words inside a tooltip are
# excluded by position for the one ambiguous case ("1000")
# `510Q`, `5100`, `510Q°` (a speck after the Q, field 2026-11-14)
QUALITY_LABEL_RE = re.compile(r"^(?:(\d{1,4})\s*[QqOo]|(\d{3,4})0)\W*$")
BARE_LABEL_RE = re.compile(r"^\d{3,4}$")
STACK_RE = re.compile(r"^[Xx×]\s*([0-9Il|!?]{0,3})$")
_LOOKALIKES = str.maketrans("Il|!?", "11111")
MAX_QUALITY = 1000
MAX_STACK = 99
#: tile pitch over quality-label height, measured (352 / 39)
PITCH_PER_LABEL_HEIGHT = 9.0
#: a measured pitch is believed within this band around the expected one
PITCH_TRUST = (0.6, 1.6)
#: the pitch on a 5120 px frame, the last resort
PITCH_AT_5120 = 350.0
# where a tile's own chip sits, in pitches, relative to its quality label
CHIP_DX = (0.25, 1.15)
CHIP_DY = (-1.2, -0.35)
CHIP_EXPECTED = (0.65, -0.8)
# the chip's second look: a crop this big (half-sizes, in pitches) at the
# expected spot, zoomed, read alone — frame-scale OCR reads the small
# grey-on-grey `X 3` as `EX` or not at all (Dolivine gems, 2026-11-14:
# 1 of 8 chips read whole-frame, 5 of 6 at 3×)
CHIP_HALF = (0.2, 0.12)
CHIP_ZOOM = 3


@dataclass(frozen=True)
class TileLabel:
    quality: int
    xy: tuple[float, float]
    conf: float
    height: float


@dataclass(frozen=True)
class StackChip:
    count: int | None  # None: an `X` whose digits did not read
    xy: tuple[float, float]
    conf: float
    height: float


def _inside(w: WordBox, quads: Sequence) -> bool:
    for q in quads:
        xs = [p[0] for p in q]
        ys = [p[1] for p in q]
        if min(xs) <= w.cx <= max(xs) and min(ys) <= w.cy <= max(ys):
            return True
    return False


def _ends_at(w: WordBox, quads: Sequence) -> bool:
    """The word's right end meets a quad's left edge (within a label
    height either way) on the quad's rows."""
    x1 = max(p[0] for p in w.quad)
    for q in quads:
        xs = [p[0] for p in q]
        ys = [p[1] for p in q]
        if -w.height <= min(xs) - x1 <= 2 * w.height and min(ys) <= w.cy <= max(ys):
            return True
    return False


def quality_labels(words: Iterable[WordBox], exclude: Sequence = ()) -> list[TileLabel]:
    """Grid labels; words inside `exclude` (the frame's tooltip quads)
    are the tooltip's own chips, never labels. A label's `Q` can sit
    under a tooltip's left border (`698` beside the quad, the Q gone;
    field 2026-11-14): bare digits ending at a quad's left edge on its
    rows are that label."""
    out = []
    for w in words:
        if _inside(w, exclude):
            continue
        text = w.text.strip()
        m = QUALITY_LABEL_RE.match(text)
        if m:
            q = int(m.group(1) or m.group(2))
        elif BARE_LABEL_RE.match(text) and _ends_at(w, exclude):
            q = int(text)
        else:
            continue
        if q <= MAX_QUALITY:
            out.append(TileLabel(q, (w.cx, w.cy), w.conf, w.height))
    return out


# a tile's span around its quality label, in pitches: the label sits at
# the tile's bottom-left (its centre ~0.13 pitch in from the left edge,
# ~0.06 above the bottom), tiles are ~0.97 pitch wide with a thin gap —
# so cells partition the grid: the next tile's cell starts where this ends
CELL_X = (-0.17, 0.83)
CELL_Y = (-0.91, 0.09)


@dataclass(frozen=True)
class GridTile:
    """One tile of the grid as several frames saw it: its label's
    centre, its quality, and its stack count — the SMALLEST chip read
    (a chip misread upward, `X1` → `X10`, in one frame cannot inflate
    it; an unread chip is one box)."""

    xy: tuple[float, float]
    quality: int
    count: int
    read: bool = False  # the count is a chip read, not the one-box default


def grid_tiles(frames: Iterable[tuple[Iterable[WordBox], Sequence]],
               pitch: float) -> list[GridTile]:
    """The grid's tiles from several frames' words (each with its
    tooltip quads to exclude): a tile hidden under the tooltip in one
    frame is counted from another; the same tile across frames (labels
    within 0.3 pitch) is one tile. Sorted by row, then column."""
    seen: list[list] = []  # [x, y, n, Counter(quality), [chip counts]]
    for words, exclude in frames:
        for lb, ch in pair_tiles(list(words), pitch, exclude):
            x, y = lb.xy
            for e in seen:
                if abs(e[0] - x) <= 0.3 * pitch and abs(e[1] - y) <= 0.3 * pitch:
                    e[2] += 1
                    e[0] += (x - e[0]) / e[2]
                    e[1] += (y - e[1]) / e[2]
                    e[3][lb.quality] += 1
                    if ch is not None and ch.count is not None:
                        e[4].append(ch.count)
                    break
            else:
                seen.append([x, y, 1, Counter({lb.quality: 1}),
                             [ch.count] if ch is not None and ch.count is not None else []])
    tiles = [GridTile((e[0], e[1]), e[3].most_common(1)[0][0], min(e[4]) if e[4] else 1,
                      bool(e[4]))
             for e in seen]
    return sorted(tiles, key=lambda t: (round(t.xy[1] / pitch), t.xy[0]))


def chip_box(label_xy: tuple[float, float], pitch: float) -> tuple[int, int, int, int]:
    """Where a tile's stack chip is, from its quality label: (x0, y0, x1, y1)."""
    cx, cy = label_xy[0] + CHIP_EXPECTED[0] * pitch, label_xy[1] + CHIP_EXPECTED[1] * pitch
    hw, hh = CHIP_HALF[0] * pitch, CHIP_HALF[1] * pitch
    return int(cx - hw), int(cy - hh), int(cx + hw), int(cy + hh)


def reread_chip(img: np.ndarray, label_xy: tuple[float, float], pitch: float,
                reader: Callable[[np.ndarray], list[WordBox]] | None = None) -> int | None:
    """The stack chip read alone, zoomed, at its expected spot; None
    when nothing there reads as `X n`."""
    x0, y0, x1, y1 = chip_box(label_xy, pitch)
    h, w = img.shape[:2]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None
    crop = cv2.resize(img[y0:y1, x0:x1], None, fx=CHIP_ZOOM, fy=CHIP_ZOOM,
                      interpolation=cv2.INTER_CUBIC)
    words = (reader or engine.run_rapidocr)(crop)
    text = "".join(w.text for w in sorted(words, key=lambda w: w.cx)).replace(" ", "")
    m = STACK_RE.match(text)
    if not m:
        return None
    digits = m.group(1).translate(_LOOKALIKES)
    n = int(digits) if digits.isdigit() else None
    return n if n is not None and 1 <= n <= MAX_STACK else None


def second_look(tiles: Iterable[GridTile],
                frames: Sequence[tuple[np.ndarray, Sequence[Quad]]], pitch: float,
                reader: Callable[[np.ndarray], list[WordBox]] | None = None) -> list[GridTile]:
    """The tiles again, each unread chip given a zoomed second look over
    the frames (sharpest first; a frame whose tooltip covers the chip is
    skipped), the first frame that reads it settling it. A tile that
    still does not read stays unread — the one-box default, flagged
    downstream when the tile is gems."""
    out = []
    for t in tiles:
        if t.read:
            out.append(t)
            continue
        box = chip_box(t.xy, pitch)
        n = None
        for img, quads in frames:
            if any(_overlaps(box, q) for q in quads):
                continue
            n = reread_chip(img, t.xy, pitch, reader)
            if n is not None:
                break
        out.append(GridTile(t.xy, t.quality, n, True) if n is not None else t)
    return out


def _overlaps(box: tuple[int, int, int, int], quad: Quad) -> bool:
    xs = [p[0] for p in quad]
    ys = [p[1] for p in quad]
    return box[0] < max(xs) and box[2] > min(xs) and box[1] < max(ys) and box[3] > min(ys)


def tiles_per_quality(tiles: Iterable[GridTile]) -> dict[int, int]:
    """Boxes per quality over the grid's tiles."""
    out: dict[int, int] = {}
    for t in tiles:
        out[t.quality] = out.get(t.quality, 0) + t.count
    return dict(sorted(out.items()))


def tile_cells(words: Iterable[WordBox], pitch: float,
               exclude: Sequence = ()) -> list[tuple[float, float]]:
    """Each tile once, as its label's centre: the same label read in
    several frames (within 0.3 pitch) merges. Sorted by row, then column."""
    anchors: list[tuple[float, float]] = []
    for lab in quality_labels(words, exclude):
        x, y = lab.xy
        for i, (ax, ay) in enumerate(anchors):
            if abs(ax - x) <= 0.3 * pitch and abs(ay - y) <= 0.3 * pitch:
                anchors[i] = ((ax + x) / 2, (ay + y) / 2)
                break
        else:
            anchors.append((x, y))
    return sorted(anchors, key=lambda a: (round(a[1] / pitch), a[0]))


def tile_at(cells: Sequence[tuple[float, float]], xy: tuple[float, float],
            pitch: float) -> int | None:
    """Index of the cell the point falls in, or None in a gap or off the
    grid. Two hovers anywhere on one tile are one tile (field,
    2026-11-14: two spots 225 px apart on a 355-px tile made two boxes)."""
    x, y = xy
    best: tuple[float, int] | None = None
    for i, (lx, ly) in enumerate(cells):
        dx, dy = (x - lx) / pitch, (y - ly) / pitch
        if CELL_X[0] <= dx < CELL_X[1] and CELL_Y[0] <= dy < CELL_Y[1]:
            d = (dx - 0.33) ** 2 + (dy + 0.41) ** 2  # nearest tile centre, if cells overlap
            if best is None or d < best[0]:
                best = (d, i)
    return best[1] if best else None


def stack_chips(words: Iterable[WordBox]) -> list[StackChip]:
    out = []
    for w in words:
        m = STACK_RE.match(w.text.strip())
        if not m:
            continue
        digits = m.group(1).translate(_LOOKALIKES)
        count = int(digits) if digits.isdigit() else None
        if count is not None and not 1 <= count <= MAX_STACK:
            continue
        out.append(StackChip(count, (w.cx, w.cy), w.conf, w.height))
    return out


def _row_pitch(points: Sequence[tuple[float, float]], height: float) -> float | None:
    """Median gap between row neighbours: anchors grouped into rows by
    y, consecutive x gaps on each row, gaps shorter than a label
    (touching reads) dropped."""
    rows: list[list[float]] = []
    row_y: list[float] = []
    for x, y in sorted(points, key=lambda p: p[1]):
        if rows and abs(y - row_y[-1]) <= height:
            rows[-1].append(x)
        else:
            rows.append([x])
            row_y.append(y)
    gaps = []
    for xs in rows:
        xs = sorted(xs)
        gaps += [b - a for a, b in zip(xs, xs[1:], strict=False) if b - a > 2 * height]
    if not gaps:
        return None
    # an unread chip leaves a double gap: the pitch is the SMALLEST gap, and
    # the others must be near multiples of it (else the small one is noise)
    pitch = min(gaps)
    if all(abs(g / pitch - round(g / pitch)) <= 0.2 for g in gaps):
        return pitch
    return median(gaps)


def tile_pitch(words: Iterable[WordBox], default: float | None = None) -> float | None:
    """The grid's tile pitch in px: from neighbouring stack chips on a
    row, else neighbouring quality labels, else the label height, else
    `default`."""
    words = list(words)
    chips, labels = stack_chips(words), quality_labels(words)
    # What a pitch should be near: a tile is ~9 label heights wide. A gap
    # far from that is not a tile gap — a box on the ELEVATOR panel has a
    # chip too, and with one warehouse chip under the tooltip the only
    # "row neighbours" left were 2220 px apart (2026-12-13: three boxes
    # hovered a tile apart then merged into one).
    expected = (median(lb.height for lb in labels) * PITCH_PER_LABEL_HEIGHT if labels
                else default)
    for anchors in (chips, labels):
        if len(anchors) >= 2:
            h = median(a.height for a in anchors)
            p = _row_pitch([a.xy for a in anchors], h)
            if p and (expected is None
                      or PITCH_TRUST[0] * expected <= p <= PITCH_TRUST[1] * expected):
                return p
    return expected


def pair_tiles(words: Iterable[WordBox], pitch: float,
               exclude: Sequence = ()) -> list[tuple[TileLabel, StackChip | None]]:
    """Each quality label with its own tile's stack chip (up and to
    the right, one chip per label, nearest-to-expected first)."""
    words = list(words)
    labels, chips = quality_labels(words, exclude), stack_chips(words)
    ex, ey = CHIP_EXPECTED[0] * pitch, CHIP_EXPECTED[1] * pitch
    candidates = []
    for li, lb in enumerate(labels):
        for ci, ch in enumerate(chips):
            dx, dy = (ch.xy[0] - lb.xy[0]) / pitch, (ch.xy[1] - lb.xy[1]) / pitch
            if CHIP_DX[0] <= dx <= CHIP_DX[1] and CHIP_DY[0] <= dy <= CHIP_DY[1]:
                d = (ch.xy[0] - lb.xy[0] - ex) ** 2 + (ch.xy[1] - lb.xy[1] - ey) ** 2
                candidates.append((d, li, ci))
    paired: dict[int, StackChip] = {}
    used: set[int] = set()
    for _d, li, ci in sorted(candidates):
        if li in paired or ci in used:
            continue
        paired[li] = chips[ci]
        used.add(ci)
    return [(lb, paired.get(i)) for i, lb in enumerate(labels)]


def count_tiles(words: Iterable[WordBox], pitch: float | None = None,
                exclude: Sequence = ()) -> dict[int, int]:
    """Boxes per quality on the grid: one per quality label, times the
    tile's stack count when its chip reads (an unread or absent chip
    counts one — a tile is at least one box). `exclude`: the frame's
    tooltip quads, whose chips are not labels."""
    words = list(words)
    pitch = pitch or tile_pitch(words)
    if not pitch:
        return {}
    counts: dict[int, int] = {}
    for lb, ch in pair_tiles(words, pitch, exclude):
        n = ch.count if ch is not None and ch.count is not None else 1
        counts[lb.quality] = counts.get(lb.quality, 0) + n
    return dict(sorted(counts.items()))


def stack_count_near(words: Iterable[WordBox], xy: tuple[float, float],
                     pitch: float) -> int | None:
    """The hovered tile's stack count: the nearest chip up and to the
    right of the cursor within a tile, or None when there is none or
    its digits did not read."""
    x, y = xy
    slack = 0.15 * pitch
    best = None
    for ch in stack_chips(words):
        dx, dy = ch.xy[0] - x, ch.xy[1] - y
        if dx < -slack or dy > slack or abs(dx) > pitch or abs(dy) > pitch:
            continue
        d = dx * dx + dy * dy
        if best is None or d < best[0]:
            best = (d, ch)
    return best[1].count if best else None


def merge_counts(counts: Iterable[dict[int, int]]) -> dict[int, int]:
    """Max per quality over several frames: a tooltip can hide a label
    in any one frame, never add one."""
    out: dict[int, int] = {}
    for c in counts:
        for q, n in c.items():
            out[q] = max(out.get(q, 0), n)
    return dict(sorted(out.items()))


def sharpness(frame: np.ndarray) -> float:
    """Laplacian variance of the grey frame, downscaled to ≤1280 px wide."""
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if frame.ndim == 3 else frame
    if gray.shape[1] > 1280:
        f = 1280 / gray.shape[1]
        gray = cv2.resize(gray, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def sharpest(frames: Sequence[np.ndarray]) -> int:
    """Index of the sharpest frame (the one to read the grid from)."""
    if not frames:
        raise ValueError("no frames")
    return max(range(len(frames)), key=lambda i: sharpness(frames[i]))


def tile_words(frame: np.ndarray) -> list[WordBox]:
    """OCR words of a whole frame, in frame pixels (the raw frame reads
    the grid labels as well as a contrast-enhanced one did)."""
    return engine.run_rapidocr(frame)
