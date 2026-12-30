"""The kiosk tooltip (042): find it beside the cursor, crop it, read it.

Seen on screen (Lorville, 2026-11-13): a dark rounded panel with a
thin light border, anchored beside the hovered tile — a title line
(`Iron`), a line `Capacity: 1.00SCU`, and a content row of three chips:
material (`Iron`), quality (`970`), fill (`1 SCU`). An EMPTY container
(the refinery bug) has the title and capacity lines only.

Finding it: the game draws the tooltip's top-left corner a few pixels
down-right of the cursor; when the panel's bottom edge is in the way
the tooltip slides up with the left offset kept, so the cursor may sit
below the top border (owner, 2026-11-13). That corner rule picks the
candidate; the border and the text are the only bright structure of
that size and shape there. Bright pixels closed into blobs,
blobs filtered by size and aspect, the one whose perimeter is itself
bright (the border) wins; a text-only blob — the panel header, a tile
label — has a dark perimeter and loses. Sizes scale with the frame
width (5120 px ultrawide measured: tooltip ≈ 500 × 140 px).

Reading it: the 041 OCR runtime over a zoomed, contrast-enhanced crop,
words grouped into lines, the three lines parsed by shape. The
material resolves through the vocabulary (the base-name match the
refinery rows use); the capacity snaps to the closed vocabulary or is
flagged; the fill must fit the box.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import cv2
import numpy as np

from bosun.extract.boxes.models import BoxRead, missing_field
from bosun.extract.boxes.vocab import snap_capacity
from bosun.extract.local_ocr import engine
from bosun.extract.models import Field, FieldStatus, Quad, WordBox
from bosun.extract.validate import match_material, parse_float, parse_int, snap_quality
from bosun.vocab import Vocab

OCR = "rapidocr"
REFERENCE_WIDTH = 5120.0
BRIGHT = 90  # the 1-px border peaks ~150 with ~90 shoulders; the panel sits at ~50
CROP_PAD = 6
CROP_ZOOM = 2.0
# the tooltip's top-left corner sits ≈15 px down-right of the cursor when
# there is room (owner, 2026-11-13; measured 19×14 and 24×13 at 5120). Against
# the panel's bottom it slides UP, against the right edge it slides LEFT —
# the other offset kept — so the cursor lands INSIDE the panel (at the end of
# the title, or on its left border; owner, second field test). The rule is
# therefore containment: the cursor within the panel's box plus a margin.
# the tooltip's top-left sits down-right of the cursor: ~15 px close to the
# kiosk, ~30 px at the distance of the 2026-11-14 sessions (f0..f3 of
# 021217: 27–29 px; the bottom row's 31 px failed a 30-px margin for 45
# shots in a row). The margin is generous; the ranking still prefers the
# panel nearest the expected corner
PREFER_LONGER = True  # the whole border over an icon-cut segment (see find_tooltip)
CORNER_EXPECTED = 22
CURSOR_MARGIN = 80
# the tooltip's size at the kiosk's lock-in distance, in 5120-px frame
# pixels: 470–520 × 136–148 over the 2026-11-14 sessions (the content and
# the perspective — a bottom row is ~8 % larger). The panel is translucent:
# laid over a bright crystal icon its border is a step in the crystal's
# brightness, not a line on a dark panel, and the line finder pairs nothing
# (Laranite, 18 misses on one tile). `guess_tooltip` is the fallback: the
# panel where the cursor says it is, each edge snapped to a border run
# that IS visible, the read validated by the caller
TIP_W, TIP_H = 474, 137
TIP_SLACK = 30

# "SCU" as OCR returns it: S0U, SOU, and 500 (`0.580500`) seen in the
# field (2026-11-14); a digit run never ends in S or 5 + 0 + 0/U otherwise
SCU = r"[S5][CO0][U0]"
CAPACITY_RE = re.compile(r"CAPAC\w*\D*(\d+(?:[.,]\d+)?)\s*" + SCU, re.IGNORECASE)
# other items' tooltips say "Capacity: 1000 µSCU" (the µ reads as µ, u or nothing)
MICRO_CAPACITY_RE = re.compile(r"CAPAC\w*\D*(\d+(?:[.,]\d+)?)\s*[µu]\s*SCU", re.IGNORECASE)
# a gem: "Capacity: 1.00mSCU" (seen `1.0CmSCU`, the 0 read as C) — a piece
MILLI_CAPACITY_RE = re.compile(r"CAPAC\w*\D*(\d+(?:[.,]\d*)?)\s*[OC0]?\s*m\s*" + SCU,
                               re.IGNORECASE)
PIECE_SCU = 0.001  # the capacity a piece carries: a gem is a 1 mSCU container
FILL_RE = re.compile(r"(\d+(?:[.,]\d{1,3})?)\s*" + SCU, re.IGNORECASE)
QUALITY_RE = re.compile(r"^\d{1,4}$")


@dataclass(frozen=True)
class Box:
    x0: int
    y0: int
    x1: int
    y1: int

    @property
    def quad(self) -> Quad:
        return ((self.x0, self.y0), (self.x1, self.y0), (self.x1, self.y1), (self.x0, self.y1))

    @property
    def w(self) -> int:
        return self.x1 - self.x0

    @property
    def h(self) -> int:
        return self.y1 - self.y0


# ---- find ------------------------------------------------------------------


def _border_score(bright: np.ndarray, b: Box, band: int = 2) -> float:
    """Fraction of the rectangle's perimeter (a `band`-px inner band) that is bright."""
    h, w = bright.shape
    x0, y0 = max(0, b.x0), max(0, b.y0)
    x1, y1 = min(w - 1, b.x1), min(h - 1, b.y1)
    if x1 - x0 < 2 * band or y1 - y0 < 2 * band:
        return 0.0
    top = bright[y0 : y0 + band, x0:x1].any(axis=0)
    bottom = bright[max(y0, y1 - band + 1) : y1 + 1, x0:x1].any(axis=0)
    left = bright[y0:y1, x0 : x0 + band].any(axis=1)
    right = bright[y0:y1, max(x0, x1 - band + 1) : x1 + 1].any(axis=1)
    total = top.size + bottom.size + left.size + right.size
    return float(top.sum() + bottom.sum() + left.sum() + right.sum()) / max(1, total)


