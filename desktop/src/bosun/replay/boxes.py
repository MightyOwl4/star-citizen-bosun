"""Replay scoring for box sweeps (042): the tooltip readers graded per
field (material, quality, capacity, fill, empty) over retained
tooltip crops with a confirmed sidecar and over kiosk fixtures with a
hand-made `*.boxes.truth.json`, plus the finder's detection rate over
the frames that carry a cursor (the retained sharpest frame of a
sweep, the fixtures). The count is the grid's, not the tooltip's, so
it is not a reader metric here.

Same safety number as the refinery replay: CONFIDENT-WRONG cells,
wrong and not highlighted, are the ones that matter.
"""

from __future__ import annotations

import json
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2

from bosun.extract.boxes.models import BoxRead
from bosun.extract.boxes.tooltip import crop_tooltip, find_tooltip, read_tooltip
from bosun.ledger.captures import crop_path, list_captures
from bosun.replay import OK_STATES, UNCERTAIN, markdown_table
from bosun.vocab import Vocab

FIELDS = ("material", "quality", "capacity", "fill")
FILL_TOL = 0.0005
TRUTH_SUFFIX = ".boxes.truth.json"


# ---- truth ------------------------------------------------------------------


@dataclass(frozen=True)
class BoxTruth:
    material: str | None  # uuid
    quality: int | None
    capacity: int | None
    fill: float | None
    empty: bool

    @classmethod
    def from_truth_json(cls, data: dict, vocab: Vocab) -> BoxTruth:
        """Hand-written shape: UPPER name, plain values, `_scu` suffixes."""
        name = (data.get("material") or "").upper()
        return cls(vocab.materials.get(name), data.get("quality"), data.get("capacity_scu"),
                   data.get("fill_scu"), bool(data.get("empty", False)))

    @classmethod
    def from_confirmed(cls, box: dict) -> BoxTruth:
        """One box of a `BoxScreen.to_dict()` sidecar after the user confirmed."""
        def v(name: str):
            f = box.get(name)
            return None if not f else f.get("value")

        return cls(v("material"), v("quality"), v("capacity"), v("fill"), bool(box.get("empty")))

    def get(self, name: str):
        return getattr(self, name)


@dataclass(frozen=True)
class BoxSample:
    name: str
    image: Path
    is_crop: bool  # a tooltip crop (read only) or a frame (find, then read)
    cursor: tuple[int, int] | None
    scale: float | None
    truth: BoxTruth | None  # None: a detection-only sample
    tooltip_expected: bool | None = None


def load_box_corpus(captures: Path | None, fixtures: Path | None,
                    vocab: Vocab) -> list[BoxSample]:
    samples: list[BoxSample] = []
    if captures and captures.exists():
        for stem, files in list_captures(captures):
            side = files.get("confirmed")
            if side is None:
                continue
            data = json.loads(side.read_text(encoding="utf-8"))
            if data.get("kind") != "boxes":
                continue
            for box in data.get("boxes", []):
                index = box.get("frame_index", -1)
                crop = crop_path(files, index)
                if crop is not None:
                    samples.append(BoxSample(f"{stem}/tip{index}", crop, True, None, None,
                                             BoxTruth.from_confirmed(box)))
            ocr_side = files.get("ocr")
            png = files.get("png")
            if ocr_side is not None and png is not None:
                ocr = json.loads(ocr_side.read_text(encoding="utf-8"))
                cursor = ocr.get("sharpest_cursor")
                if cursor and "sharpest_had_tooltip" in ocr:
                    samples.append(BoxSample(f"{stem}/frame", png, False,
                                             (int(cursor[0]), int(cursor[1])), None, None,
                                             bool(ocr["sharpest_had_tooltip"])))
    if fixtures and fixtures.exists():
        for side in sorted(fixtures.rglob(f"*{TRUTH_SUFFIX}")):
            stem = side.name[: -len(TRUTH_SUFFIX)]
            img = side.with_name(f"{stem}.png")
            if not img.exists():
                continue
            data = json.loads(side.read_text(encoding="utf-8"))
            cursor = data.get("cursor")
            expected = bool(data.get("tooltip", True))
            truth = BoxTruth.from_truth_json(data, vocab) if expected else None
            samples.append(BoxSample(
                f"fixture:{side.parent.parent.name}/{stem}", img, False,
                (int(cursor[0]), int(cursor[1])) if cursor else None, data.get("scale"),
                truth, expected,
            ))
    return samples


