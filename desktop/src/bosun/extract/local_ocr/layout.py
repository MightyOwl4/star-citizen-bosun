"""Pure-geometry layout reconstruction over OCR word boxes.

No image or OCR-runtime access — everything here is testable with
synthetic WordBox lists. Column values are assigned by RANK ORDER of
the numeric boxes (skew-tolerant); header anchors only detect missing
cells. Confidences are raw OCR values — validation upgrades them.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    Quad,
    RefineryScreen,
    WordBox,
    WorkOrderPanel,
    missing_field,
)

_NUMERIC = re.compile(r"^[0-9BOIlSZGAoQD|.,'’ ]+$")
_HAS_DIGIT = re.compile(r"[0-9]")
_LETTERS = re.compile(r"[A-Za-z]")

BANNED_STATION_WORDS = (
    "REFINERY", "SYSTEM", "REFINEMENT", "CENTER", "MODULE",
    "USER", "FUNDS", "AUEC", "PROCESSING",
    # left-panel headers that intrude into the top strip — without
    # these, "STATION PROFILE" can masquerade as the station name
    "PROFILE", "SPECIALIZATIONS", "MATERIAL",
)


def _fuzzy(text: str, target: str, threshold: int = 82) -> bool:
    return fuzz.ratio(text.upper(), target) >= threshold


def explode_words(words: list[WordBox]) -> list[WordBox]:
    """OCR often merges a whole line into one box ("QUALITY YIELD TODO
    DONE"). Split on whitespace into sub-boxes with x-ranges allocated
    proportionally to character counts."""
    out: list[WordBox] = []
    for w in words:
        parts = w.text.split()
        if len(parts) <= 1:
            out.append(w)
            continue
        total_chars = sum(len(p) for p in parts) + (len(parts) - 1)
        left = w.left
        width = w.right - w.left
        ys = [p[1] for p in w.quad]
        y0, y1 = min(ys), max(ys)
        cursor = 0
        for p in parts:
            x0 = left + width * (cursor / total_chars)
            x1 = left + width * ((cursor + len(p)) / total_chars)
            out.append(
                WordBox(text=p, conf=w.conf, quad=((x0, y0), (x1, y0), (x1, y1), (x0, y1)))
            )
            cursor += len(p) + 1
    return out


def looks_numeric(text: str) -> bool:
    t = text.strip()
    return bool(t) and bool(_HAS_DIGIT.search(t)) and bool(_NUMERIC.fullmatch(t))


def _union_quad(boxes: list[WordBox]) -> Quad:
    xs = [p[0] for b in boxes for p in b.quad]
    ys = [p[1] for b in boxes for p in b.quad]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    return ((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def _field_from(boxes: list[WordBox]) -> Field[str]:
    text = " ".join(b.text for b in boxes)
    return Field(
        value=None,
        raw=text,
        conf=min((b.conf for b in boxes), default=0.0),
        status=FieldStatus.LOW_CONF,
        source="rapidocr",
        bbox=_union_quad(boxes) if boxes else None,
    )


def find_station(words: list[WordBox], img_height: float) -> Field[str]:
    """The station name is the tall text line in the top strip that is
    not one of the fixed banner labels."""
    top = [w for w in words if w.cy < img_height * 0.2]
    # digits alone don't disqualify: most refinery stations START with a
    # digit-bearing token ("MIC-L5 …"), and OCR sometimes fuses the whole
    # title into one box — vetoing on any digit handed the crown to the
    # "STATION PROFILE" panel header. Require letter-dominance instead;
    # funds/versions stay numeric-heavy and fail the letter count.
    candidates = [
        w
        for w in top
        if not looks_numeric(w.text)
        and len(w.text) >= 4
        and len(_LETTERS.findall(w.text)) >= 3
        and len(_LETTERS.findall(w.text)) >= len(_HAS_DIGIT.findall(w.text))
        and not any(_fuzzy(part, banned, 75) for banned in BANNED_STATION_WORDS
                    for part in w.text.upper().split())
    ]
    if not candidates:
        return missing_field("rapidocr")
    tallest = max(candidates, key=lambda w: w.height)
    line = sorted(
        (w for w in candidates if abs(w.cy - tallest.cy) < tallest.height * 0.6),
        key=lambda w: w.cx,
    )
    # the banner's other fields (USER, FUNDS) and the game's
    # r_displayinfo overlay share the title's baseline far to the
    # right: the name is the run of words from the left edge with no
    # gap wider than two letter heights (2026-11-10: "RUIN STATION
    # //MODULE-FD67 MIGHTYOWL4 Carrent ptayer Graphics …" was the
    # whole strip, logged verbatim)
    kept = line[:1]
    for w in line[1:]:
        left = min(p[0] for p in w.quad)
        prev_right = max(p[0] for p in kept[-1].quad)
        if left - prev_right > tallest.height * 2:
            break
        kept.append(w)
    return _field_from(kept)


def find_panels(words: list[WordBox], img_width: float) -> list[tuple[float, float]]:
    """Panel x-ranges. Panels are LEFT-anchored by their "WORK ORDER"
    label and RIGHT-bounded by their "DONE" column header — the
    centered PROCESSING title is only a fallback, since midpoint splits
    around it cut left-aligned content off."""
    orders = sorted(
        (
            w
            for w in words
            if "ORDER" in w.text.upper() and not looks_numeric(w.text)
        ),
        key=lambda w: w.cx,
    )

    def is_done_anchor(w: WordBox) -> bool:
        compact = w.text.upper().replace(" ", "")
        return compact.endswith("DONE") or _fuzzy(w.text, "DONE", 85)

    dones = sorted((w for w in words if is_done_anchor(w)), key=lambda w: w.right)
    bounds: list[tuple[float, float]] = []
    if orders:
        for i, o in enumerate(orders):
            next_left = orders[i + 1].left - 20 if i + 1 < len(orders) else img_width
            done = next(
                (
                    d
                    for d in dones
                    if d.right > o.left and d.right < next_left
                    and abs(d.cy - o.cy) < o.height * 4
                ),
                None,
            )
            left = o.left
            if done is not None:
                width = done.right - left
                right = min(done.right + width * 0.15, next_left)
                bounds.append((left - width * 0.08, right))
            else:
                bounds.append((left - 30, min(next_left, img_width)))
        return bounds
    # fallback: midpoints between PROCESSING titles
    candidates = [
        w for w in words if _fuzzy(w.text, "PROCESSING") and "//" not in w.text
    ]
    if not candidates:
        return []
    tallest = max(w.height for w in candidates)
    anchors = sorted(
        (w for w in candidates if w.height >= tallest * 0.7), key=lambda w: w.cx
    )
    for i, a in enumerate(anchors):
        left = 0.0 if i == 0 else (anchors[i - 1].cx + a.cx) / 2
        right = img_width if i == len(anchors) - 1 else (a.cx + anchors[i + 1].cx) / 2
        bounds.append((left, right))
    return bounds


def _panel_words(words: list[WordBox], bounds: tuple[float, float]) -> list[WordBox]:
    left, right = bounds
    return [w for w in words if left <= w.cx < right]


def _group_rows(words: list[WordBox]) -> list[list[WordBox]]:
    if not words:
        return []
    heights = sorted(w.height for w in words)
    median_h = heights[len(heights) // 2]
    rows: list[list[WordBox]] = []
    for w in sorted(words, key=lambda w: w.cy):
        if rows and abs(w.cy - rows[-1][-1].cy) <= median_h * 0.7:
            rows[-1].append(w)
        else:
            rows.append([w])
    return [sorted(r, key=lambda w: w.cx) for r in rows]


# The order-SETUP panel ("WORK ORDER 0") sits pinned outside the
# horizontal scroll and carries a MATERIALS SELECTED table whose rows
# (material, tier-constant quality, qty) would validate as plausible
# yields — it must never be parsed as a work order. Two independent
# marker hits required so one OCR artifact can't disqualify a real
# panel.
SETUP_MARKERS = ("SETUP", "MANIFEST", "SELECTED", "QUOTE", "CANCEL")


def is_setup_panel(words: list[WordBox]) -> bool:
    hits = 0
    for marker in SETUP_MARKERS:
        if any(marker in w.text.upper() for w in words):
            hits += 1
            if hits >= 2:
                return True
    return False


def parse_panel(words: list[WordBox]) -> WorkOrderPanel:
    # COMPLETED panels: big title + "WORK ORDER COMPLETE" banner; the
    # table drops TO DO / DONE (rows are QUALITY + YIELD only)
    completed = any(
        _fuzzy(w.text, "COMPLETED", 85) or _fuzzy(w.text, "COMPLETE", 88)
        for w in words
        if "//" not in w.text
    )
    # anchors
    header = next(
        (w for w in words if _fuzzy(w.text, "QUALITY", 80) or "QUALITY" in w.text.upper()),
        None,
    )
    order_words = [w for w in words if "ORDER" in w.text.upper()]
    footer_yield = None
    footer_by_unit = False
    time_anchor = None
    for w in words:
        up = w.text.upper()
        if header is not None and w.cy > header.cy + header.height * 2:
            if _fuzzy(up.replace("//", "").strip(), "YIELD", 85) and (
                footer_yield is None or w.cy < footer_yield.cy
            ):
                footer_yield = w
        if "REMAINING" in up or _fuzzy(up, "TIME REMAINING", 80):
            time_anchor = w
    if footer_yield is None and header is not None:
        # the YIELD label was clipped or missed, but its line still ends
        # in the "cSCU" unit: without a footer the rows run on down the
        # panel and the total (then the keypad strip) becomes a material
        units = [
            w
            for w in words
            if w.cy > header.cy + header.height * 2
            and w.text.upper().rstrip(".") == "CSCU"
        ]
        if units:
            unit = min(units, key=lambda w: w.cy)
            # anchor on what is left of the label, or on the unit itself
            # (the total is then whatever number sits on that line)
            line = [
                w for w in words
                if abs(w.cy - unit.cy) < unit.height and not looks_numeric(w.text)
            ]
            footer_yield = min(line, key=lambda w: w.left)
            footer_by_unit = True

    # order number: digits inside/next to the WORK ORDER anchor line
    order_no: Field[int] = missing_field("rapidocr")
    for ow in order_words:
        inline = re.search(r"(\d+)\s*$", ow.text)
        if inline:
            order_no = Field(int(inline.group(1)), ow.text, ow.conf, FieldStatus.OK,
                             "rapidocr", ow.quad)
            break
        neighbor = min(
            (
                w
                for w in words
                if w is not ow
                and abs(w.cy - ow.cy) < ow.height
                and w.cx > ow.cx
                and looks_numeric(w.text)
            ),
            key=lambda w: w.cx,  # nearest — NOT the "// DETAILS 01" tag
            default=None,
        )
        if neighbor:
            digits = re.sub(r"\D", "", neighbor.text)
            # zero-padded numbers are the "// DETAILS 01" section tags,
            # never the order number (terminal shows those unpadded)
            if digits and not digits.startswith("0") and "//" not in neighbor.text:
                order_no = Field(int(digits), neighbor.text, neighbor.conf,
                                 FieldStatus.OK, "rapidocr", neighbor.quad)
                break
    if order_no.value is None and order_words:
        # the lone digit is often too small for the OCR pass (misses
        # 100% at MIC-L5) — leave a hunting region right of the label
        # so the targeted re-read can dig the number out of the pixels
        ow = min(order_words, key=lambda w: w.cy)
        h = ow.height
        x0, x1 = ow.right + 2, ow.right + 2 + max(40.0, ow.right - ow.left)
        # tight vertical band: the COMPLETED hazard stripes sit right
        # above the label and poison the re-read when included
        y0, y1 = ow.cy - h * 0.7, ow.cy + h * 0.7
        order_no = Field(None, "", 0.0, FieldStatus.MISSING, "rapidocr",
                         ((x0, y0), (x1, y0), (x1, y1), (x0, y1)))

    rows: list[MaterialRow] = []
    rows_truncated = False
    if header is not None:
        top = header.cy + header.height
        bottom = footer_yield.cy - footer_yield.height if footer_yield else float("inf")
        body = [w for w in words if top < w.cy < bottom]
        for line in _group_rows(body):
            numeric = [w for w in line if looks_numeric(w.text)]
            name_boxes = [w for w in line if not looks_numeric(w.text)]
            if not numeric or not name_boxes:
                continue
            cells: list[Field[int]]
            if completed and len(numeric) == 2:
                # QUALITY + YIELD; the order is done: todo=0, done=yield
                q, y = numeric
                cells = [
                    Field(None, q.text, q.conf, FieldStatus.LOW_CONF, "rapidocr", q.quad),
                    Field(None, y.text, y.conf, FieldStatus.LOW_CONF, "rapidocr", y.quad),
                    Field(0, "0", y.conf, FieldStatus.OK, "derived", None),
                    Field(None, y.text, y.conf, FieldStatus.LOW_CONF, "derived", y.quad),
                ]
            elif len(numeric) == 4:
                cells = [
                    Field(None, w.text, w.conf, FieldStatus.LOW_CONF, "rapidocr", w.quad)
                    for w in numeric
                ]
            else:
                # cells fused into digit runs — hand the concatenated
                # string to validation for domain-constrained
                # segmentation (tier-constant prefix + todo+done=yield)
                joined = "".join(w.text for w in numeric)
                cells = [
                    Field(None, joined, min(w.conf for w in numeric),
                          FieldStatus.LOW_CONF, "merged-digits", _union_quad(numeric)),
                    missing_field("merged-digits"),
                    missing_field("merged-digits"),
                    missing_field("merged-digits"),
                ]
            rows.append(
                MaterialRow(
                    material=_field_from(name_boxes),
                    quality=cells[0],
                    yield_cscu=cells[1],
                    todo_cscu=cells[2],
                    done_cscu=cells[3],
                )
            )
        if footer_yield is not None and rows:
            last_bottom = max(p[1] for p in (rows[-1].done_cscu.bbox or ((0, 0),) * 4))
            if footer_yield.cy - last_bottom < footer_yield.height * 1.5:
                rows_truncated = True

    total = missing_field("rapidocr")
    if footer_yield is not None:
        neighbors = [
            w
            for w in words
            if w is not footer_yield
            and abs(w.cy - footer_yield.cy) < footer_yield.height
            and (footer_by_unit or w.cx > footer_yield.cx)
            and looks_numeric(w.text.replace("cSCU", "").replace("CSCU", ""))
        ]
        if neighbors:
            n = neighbors[0]
            total = Field(None, n.text.replace("cSCU", "").strip(), n.conf,
                          FieldStatus.LOW_CONF, "rapidocr", n.quad)

    time_field = missing_field("rapidocr")
    if time_anchor is not None:
        parts = sorted(
            (
                w
                for w in words
                if w is not time_anchor
                and abs(w.cy - time_anchor.cy) < time_anchor.height
                and w.cx > time_anchor.cx
                and _HAS_DIGIT.search(w.text)  # "11h", "29m" — not stray labels
            ),
            key=lambda w: w.cx,
        )
        if parts:
            time_field = _field_from(parts)
        else:
            trailing = re.search(r"(\d.*)$", time_anchor.text)
            if trailing:
                time_field = Field(None, trailing.group(1), time_anchor.conf,
                                   FieldStatus.LOW_CONF, "rapidocr", time_anchor.quad)

    return WorkOrderPanel(
        order_no=order_no,
        rows=rows,
        total_yield_cscu=Field(None, total.raw, total.conf, total.status,
                               total.source, total.bbox),
        time_remaining_s=Field(None, time_field.raw, time_field.conf,
                               time_field.status, time_field.source, time_field.bbox),
        rows_truncated=rows_truncated,
        completed=completed,
    )


def infer_missing_order_numbers(panels: list[WorkOrderPanel]) -> None:
    """Order numbers ascend left-to-right on the terminal. When OCR
    misses one (the lone digit is tiny), infer it RELATIVE to a panel
    whose number was actually read — never from screen position alone:
    horizontal scroll means the leftmost visible panel can be any
    order (seen live: order 1 scrolled off, leftmost was order 2).
    With no anchor at all the number stays MISSING (skipped on push,
    editable in the dialog)."""
    def _infer(p: WorkOrderPanel, guess: int) -> None:
        if guess >= 1:
            p.order_no = Field(guess, p.order_no.raw, 0.6, FieldStatus.LOW_CONF,
                               "inferred", p.order_no.bbox)

    # visible orders are CONSECUTIVE ascending: anchored numbers must
    # satisfy value_j - value_i == j - i. If they disagree, one glyph
    # was misread — trust only the most confident anchor and re-derive
    # the rest relative to it.
    anchored = [i for i, p in enumerate(panels) if p.order_no.value is not None]
    consistent = all(
        panels[j].order_no.value - panels[i].order_no.value == j - i
        for i, j in zip(anchored, anchored[1:], strict=False)
    )
    if not consistent:
        best = max(anchored, key=lambda i: panels[i].order_no.conf)
        for i in anchored:
            if i != best:
                p = panels[i]
                p.order_no = Field(None, p.order_no.raw, 0.0,
                                   FieldStatus.LOW_CONF, "conflict", p.order_no.bbox)

    # left-to-right off anchored left neighbours, then the mirror pass
    for i, p in enumerate(panels):
        if p.order_no.value is None and i > 0 and panels[i - 1].order_no.value is not None:
            _infer(p, panels[i - 1].order_no.value + 1)
    for i in range(len(panels) - 2, -1, -1):
        p = panels[i]
        if p.order_no.value is None and panels[i + 1].order_no.value is not None:
            _infer(p, panels[i + 1].order_no.value - 1)


def reconstruct(words: list[WordBox], img_width: float, img_height: float) -> RefineryScreen:
    words = explode_words(words)
    station = find_station(words, img_height)
    panel_bounds = find_panels(words, img_width)
    panels = [parse_panel(_panel_words(words, b)) for b in panel_bounds]
    panels = [p for p in panels if p.rows or p.order_no.value is not None]
    infer_missing_order_numbers(panels)
    return RefineryScreen(station=station, panels=panels, extractor="local-ocr")