def _contours(mask: np.ndarray) -> list:
    return cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]


def _runs(mask: np.ndarray, bridge: tuple[int, int], length: tuple[int, int],
          tilt: int = 1, thin: int | None = None) -> np.ndarray:
    """Long runs in one direction: close small gaps, then open away
    everything shorter than `length`. A slanted one-pixel line never
    has `length` pixels on one row (a 4 % lean drops a row every 25
    px), so the mask is first thickened ACROSS the run direction by
    `tilt` px: the band then holds a straight run of `length` as long
    as the lean is under tilt/length. With `thin`, anything thicker
    than that across the run direction is taken out FIRST: a bright
    ore icon touching the tooltip's top border merged with it into one
    49-px blob and the border was lost as "not a line" (field,
    2026-11-14, ten misses on one tile)."""
    rect = cv2.MORPH_RECT
    horizontal = length[0] >= length[1]
    if thin is not None:
        # three times the line width: a tooltip's bright header band (~15 px)
        # and a blurred far edge (~13 px) must survive; the icon blob was 49
        fat = 3 * thin + 1
        across = (1, fat) if horizontal else (fat, 1)
        blobs = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(rect, across))
        mask = cv2.bitwise_and(mask, cv2.bitwise_not(blobs))
    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(rect, bridge))
    if tilt > 1:
        across = (1, tilt) if horizontal else (tilt, 1)
        closed = cv2.dilate(closed, cv2.getStructuringElement(rect, across))
    return cv2.morphologyEx(closed, cv2.MORPH_OPEN, cv2.getStructuringElement(rect, length))


