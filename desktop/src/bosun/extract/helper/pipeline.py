"""Read one capture with both readers and merge — the headless heart
of handle_capture (feature 041), shared by the GUI, the extract CLI
and the replay harness.

Order of reading: OCR first, then the helper by PANEL CROPS cut from
OCR's geometry (crops.py says why: a whole-screen read of a three-
panel ultrawide dropped rows, crops do not). The helper never sees
OCR's values — only where the panels and the station name sit. With
no OCR panels at all the helper is NOT asked (F-37): a frame in which
OCR finds no refinery panel is not known to be a refinery screen, and
a whole frame — whatever was on the monitor — never leaves for the
helper endpoint. The capture is then read by OCR alone and says so.

Validation runs on EACH reader's screen before the merge and never on
the merged screen: tier snapping and row arithmetic would otherwise
re-bless a disputed cell (a disagreement whose pre-filled value happens
to sit on a tier would go OK/0.97 and lose its highlight — the one
thing the spec forbids)."""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass, field

import numpy as np

from bosun.extract.helper.crops import crop, panel_box, station_box
from bosun.extract.helper.merge import MergeReport, merge
from bosun.extract.models import Field, FieldStatus, RefineryScreen, missing_field
from bosun.extract.validate import validate_screen
from bosun.vocab import Vocab

NO_PANEL = "OCR found no refinery panel"


@dataclass
class ReadOutcome:
    screen: RefineryScreen  # what the confirm dialog shows
    ocr: dict  # OCR screen as read (validated), for the sidecar
    helper: dict | None = None  # helper screen as read (validated), for the sidecar
    report: MergeReport | None = None
    ocr_ms: int = 0
    helper_ms: int = 0
    helper_error: str = ""  # timeout / transport / parse — OCR-only fallback happened
    helper_tag: str = ""  # helper:<model>@<prompt version>
    engaged: bool = False  # a helper was asked at all
    helper_skipped: str = ""  # why a helper that is on was not asked for this frame
    warnings: list[str] = field(default_factory=list)

    def readers_line(self) -> str:
        """One line for the scan log's ``readers`` column."""
        bits = [f"ocr {self.ocr_ms / 1000:.1f}s"]
        if self.helper_skipped:
            bits.append(f"helper not asked: {self.helper_skipped}")
        elif not self.engaged:
            bits.append("helper off")
        elif self.helper_error:
            bits.append(f"{self.helper_tag or 'helper'} FAILED: {self.helper_error}")
        else:
            bits.append(f"{self.helper_tag} {self.helper_ms / 1000:.1f}s")
            if self.report is not None:
                bits.append(self.report.summary())
        return " · ".join(bits)

    def header_line(self) -> str:
        """The confirm dialog's provenance header."""
        if self.helper_skipped:
            return f"read by OCR only — vision helper not asked: {self.helper_skipped}"
        if not self.engaged:
            return "read by OCR only (vision helper off)"
        if self.helper_error:
            return f"read by OCR only — helper failed: {self.helper_error}"
        model = self.helper_tag.split(":", 1)[1].split("@")[0] if ":" in self.helper_tag else ""
        parts = [f"read by OCR + {model}".rstrip(" +")]
        if self.report is not None:
            r = self.report
            parts.append(f"{r.disagreed} disagreement{'s' if r.disagreed != 1 else ''}")
            if r.vetoed:
                parts.append(f"{len(r.vetoed)} row{'s' if len(r.vetoed) != 1 else ''} vetoed")
            if r.helper_only_rows:
                parts.append(f"{r.helper_only_rows} row{'s' if r.helper_only_rows != 1 else ''}"
                             " only the helper saw")
            if r.merged_splits:
                parts.append(f"{r.merged_splits} merged cell{'s' if r.merged_splits != 1 else ''}"
                             " split")
        return " · ".join(parts)