# ---- scoring ----------------------------------------------------------------


@dataclass
class BoxScore:
    samples: int = 0
    seconds: float = 0.0
    detect_total: int = 0
    detect_right: int = 0  # found == expected
    truth_boxes: int = 0
    missed: int = 0  # a truth box the finder lost (no crop to read)
    boxes_exact: int = 0
    field_total: dict[str, int] = field(default_factory=lambda: dict.fromkeys(FIELDS, 0))
    field_right: dict[str, int] = field(default_factory=lambda: dict.fromkeys(FIELDS, 0))
    empty_total: int = 0
    empty_right: int = 0
    confident_wrong: int = 0
    flagged_right: int = 0
    errors: list[str] = field(default_factory=list)

    def add(self, other: BoxScore) -> None:
        for k in ("samples", "seconds", "detect_total", "detect_right", "truth_boxes", "missed",
                  "boxes_exact", "empty_total", "empty_right", "confident_wrong",
                  "flagged_right"):
            setattr(self, k, getattr(self, k) + getattr(other, k))
        for k in FIELDS:
            self.field_total[k] += other.field_total[k]
            self.field_right[k] += other.field_right[k]
        self.errors.extend(other.errors)

    def metrics(self) -> dict[str, float | int | None]:
        def rate(a, b):
            return None if not b else round(a / b, 3)

        return {
            "samples": self.samples,
            "s_per_sample": rate(self.seconds, self.samples),
            "detection": rate(self.detect_right, self.detect_total),
            "boxes_truth": self.truth_boxes,
            "missed_boxes": self.missed,
            "boxes_exact": rate(self.boxes_exact, self.truth_boxes),
            **{f"{k}_exact": rate(self.field_right[k], self.field_total[k]) for k in FIELDS},
            "empty_exact": rate(self.empty_right, self.empty_total),
            "confident_wrong_cells": self.confident_wrong,
            "flagged_right_cells": self.flagged_right,
            "errors": len(self.errors),
        }


def _highlighted(f) -> bool:
    return f.conf < UNCERTAIN or f.status not in OK_STATES


def _same(name: str, got, want) -> bool:
    if name == "fill" and got is not None and want is not None:
        return abs(float(got) - float(want)) <= FILL_TOL
    return got == want


def score_box(read: BoxRead | None, truth: BoxTruth | None, seconds: float,
              found: bool | None = None, expected: bool | None = None) -> BoxScore:
    sc = BoxScore(samples=1, seconds=seconds)
    if expected is not None and found is not None:
        sc.detect_total += 1
        if found == expected:
            sc.detect_right += 1
    if truth is None:
        return sc
    sc.truth_boxes += 1
    if read is None:
        sc.missed += 1
        return sc
    all_right = True
    for name in FIELDS:
        want = truth.get(name)
        if want is None:
            continue
        f = getattr(read, name)
        sc.field_total[name] += 1
        if _same(name, f.value, want):
            sc.field_right[name] += 1
            if _highlighted(f):
                sc.flagged_right += 1
        else:
            all_right = False
            if not _highlighted(f):
                sc.confident_wrong += 1
    sc.empty_total += 1
    if read.empty == truth.empty:
        sc.empty_right += 1
    else:
        all_right = False
    if all_right:
        sc.boxes_exact += 1
    return sc


# ---- run --------------------------------------------------------------------