def finder_window(frame_shape: tuple, cursor_xy: tuple[int, int],
                  scale: float) -> tuple[int, int, int, int]:
    """Where the tooltip can be, in frame pixels (x0, y0, x1, y1): the
    panel is anchored at the cursor and pushed left or up by the
    kiosk's edges, never further than its own size — one tooltip's
    reach each way."""
    fh, fw = frame_shape[:2]
    cx, cy = cursor_xy
    s = scale
    return (max(0, int(cx - 1500 * s)), max(0, int(cy - 600 * s)),
            min(fw, int(cx + 1500 * s)), min(fh, int(cy + 550 * s)))


def _side_coverage(vruns: list, xe: int, y0: int, y1: int, slack: int) -> float:
    """How much of the height between y0 and y1 a vertical run at xe covers."""
    height = max(1, y1 - y0)
    best = 0.0
    for vx, vy, vw, vh in vruns:
        if abs(vx - xe) <= slack or abs(vx + vw - xe) <= slack:
            best = max(best, (min(vy + vh, y1) - max(vy, y0)) / height)
    return best


def _border_runs(window: np.ndarray, s: float) -> tuple[list, list, np.ndarray, int, int, int]:
    """The long thin bright runs of a finder window — (hruns, vruns,
    soft mask, thin, tilt_h, tilt_v), the runs as bounding rects. The
    border is a one-pixel line: keep only LONG horizontal and vertical
    bright runs (text and icons fall out). The kiosk is a screen in the
    world, seen at an angle: the panel's lines are slightly slanted
    (seen: 4 % across, 12 % up the short sides), so a run is thickened
    across its direction before the opening and may be a few px thick
    per hundred px of length."""
    gray = cv2.cvtColor(window, cv2.COLOR_BGR2GRAY)
    mask = (gray > BRIGHT).astype(np.uint8) * 255
    bridge = max(3, int(5 * s))  # anti-aliasing breaks the line: bridge small gaps first
    # the perimeter check tolerates the same anti-aliasing: a 3-px softened mask
    soft = cv2.dilate(mask, np.ones((3, 3), np.uint8)) > 0
    len_h, len_v = max(20, int(80 * s)), max(12, int(30 * s))
    tilt_h, tilt_v = max(3, int(0.08 * len_h)), max(2, int(0.14 * len_v))
    thin = max(4, int(10 * s))
    # runs from the mask as is AND from the mask with thick blobs stripped:
    # the first keeps a border a chip sits on whole, the second frees a
    # border an icon merged into; the callers take the best of both
    hruns, vruns = [], []
    for strip in (None, thin):
        h_open = _runs(mask, (bridge, 1), (len_h, 1), tilt=tilt_h, thin=strip)
        v_open = _runs(mask, (1, bridge), (1, len_v), tilt=tilt_v, thin=strip)
        hruns += [cv2.boundingRect(c) for c in _contours(h_open)]
        vruns += [cv2.boundingRect(c) for c in _contours(v_open)]
    hruns = [r for r in hruns if r[3] <= thin + tilt_h + int(0.06 * r[2])]
    vruns = [r for r in vruns if r[2] <= thin + tilt_v + int(0.14 * r[3])]
    return hruns, vruns, soft, thin, tilt_h, tilt_v