def read_capture(
    img_bgr: np.ndarray,
    extractor,
    vocab: Vocab,
    helper=None,
    *,
    helper_timeout_s: float = 30.0,
    tiebreak: bool = True,
) -> ReadOutcome:
    """OCR and helper in parallel; helper failure is a warning, never an
    error. ``extractor`` is any RefineryExtractor; ``helper`` a
    HelperReader or None."""
    if helper is None:
        t0 = time.perf_counter()
        screen = extractor.extract(img_bgr)
        validate_screen(screen, vocab)
        return ReadOutcome(screen=screen, ocr=screen.to_dict(),
                           ocr_ms=int((time.perf_counter() - t0) * 1000), warnings=[])

    t0 = time.perf_counter()
    ocr_screen = extractor.extract(img_bgr)
    ocr_ms = int((time.perf_counter() - t0) * 1000)
    validate_screen(ocr_screen, vocab)
    if not ocr_screen.panels:
        # nothing to crop: the frame stays on this machine (see the module's top)
        ocr_screen.warnings.append(f"vision helper not asked: {NO_PANEL}")
        return ReadOutcome(screen=ocr_screen, ocr=ocr_screen.to_dict(), ocr_ms=ocr_ms,
                           helper_tag=getattr(helper, "tag", "helper"),
                           helper_skipped=NO_PANEL, warnings=list(ocr_screen.warnings))
    outcome = ReadOutcome(screen=ocr_screen, ocr=ocr_screen.to_dict(), ocr_ms=ocr_ms,
                          engaged=True, helper_tag=getattr(helper, "tag", "helper"))
    t1 = time.perf_counter()
    # one worker so a hung endpoint cannot hold the capture: the timeout
    # returns OCR-only and the thread is left to finish on its own
    pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bosun-helper")
    helper_future = pool.submit(read_helper, img_bgr, ocr_screen, helper)
    pool.shutdown(wait=False)
    try:
        helper_screen = helper_future.result(timeout=helper_timeout_s)
    except FutureTimeout:
        outcome.helper_error = f"timed out after {helper_timeout_s:.0f} s"
        helper_future.cancel()
    except Exception as e:  # transport, HTTP, JSON — all non-fatal
        outcome.helper_error = f"{type(e).__name__}: {str(e)[:100]}"
    if outcome.helper_error:
        outcome.screen.warnings.append(f"helper {outcome.helper_error} — OCR only")
        outcome.warnings = list(outcome.screen.warnings)
        return outcome

    outcome.helper_ms = int((time.perf_counter() - t1) * 1000)
    validate_screen(helper_screen, vocab)
    outcome.helper = helper_screen.to_dict()

    def _tiebreak(bbox):
        try:
            return helper.reread_cell(img_bgr, bbox)
        except Exception:
            return None

    def _split_fused(bbox):
        try:
            return helper.reread_numbers(img_bgr, bbox)
        except Exception:
            return None

    merged, report = merge(ocr_screen, helper_screen,
                           tiebreak=_tiebreak if tiebreak else None,
                           split_fused=_split_fused if tiebreak else None)
    outcome.screen = merged
    outcome.report = report
    outcome.warnings = list(merged.warnings)
    return outcome



def read_helper(img_bgr: np.ndarray, ocr_screen: RefineryScreen, helper) -> RefineryScreen:
    """The helper's reading of a capture: one request per OCR panel crop
    (plus a banner crop for the station), assembled into one screen
    for the merge. Values stay blind: the order number is a fresh
    digit read of the box OCR placed, never OCR's number. Crops only:
    with no OCR panel nothing is sent and the screen comes back empty."""
    tag = getattr(helper, "tag", "helper")
    if not ocr_screen.panels:
        return RefineryScreen(station=missing_field("helper"), panels=[], extractor="helper",
                              warnings=[tag, f"helper not asked: {NO_PANEL}"])
    panels = []
    for op in ocr_screen.panels:
        box = panel_box(op, img_bgr.shape)
        if box is None:
            continue
        sub = helper.read(crop(img_bgr, box))
        if not sub.panels:
            continue
        hp = max(sub.panels, key=lambda p: len(p.rows))  # the crop holds one panel
        hp.order_no = _order_from_reread(helper, img_bgr, op.order_no.bbox)
        panels.append(hp)
    station = missing_field("helper")
    sbox = station_box(ocr_screen.station, img_bgr.shape)
    if sbox is not None:
        station = helper.read(crop(img_bgr, sbox)).station
    n = len(panels)
    return RefineryScreen(
        station=station, panels=panels, extractor="helper",
        warnings=[tag, f"helper read {n} panel crop{'s' if n != 1 else ''}"],
    )


def _order_from_reread(helper, img_bgr: np.ndarray, bbox) -> Field[int]:
    if bbox is None:
        return missing_field("helper")
    try:
        digits = helper.reread_cell(img_bgr, bbox)
    except Exception:
        digits = None
    if not digits or not digits.isdigit():
        return missing_field("helper")
    return Field(int(digits), digits, 0.9, FieldStatus.LOW_CONF, "helper")