def run_boxes(args, config, vocab: Vocab, captures: Path, git_sha: str) -> int:
    from bosun.extract.boxes.helper import PROMPT_VERSION
    from bosun.extract.boxes.merge import merge_box
    from bosun.extract.boxes.pipeline import BoxHelper, _tiebreaker
    from bosun.extract.helper.merge import MergeReport

    corpus = load_box_corpus(captures, args.fixtures, vocab)
    if args.limit:
        corpus = corpus[: args.limit]
    if not corpus:
        print("empty corpus: no confirmed sweeps and no *.boxes.truth.json fixtures",
              file=sys.stderr)
        return 2

    readers = [r.strip() for r in args.readers.split(",") if r.strip()]
    helper = None
    helper_line = "helper: not requested"
    if any(r in ("helper", "merged") for r in readers):
        from bosun.extract.helper.health import start_helper

        reader, status = start_helper(config, vocab)
        helper_line = status.line()
        if reader is None:
            readers = [r for r in readers if r == "ocr"]
            print(f"{helper_line} — scoring OCR only", file=sys.stderr)
        else:
            helper = BoxHelper(reader.client, vocab)

    def run(reader: str, crop) -> BoxRead:
        if reader == "ocr":
            return read_tooltip(crop, vocab)
        if reader == "helper":
            return helper.read(crop)
        ocr = read_tooltip(crop, vocab)
        return merge_box(ocr, helper.read(crop), MergeReport(),
                         tiebreak=None if args.no_tiebreak else _tiebreaker(crop))

    results: dict[str, BoxScore] = {r: BoxScore() for r in readers}
    per_sample: list[dict] = []
    for sample in corpus:
        img = cv2.imread(str(sample.image))
        if img is None:
            for r in readers:
                results[r].errors.append(f"{sample.name}: unreadable image")
            continue
        found = None
        crop = img if sample.is_crop else None
        if not sample.is_crop and sample.cursor is not None:
            quad = find_tooltip(img, sample.cursor, sample.scale)
            found = quad is not None
            crop = crop_tooltip(img, quad) if quad is not None else None
        row = {"sample": sample.name}
        for r in readers:
            t0 = time.perf_counter()
            try:
                read = run(r, crop) if (crop is not None and sample.truth is not None) else None
            except Exception as e:
                results[r].errors.append(f"{sample.name}: {type(e).__name__}: {str(e)[:120]}")
                row[r] = "error"
                continue
            sc = score_box(read, sample.truth, time.perf_counter() - t0, found,
                           sample.tooltip_expected)
            results[r].add(sc)
            row[r] = sc.metrics()
            print(f"{sample.name:48s} {r:7s} {sc.seconds:5.1f}s exact {sc.boxes_exact}/"
                  f"{sc.truth_boxes} detect {sc.detect_right}/{sc.detect_total} "
                  f"confident-wrong {sc.confident_wrong}", file=sys.stderr)
        per_sample.append(row)

    header = {
        "when": time.strftime("%Y-%m-%d %H:%M"),
        "git": git_sha,
        "kind": "boxes",
        "prompt_version": PROMPT_VERSION,
        "helper": helper_line,
        "model": config.helper.model,
        "endpoint": config.helper.base_url,
        "samples": len(corpus),
    }
    print()
    print(f"replay boxes {header['when']} · git {header['git']} · prompt {PROMPT_VERSION} · "
          f"{header['helper']}")
    print()
    print(markdown_table(results))
    for r, sc in results.items():
        for err in sc.errors[:10]:
            print(f"{r}: {err}", file=sys.stderr)
    if args.json_out:
        args.json_out.write_text(json.dumps({
            "header": header,
            "metrics": {r: sc.metrics() for r, sc in results.items()},
            "errors": {r: sc.errors for r, sc in results.items()},
            "per_sample": per_sample,
        }, indent=1), encoding="utf-8")
    return 0