def guess_tooltip(frame: np.ndarray, cursor_xy: tuple[int, int],
                  scale: float | None = None) -> Quad | None:
    """Where the tooltip must be when the line finder paired nothing:
    its top-left corner CORNER_EXPECTED px down-right of the cursor,
    TIP_W × TIP_H, each edge moved to a border run within TIP_SLACK of
    where it is expected (a bottom row's panel is a little bigger, a
    far kiosk's a little further from the cursor); an edge with no run
    keeps a margin so the far chip is never cut. The quad exists for
    ANY cursor on the frame — the caller must validate the read (a
    whole box, or nothing)."""
    fh, fw = frame.shape[:2]
    s = scale if scale is not None else fw / REFERENCE_WIDTH
    cx, cy = cursor_xy
    wx0, wy0, wx1, wy1 = finder_window(frame.shape, cursor_xy, s)
    if wx1 - wx0 < 20 or wy1 - wy0 < 20:
        return None
    hruns, vruns, _soft, _thin, tilt_h, _tilt_v = _border_runs(frame[wy0:wy1, wx0:wx1], s)
    gx0, gy0 = cx - wx0 + CORNER_EXPECTED * s, cy - wy0 + CORNER_EXPECTED * s
    gx1, gy1 = gx0 + TIP_W * s, gy0 + TIP_H * s
    slack = TIP_SLACK * s

    def nearest(runs, edge_of, expected, overlaps, reach):
        best = None
        for run in runs:
            edge = edge_of(run)
            if overlaps(run) and abs(edge - expected) <= reach:
                if best is None or abs(edge - expected) < abs(best - expected):
                    best = edge
        return best

    def across_x(run):  # a horizontal run along a good part of the panel's width
        x, _y, w, _h = run
        return min(x + w, gx1) - max(x, gx0) >= 0.3 * (gx1 - gx0)

    def across_y(run):
        _x, y, _w, h = run
        return min(y + h, gy1) - max(y, gy0) >= 0.3 * (gy1 - gy0)

    # the tilt dilation padded each run across its direction: take it back
    top = nearest(hruns, lambda r: r[1] + (tilt_h - 1) // 2, gy0, across_x, slack)
    bottom = nearest(hruns, lambda r: r[1] + r[3] - tilt_h // 2, gy1, across_x, 1.5 * slack)
    left = nearest(vruns, lambda r: r[0], gx0, across_y, slack)
    right = nearest(vruns, lambda r: r[0] + r[2], gx1, across_y, 2 * slack)
    x0 = gx0 if left is None else left
    y0 = gy0 if top is None else top
    x1 = gx1 + 56 * s if right is None else right  # unsnapped: room for a wider panel
    y1 = gy1 + 14 * s if bottom is None else bottom
    b = Box(max(0, int(x0) + wx0), max(0, int(y0) + wy0),
            min(fw, int(x1) + wx0), min(fh, int(y1) + wy0))
    if b.w < 100 * s or b.h < 40 * s:
        return None
    return b.quad


def find_tooltip(frame: np.ndarray, cursor_xy: tuple[int, int],
                 scale: float | None = None) -> Quad | None:
    """The tooltip's bounds in frame pixels, or None when nothing
    tooltip-shaped with a bright border sits near the cursor. `scale`
    is the frame's size relative to the 5120-px reference (derived
    from the width when not given — a crop of a frame passes its own)."""
    fh, fw = frame.shape[:2]
    s = scale if scale is not None else fw / REFERENCE_WIDTH
    cx, cy = cursor_xy
    wx0, wy0, wx1, wy1 = finder_window(frame.shape, cursor_xy, s)
    if wx1 - wx0 < 20 or wy1 - wy0 < 20:
        return None
    window = frame[wy0:wy1, wx0:wx1]
    hruns, vruns, soft, thin, tilt_h, _tilt_v = _border_runs(window, s)

    min_w, max_w = 220 * s, 1400 * s
    min_h, max_h = 50 * s, 450 * s
    best: tuple[int, float, float, Box] | None = None
    for tx, ty, tw, th in hruns:
        if not (min_w <= tw <= max_w):
            continue
        for bx_, by, bw, bh in hruns:
            if by <= ty + min_h or by - ty > max_h:
                continue
            # the hovered tile's highlight frame can merge into one of the two
            # runs: the shorter run is the tooltip's own extent, the longer
            # must contain it
            ov = min(tx + tw, bx_ + bw) - max(tx, bx_)
            if ov < 0.9 * min(tw, bw):
                continue
            # the shorter run is the tooltip's own extent (a tile's highlight
            # frame can merge into the longer) — unless the longer run has a
            # side drawn at BOTH its ends, when it is the whole border and the
            # shorter one was cut by an icon sitting on it
            short = (tx, tx + tw) if tw <= bw else (bx_, bx_ + bw)
            long_ = (bx_, bx_ + bw) if tw <= bw else (tx, tx + tw)
            x0, x1 = short
            if PREFER_LONGER and long_[1] - long_[0] > short[1] - short[0] + 2 * thin:
                ys0, ys1 = ty, by + bh
                sl = max(6, int(14 * s)) + int(0.12 * (ys1 - ys0))
                if (_side_coverage(vruns, long_[0], ys0, ys1, sl) >= 0.5
                        and _side_coverage(vruns, long_[1], ys0, ys1, sl) >= 0.5):
                    x0, x1 = long_
            # the tilt dilation padded each run across its direction: take it back
            y0, y1 = ty + (tilt_h - 1) // 2, by + bh - tilt_h // 2
            height = y1 - y0
            aspect = (x1 - x0) / height
            if not (1.8 <= aspect <= 9.0):
                continue
            # a side: a vertical run near either edge spanning most of the
            # height (the far edge is often too dim to survive the opening);
            # a slanted side's rectangle starts up to its lean away from the corner
            slack = max(6, int(14 * s)) + int(0.12 * height)
            sides = max(_side_coverage(vruns, x0, y0, y1, slack),
                        _side_coverage(vruns, x1, y0, y1, slack))
            if sides < 0.5:
                continue
            # the cursor rule: the cursor is just outside the panel's top-left
            # corner, or inside the panel when an edge of the kiosk pushed it
            m = CURSOR_MARGIN * s
            if not (x0 + wx0 - m <= cx <= x1 + wx0 + m and y0 + wy0 - m <= cy <= y1 + wy0 + m):
                continue
            b = Box(x0, y0, x1, y1)
            # the perimeter band is as thick as the slanted lines are
            score = _border_score(soft, b, band=max(3, thin // 2, th - tilt_h + 1, bh - tilt_h + 1))
            if score < 0.4:
                continue
            dx, dy = x0 + wx0 - cx, y0 + wy0 - cy
            off = abs(dx - CORNER_EXPECTED * s) + abs(dy - CORNER_EXPECTED * s)
            # a panel whose top edge is where the cursor puts it goes before
            # any other, whatever the scores: the hovered tile's highlight
            # frame, closed underneath by the tooltip's own top edge, is a
            # brighter and more complete rectangle than the tooltip (field,
            # 2026-12-29, Pyro kiosks: the rightmost column took 4-6 tries)
            placed = 0 if abs(dy - CORNER_EXPECTED * s) <= TIP_SLACK * s else 1
            cand = (placed, -score, off, b)
            if best is None or cand[:3] < best[:3]:
                best = cand
    if best is None:
        return None
    b = best[3]
    return Box(b.x0 + wx0, b.y0 + wy0, b.x1 + wx0, b.y1 + wy0).quad


def crop_tooltip(frame: np.ndarray, quad: Quad, pad: int = CROP_PAD) -> np.ndarray:
    """Plain crop with a small pad. The tooltip is screen-space UI, flat
    however the kiosk is viewed, so no warp is needed."""
    xs = [int(p[0]) for p in quad]
    ys = [int(p[1]) for p in quad]
    x0, x1 = max(0, min(xs) - pad), min(frame.shape[1], max(xs) + pad)
    y0, y1 = max(0, min(ys) - pad), min(frame.shape[0], max(ys) + pad)
    return frame[y0:y1, x0:x1].copy()


# ---- read ------------------------------------------------------------------


def _enhance(img: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    lab[:, :, 0] = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(4, 4)).apply(lab[:, :, 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def ocr_tooltip(crop: np.ndarray, zoom: float = CROP_ZOOM) -> list[WordBox]:
    """OCR words of a tooltip crop, in CROP pixel coordinates."""
    work = cv2.resize(_enhance(crop), None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    # a tooltip is screen-space UI, never turned: no direction guess
    words = engine.run_rapidocr(work, upright=True)
    out = []
    for w in words:
        quad: Quad = tuple((p[0] / zoom, p[1] / zoom) for p in w.quad)  # type: ignore[assignment]
        out.append(WordBox(text=w.text, conf=w.conf, quad=quad))
    return out


def lines_of(words: list[WordBox]) -> list[list[WordBox]]:
    """Words grouped into lines by vertical centre, top to bottom, each
    line left to right."""
    if not words:
        return []
    heights = sorted(w.height for w in words)
    tol = max(4.0, heights[len(heights) // 2] * 0.6)
    lines: list[list[WordBox]] = []
    for w in sorted(words, key=lambda w: w.cy):
        if lines and abs(w.cy - sum(x.cy for x in lines[-1]) / len(lines[-1])) <= tol:
            lines[-1].append(w)
        else:
            lines.append([w])
    return [sorted(line, key=lambda w: w.left) for line in lines]


def _text(line: list[WordBox]) -> str:
    return " ".join(w.text for w in line)


def _conf(line: list[WordBox]) -> float:
    return min((w.conf for w in line), default=0.0)


_O_IN_NUMBER = re.compile(r"(?<=[\d.,])[Oo]|[Oo](?=[.,]\d)")
_I_IN_NUMBER = re.compile(r"(?<=[\d.,])[Il|]|[Il|](?=[.,]\d)")
# a full 1 SCU box's lone `1` read as a letter: `I SCU`, `ISCU`, `LSCU`
_I_BEFORE_SCU = re.compile(r"(?<![A-Za-z\d.,])[IlL|]\s*(?=" + SCU + r"\b)")


def _numfix(text: str) -> str:
    """OCR lookalikes next to digits: `1.0OSCU` → `1.00SCU`, `O.624` →
    `0.624`, `1.I` → `1.1` (field, 2026-11-14: a capacity lost to one O);
    `I SCU` → `1 SCU` (field, 2026-12-29)."""
    return _I_BEFORE_SCU.sub("1 ", _I_IN_NUMBER.sub("1", _O_IN_NUMBER.sub("0", text)))


def parse_tooltip(words: list[WordBox], vocab: Vocab) -> BoxRead:
    """Tooltip words → BoxRead (OCR provenance). Shape, not position:
    the first line is the title, the line that says CAPACITY carries
    the box size, a later line with a number and an SCU is the content
    row (quality chip + fill chip); no content row = an empty box."""
    lines = lines_of(words)
    title = lines[0] if lines else []
    cap_i = next((i for i, ln in enumerate(lines) if CAPACITY_RE.search(_numfix(_text(ln)))),
                 None)
    cap_m = CAPACITY_RE.search(_numfix(_text(lines[cap_i]))) if cap_i is not None else None

    capacity = missing_field(OCR)
    milli = None
    if cap_m:
        raw = cap_m.group(1).replace(",", ".")
        snapped = snap_capacity(parse_float(raw))
        capacity = Field(
            snapped, raw, _conf(lines[cap_i]),
            FieldStatus.UNMATCHED if snapped is None else FieldStatus.OK, OCR,
            bbox=_line_quad(lines[cap_i]),
        )
    elif (milli := next(((i, MILLI_CAPACITY_RE.search(_text(ln))) for i, ln in enumerate(lines)
                         if MILLI_CAPACITY_RE.search(_text(ln))), None)) is not None:
        # a gem (field, 2026-11-14, Aphorite): one piece, 1 mSCU — counted in
        # pieces by the tile's `X13`, pushed as a quantity of pieces, no box
        # the eighth-SCU box says "Capacity: 125.00mSCU" (field, 2026-12-29,
        # hand-gathered Hephaestanite): a box holding SCU, not a piece
        cap_i = milli[0]
        m_raw = milli[1].group(0)
        thousandths = parse_float(milli[1].group(1).replace(",", "."))
        if thousandths is not None and thousandths >= 2:
            snapped = snap_capacity(thousandths / 1000)
            capacity = Field(snapped, m_raw, _conf(lines[cap_i]),
                             FieldStatus.UNMATCHED if snapped is None else FieldStatus.OK, OCR,
                             bbox=_line_quad(lines[cap_i]))
        else:
            capacity = Field(PIECE_SCU, m_raw, _conf(lines[cap_i]), FieldStatus.OK, OCR,
                             bbox=_line_quad(lines[cap_i]))
    else:
        # a µSCU capacity is another item's tooltip, never a box: the raw
        # is kept so the dialog can show why it was passed over
        micro = next((MICRO_CAPACITY_RE.search(_text(ln)) for ln in lines
                      if MICRO_CAPACITY_RE.search(_text(ln))), None)
        if micro:
            capacity = Field(None, micro.group(0), 0.0, FieldStatus.UNMATCHED, OCR)

    content: list[WordBox] | None = None
    start = (cap_i + 1) if cap_i is not None else 1
    for ln in lines[start:]:
        t = _numfix(_text(ln))
        if FILL_RE.search(t) or any(QUALITY_RE.match(w.text) for w in ln):
            content = ln
            break

    fill = missing_field(OCR)
    quality = missing_field(OCR)
    name_raw = _text(title)
    name_conf = _conf(title)
    if content is not None:
        fill_m = FILL_RE.search(_numfix(_text(content)))
        if fill_m:
            raw = fill_m.group(1).replace(",", ".")
            value = parse_float(raw)
            fill = Field(value, raw, _conf(content), FieldStatus.OK, OCR, bbox=_line_quad(content))
        # the fill chip's word(s): "1 SCU", "1SCU", or "1" followed by "SCU"
        fill_idx: set[int] = set()
        for i, w in enumerate(content):
            if FILL_RE.search(_numfix(w.text)):
                fill_idx.add(i)
            elif (w.text.strip().upper() == "SCU" and i > 0
                  and re.search(r"\d", content[i - 1].text)):
                fill_idx.update({i - 1, i})
        # the quality chip: the other bare number on the row — an all-digit
        # word first; one with a lookalike letter only when there is none
        # (field, 2026-11-14: the material chip read `1r00` outranked `874`)
        for strict in (True, False):
            for i, w in enumerate(content):
                if i in fill_idx or re.search(r"[A-Za-z]{2,}", w.text):
                    continue
                t = w.text.strip()
                if strict and not QUALITY_RE.match(t):
                    continue
                clean = re.sub(r"\D", "", t)
                if clean and QUALITY_RE.match(clean):
                    quality = Field(parse_int(clean), w.text, w.conf, FieldStatus.OK, OCR,
                                    bbox=w.quad)
                    break
            if quality.value is not None:
                break
        alpha = [w for w in content
                 if re.search(r"[A-Za-z]{3,}", w.text) and "SCU" not in w.text.upper()]
        if alpha:
            name_raw, name_conf = alpha[0].text, alpha[0].conf
    empty = content is None and (cap_m is not None or milli is not None)

    material = Field(
        None, name_raw, name_conf,
        FieldStatus.MISSING if not name_raw.strip() else FieldStatus.LOW_CONF, OCR,
        bbox=_line_quad(title) if title else None,
    )
    material = match_material(material, vocab, quality.value)
    if material.value and quality.value is not None:
        quality = snap_quality(quality, vocab.tiers.get(material.value, ()))
    if fill.value is not None:
        if fill.value <= 0:
            fill.status = FieldStatus.UNMATCHED
        elif capacity.value is not None and fill.value > capacity.value + 0.0005:
            fill.status = FieldStatus.UNMATCHED
    count = Field(1, "", 1.0, FieldStatus.OK, "")
    return BoxRead(material=material, quality=quality, capacity=capacity, fill=fill,
                   count=count, empty=empty)


def _line_quad(line: list[WordBox]) -> Quad | None:
    if not line:
        return None
    xs = [p[0] for w in line for p in w.quad]
    ys = [p[1] for w in line for p in w.quad]
    return ((min(xs), min(ys)), (max(xs), min(ys)), (max(xs), max(ys)), (min(xs), max(ys)))


def read_tooltip(crop: np.ndarray, vocab: Vocab) -> BoxRead:
    """OCR path end to end over one tooltip crop; the lines as read
    stay on the result as `text`."""
    words = ocr_tooltip(crop)
    read = parse_tooltip(words, vocab)
    read.text = " | ".join(_text(line) for line in lines_of(words))
    return read


def offset_read(read: BoxRead, dx: float, dy: float) -> BoxRead:
    """Field bboxes from crop pixels to frame pixels."""
    for _name, f in read.fields():
        if f.bbox is not None:
            f.bbox = tuple((p[0] + dx, p[1] + dy) for p in f.bbox)  # type: ignore[assignment]
    return read
