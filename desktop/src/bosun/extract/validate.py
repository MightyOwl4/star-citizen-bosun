"""Backend-agnostic validation: domain facts correct noisy extraction.

Order matters: character-class repair -> vocabulary matching -> quality
snapping to the material's 8 tier constants -> row arithmetic
(todo + done = yield). Confidence is REPLACED by validation evidence,
not averaged — an exact tier match outranks any OCR confidence.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz, process

from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
)
from bosun.vocab import Vocab

DIGIT_CONFUSIONS = str.maketrans(
    {
        "B": "8", "O": "0", "o": "0", "Q": "0", "D": "0",
        "I": "1", "l": "1", "|": "1", "i": "1",
        "S": "5", "s": "5", "Z": "2", "z": "2", "G": "6", "A": "4",
        ",": "", " ": "", "'": "", "’": "",
    }
)

TIME_RE = re.compile(r"(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?", re.IGNORECASE)


def arithmetic_holds(todo: int, done: int, yield_: int) -> bool:
    """to do + done is the yield, or ONE ABOVE it — never below. The
    kiosk rounds to do and done up and the yield down: of 275 in-progress
    rows in the field corpus (2026-12-10) 186 summed to yield + 1, 89 to
    the yield, none to yield - 1. So a sum below the yield is a misread,
    not rounding."""
    return 0 <= (todo + done) - yield_ <= 1


def repair_digits(raw: str) -> str:
    return raw.translate(DIGIT_CONFUSIONS)


def parse_int(raw: str) -> int | None:
    cleaned = repair_digits(raw)
    cleaned = re.sub(r"[^0-9]", "", cleaned)
    return int(cleaned) if cleaned else None


def parse_float(raw: str) -> float | None:
    cleaned = repair_digits(raw)
    cleaned = re.sub(r"[^0-9.]", "", cleaned)
    try:
        return float(cleaned) if cleaned else None
    except ValueError:
        return None


def parse_time_s(raw: str) -> int | None:
    text = raw.strip()
    m = TIME_RE.fullmatch(text)
    if m and any(m.groups()):
        h, mi, s = (int(g) if g else 0 for g in m.groups())
        return h * 3600 + mi * 60 + s
    # OCR noise tolerance: the strict match rejects the whole string
    # over one bad glyph ("31m 41s" read as "31m 415" — s→5 — lost a
    # live order's ETA, 2026-07-22). Harvest the valid h/m/s tokens
    # instead; a dropped unit only costs sub-minute ETA precision.
    # A digit read as its look-alike letter loses the token whole:
    # "41m 51s" came back as "4lm 5ls" and the order showed no time
    # (2026-12-27). Beside a digit, l / I / | is a 1 and O is a 0.
    for _ in range(3):
        text = re.sub(r"(?<=\d)[lI|]|[lI|](?=\d)", "1", text)
        text = re.sub(r"(?<=\d)[Oo]|[Oo](?=\d)", "0", text)
    total = 0
    seen = False
    for tok in re.finditer(r"(\d+)\s*([hms])", text, re.IGNORECASE):
        total += int(tok.group(1)) * {"h": 3600, "m": 60, "s": 1}[tok.group(2).lower()]
        seen = True
    return total if seen else None


def match_material(field: Field[str], vocab: Vocab, quality_hint: int | None) -> Field[str]:
    if not field.raw.strip():
        field.status = FieldStatus.MISSING
        return field
    # strip stray punctuation — on short names one dot sinks the score
    # below threshold ("TIN." vs TIN, seen live)
    query = re.sub(r"[^A-Z0-9 ]", " ", field.raw.upper()).strip()
    # a unit or a number is not a name: "SCU", "1.00SCU", "X1" are the
    # capacity line or a stack chip read where the name should be, and
    # fuzzing them snapped to SCRAP and NITROGEN (field, 2026-11-19).
    # Fewer than three letters beyond those tokens → unmatched, so the
    # read counts as torn and the tile is retried.
    letters = re.sub(r"SCU|X\d*|[^A-Z]", "", query)
    if not query or len(letters) < 3:
        field.value = None
        field.status = FieldStatus.UNMATCHED
        field.conf = 0.0
        return field
    hits = process.extract(query, list(vocab.materials.keys()), scorer=fuzz.WRatio, limit=2)
    if not hits:
        field.status = FieldStatus.UNMATCHED
        field.conf = 0.0
        return field
    (name, score, _), *rest = hits
    # joint inference: near-tie broken by whose tier table contains the
    # OCR'd quality
    if rest and rest[0][1] >= score - 5 and quality_hint is not None:
        for cand, _s, _i in hits:
            if quality_hint in vocab.tiers.get(vocab.materials[cand], ()):
                name, score = cand, max(score, 88)
                break
    if score >= 88:
        field.value = vocab.materials[name]
        field.status = FieldStatus.OK if query == name else FieldStatus.SNAPPED
        field.conf = max(field.conf, min(0.97, score / 100))
    elif score >= 70:
        field.value = vocab.materials[name]
        field.status = FieldStatus.LOW_CONF
        field.conf = 0.5 + (score - 70) / 18 * 0.35
    else:
        field.value = None
        field.status = FieldStatus.UNMATCHED
        field.conf = 0.0
    return field


def snap_quality(field: Field[int], tiers: tuple[int, ...]) -> Field[int]:
    value = field.value if field.value is not None else parse_int(field.raw)
    if value is None:
        field.status = FieldStatus.MISSING if not field.raw else FieldStatus.UNMATCHED
        field.conf = 0.0
        return field
    if not tiers:
        field.value = value
        field.status = FieldStatus.LOW_CONF  # nothing to validate against
        field.conf = min(field.conf, 0.7)
        return field
    if value in tiers:
        field.value = value
        field.status = FieldStatus.OK
        field.conf = max(field.conf, 0.97)  # domain proof beats OCR conf
        return field
    # single digit-substitution distance to exactly one constant?
    text = str(value)
    candidates = [
        t
        for t in tiers
        if len(str(t)) == len(text)
        and sum(a != b for a, b in zip(text, str(t), strict=True)) == 1
    ]
    if len(candidates) == 1:
        field.value = candidates[0]
        field.status = FieldStatus.SNAPPED
        field.conf = 0.85
        return field
    if len(candidates) > 1:
        field.value = min(candidates, key=lambda t: abs(t - value))
        field.status = FieldStatus.LOW_CONF
        field.conf = 0.5
        return field
    # single dropped/extra digit (seen live: TIN quality read "88" for
    # tier constant 880) — snap only when exactly one constant is one
    # insert/delete away
    def _one_indel(a: str, b: str) -> bool:
        if len(a) > len(b):
            a, b = b, a
        if len(b) - len(a) != 1:
            return False
        return any(a == b[:i] + b[i + 1:] for i in range(len(b)))

    indel = [t for t in tiers if _one_indel(text, str(t))]
    if len(indel) == 1:
        field.value = indel[0]
        field.status = FieldStatus.SNAPPED
        field.conf = 0.8
    else:
        field.value = value
        field.status = FieldStatus.UNMATCHED
        field.conf = min(field.conf, 0.4)
    return field


def segment_merged_digits(row: MaterialRow, tiers: tuple[int, ...]) -> bool:
    """OCR fused the four numeric cells into one digit run (e.g.
    "33016521439213"). Domain constraints make the split deterministic:
    QUALITY must be a tier constant PREFIX, and the remainder must cut
    into yield/todo/done with todo + done = yield (or one above). A unique
    solution is triple-corroborated — strong evidence."""
    digits = re.sub(r"\D", "", repair_digits(row.quality.raw))
    if len(digits) < 4:
        return False
    solutions: list[tuple[int, int, int, int]] = []
    for tier in tiers:
        prefix = str(tier)
        head = digits[: len(prefix)]
        if len(head) < len(prefix):
            continue
        # exact prefix, or one misread digit in it (9→3 etc.)
        substitutions = sum(a != b for a, b in zip(head, prefix, strict=True))
        if substitutions > 1:
            continue
        rest = digits[len(prefix):]
        for i in range(1, len(rest) - 1):
            for j in range(i + 1, len(rest)):
                y, t, d = int(rest[:i]), int(rest[i:j]), int(rest[j:])
                if arithmetic_holds(t, d, y):
                    solutions.append((tier, y, t, d))
    exact = [s for s in solutions if s[2] + s[3] == s[1]]
    pool = exact or solutions
    if len(pool) != 1:
        return False
    tier, y, t, d = pool[0]
    conf = 0.93 if exact else 0.85
    bbox = row.quality.bbox
    row.quality = Field(tier, row.quality.raw, conf, FieldStatus.SNAPPED,
                        "segmentation", bbox)
    row.yield_cscu = Field(y, str(y), conf, FieldStatus.REPAIRED, "segmentation", bbox)
    row.todo_cscu = Field(t, str(t), conf, FieldStatus.REPAIRED, "segmentation", bbox)
    row.done_cscu = Field(d, str(d), conf, FieldStatus.REPAIRED, "segmentation", bbox)
    return True


def segment_merged_pair(row: MaterialRow, tiers: tuple[int, ...]) -> bool:
    """Completed-panel variant: rows carry only QUALITY + YIELD, so a
    fused run splits as tier-constant prefix + remainder-as-yield."""
    digits = re.sub(r"\D", "", repair_digits(row.quality.raw))
    if len(digits) < 4:
        return False
    solutions: list[tuple[int, int, int]] = []  # (tier, yield, prefix subs)
    for tier in tiers:
        prefix = str(tier)
        head = digits[: len(prefix)]
        rest = digits[len(prefix):]
        if len(head) < len(prefix) or not rest:
            continue
        subs = sum(a != b for a, b in zip(head, prefix, strict=True))
        if subs <= 1:
            solutions.append((tier, int(rest), subs))
    exact = [s for s in solutions if s[2] == 0]
    pool = exact or solutions
    if len(pool) != 1:
        return False
    tier, yield_value, _subs = pool[0]
    conf = 0.9 if exact else 0.82
    bbox = row.quality.bbox
    row.quality = Field(tier, row.quality.raw, conf, FieldStatus.SNAPPED,
                        "segmentation", bbox)
    row.yield_cscu = Field(yield_value, str(yield_value), conf,
                           FieldStatus.REPAIRED, "segmentation", bbox)
    row.todo_cscu = Field(0, "0", conf, FieldStatus.OK, "derived", None)
    row.done_cscu = Field(yield_value, str(yield_value), conf,
                          FieldStatus.REPAIRED, "derived", bbox)
    return True


def check_row_arithmetic(row: MaterialRow) -> MaterialRow:
    y, t, d = row.yield_cscu.value, row.todo_cscu.value, row.done_cscu.value
    if y is None or t is None or d is None:
        return row
    if arithmetic_holds(t, d, y):  # the screen rounds the pair up
        for f in (row.yield_cscu, row.todo_cscu, row.done_cscu):
            f.conf = max(f.conf, 0.95)
            if f.status is FieldStatus.LOW_CONF:
                f.status = FieldStatus.OK
        return row
    # try repairing ONLY the lowest-confidence of the three
    fields = sorted(
        (row.yield_cscu, row.todo_cscu, row.done_cscu), key=lambda f: f.conf
    )
    suspect = fields[0]
    others = fields[1:]
    if all(o.value is not None for o in others):
        fixed: int | None = None
        if suspect is row.yield_cscu:
            fixed = (row.todo_cscu.value or 0) + (row.done_cscu.value or 0)
        elif suspect is row.todo_cscu:
            fixed = (row.yield_cscu.value or 0) - (row.done_cscu.value or 0)
        else:
            fixed = (row.yield_cscu.value or 0) - (row.todo_cscu.value or 0)
        if fixed is not None and fixed >= 0:
            suspect.value = fixed
            suspect.status = FieldStatus.REPAIRED
            suspect.conf = 0.8
            return row
    for f in (row.yield_cscu, row.todo_cscu, row.done_cscu):
        f.status = FieldStatus.LOW_CONF
        f.conf = min(f.conf, 0.6)
    return row


def _name_coverage(raw_tokens: list[str], name: str) -> float:
    """Fraction of the station name (by characters) whose tokens appear —
    fuzzily — somewhere in the raw line."""
    parts = name.split()
    total = sum(len(p) for p in parts)
    covered = sum(
        len(p) for p in parts
        if any(fuzz.ratio(p, rt) >= 75 for rt in raw_tokens)
    )
    return covered / total if total else 0.0


def match_station(field: Field[str], vocab: Vocab) -> Field[str]:
    if not field.raw.strip():
        field.status = FieldStatus.MISSING
        return field
    raw_upper = field.raw.strip().upper()
    # token_set: the station line often carries joined banner junk
    # ("… REFINEMENTCENTER MIGHTYOWL4") — subset matching sees through it
    hit = process.extractOne(
        raw_upper, list(vocab.stations.keys()),
        scorer=fuzz.token_set_ratio,
    )
    # token_set scores ANY subset 100 — a stray "STATION" header token
    # would snap to whichever station the extractor lists first. Demand
    # the raw actually carry most of the winning name's tokens.
    if hit and hit[1] >= 85 and _name_coverage(raw_upper.split(), hit[0]) >= 0.7:
        field.value = vocab.stations[hit[0]]
        field.status = FieldStatus.OK if hit[1] >= 95 else FieldStatus.SNAPPED
        field.conf = max(field.conf, hit[1] / 100)
        return field
    # second chance: the letter-spaced title sometimes arrives with NO
    # spaces ("MIC-L5MODERNICARUSSTATION"), which shares zero tokens with
    # any name. Compare despaced — but only against names the raw mostly
    # covers, so a stray "STATION" fragment can't ride partial_ratio in.
    compact = re.sub(r"\s+", "", field.raw.strip().upper())
    best_name, best_score = None, 0.0
    for name in vocab.stations:
        despaced = name.replace(" ", "")
        if len(compact) < 0.8 * len(despaced):
            continue
        score = fuzz.partial_ratio(compact, despaced)
        if score > best_score:
            best_name, best_score = name, score
    if best_name is not None and best_score >= 90:
        field.value = vocab.stations[best_name]
        field.status = FieldStatus.SNAPPED
        field.conf = max(field.conf, best_score / 100)
    else:
        field.value = None
        field.status = FieldStatus.UNMATCHED
        field.conf = 0.0
    return field


# panel furniture that masquerades as material rows when the footer
# anchor misreads and the table body runs long ("// RESULTS 02" came
# through as row "ESULTS / 2" at MIC-L5)
_SECTION_LEAKS = (
    "RESULTS", "DETAILS", "PROCESSING", "MATERIALS", "YIELDED",
    "YIELD", "SELECTED", "COMPLETE",
)


def _is_section_leak(raw: str) -> bool:
    t = re.sub(r"[^A-Za-z]", "", raw).upper()
    return bool(t) and any(fuzz.ratio(t, s) >= 80 for s in _SECTION_LEAKS)


def validate_screen(screen: RefineryScreen, vocab: Vocab) -> RefineryScreen:
    match_station(screen.station, vocab)
    for panel in screen.panels:
        _validate_panel(panel, vocab)
        # footer/banner text sometimes leaks in as rows. The leak check
        # vetoes UNCONDITIONALLY: a broad vocabulary happily fuzzes
        # "ESULTS" onto some commodity (seen live: a spacesuit), so a
        # low-confidence match must not launder panel furniture.
        panel.rows = [
            r
            for r in panel.rows
            if not _is_section_leak(r.material.raw)
            and (r.material.value is not None or r.yield_cscu.value is not None)
        ]
    return screen


def _validate_panel(panel: WorkOrderPanel, vocab: Vocab) -> None:
    for row in panel.rows:
        quality_hint = row.quality.value if row.quality.value is not None else parse_int(
            row.quality.raw
        )
        match_material(row.material, vocab, quality_hint)
        tiers = vocab.tiers.get(row.material.value or "", ())
        merged_shape = (
            row.yield_cscu.value is None
            and row.todo_cscu.value is None
            and row.done_cscu.value is None
            and len(re.sub(r"\D", "", row.quality.raw)) >= 6
        )
        if merged_shape:
            if panel.completed and segment_merged_pair(row, tiers):
                continue
            if segment_merged_digits(row, tiers):
                continue
        snap_quality(row.quality, tiers)
        for f in (row.yield_cscu, row.todo_cscu, row.done_cscu):
            if f.value is None:
                f.value = parse_int(f.raw)
                if f.value is None and f.status is not FieldStatus.MISSING:
                    f.status = FieldStatus.UNMATCHED
                    f.conf = 0.0
        check_row_arithmetic(row)
    if panel.total_yield_cscu.value is None:
        panel.total_yield_cscu.value = parse_float(panel.total_yield_cscu.raw)
    if panel.time_remaining_s.value is None:
        parsed = parse_time_s(panel.time_remaining_s.raw)
        panel.time_remaining_s.value = parsed
        if parsed is not None and panel.time_remaining_s.conf < 0.8:
            panel.time_remaining_s.conf = 0.8
            panel.time_remaining_s.status = FieldStatus.OK
    # panel-level cross-check: completed sum ≈ footer total
    done_sum = sum(r.done_cscu.value or 0 for r in panel.rows)
    total = panel.total_yield_cscu.value
    if total is not None and not panel.rows_truncated and abs(done_sum - total) <= 1.0:
        panel.total_yield_cscu.conf = max(panel.total_yield_cscu.conf, 0.95)
