"""Replay scoring (feature 041): run any reader over the labeled corpus
(retained captures with a confirmed sidecar, fixtures with a hand-made
truth file) and report per-class accuracy against the truth.

The classes follow the user's ranked failure modes: rows (parasites,
misses), merged cells left unsplit, quality exact match, yield/todo/
done exact match, order number correct + false-flag rate, station —
plus the safety number that matters most for a reader of digits:
CONFIDENT-WRONG cells (wrong and not highlighted). A reader that is
wrong loudly is tolerable; a reader that is wrong quietly is not.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from bosun.extract.models import FieldStatus, RefineryScreen
from bosun.vocab import Vocab

UNCERTAIN = 0.9
OK_STATES = (FieldStatus.OK, FieldStatus.SNAPPED, FieldStatus.REPAIRED)
NUMERIC = ("quality", "yield_cscu", "todo_cscu", "done_cscu")


# ---- truth ------------------------------------------------------------------


@dataclass(frozen=True)
class TruthRow:
    material: str | None  # uuid
    quality: int | None
    yield_cscu: int | None
    todo_cscu: int | None
    done_cscu: int | None

    def get(self, name: str):
        return getattr(self, name)


@dataclass(frozen=True)
class TruthPanel:
    order_no: int | None
    completed: bool
    total: float | None
    rows: tuple[TruthRow, ...]


@dataclass(frozen=True)
class Truth:
    station: str | None  # uuid
    panels: tuple[TruthPanel, ...]
    panels_truncated: bool = False

    @classmethod
    def from_truth_json(cls, data: dict, vocab: Vocab) -> Truth:
        """Hand-written shape: UPPER names, plain values."""
        station = vocab.stations.get((data.get("station") or "").upper())
        panels = []
        for p in data.get("panels", []):
            rows = tuple(
                TruthRow(
                    material=vocab.materials.get((r.get("material") or "").upper()),
                    quality=r.get("quality"),
                    yield_cscu=r.get("yield_cscu"),
                    todo_cscu=r.get("todo_cscu"),
                    done_cscu=r.get("done_cscu"),
                )
                for r in p.get("rows", [])
            )
            panels.append(TruthPanel(p.get("order_no"), bool(p.get("completed", False)),
                                     p.get("total_yield_cscu"), rows))
        return cls(station, tuple(panels), bool(data.get("panels_truncated", False)))

    @classmethod
    def from_confirmed(cls, data: dict) -> Truth:
        """A ``screen.to_dict()`` sidecar after the user confirmed."""
        def v(f: dict | None):
            return None if not f else f.get("value")

        panels = []
        for p in data.get("panels", []):
            rows = tuple(
                TruthRow(v(r.get("material")), v(r.get("quality")), v(r.get("yield_cscu")),
                         v(r.get("todo_cscu")), v(r.get("done_cscu")))
                for r in p.get("rows", [])
            )
            panels.append(TruthPanel(v(p.get("order_no")), bool(p.get("completed", False)),
                                     v(p.get("total_yield_cscu")), rows))
        return cls(v(data.get("station")), tuple(panels), bool(data.get("panels_truncated")))


# ---- corpus -----------------------------------------------------------------


@dataclass(frozen=True)
class Sample:
    name: str
    image: Path
    truth: Truth


def load_corpus(captures: Path | None, fixtures: Path | None, vocab: Vocab) -> list[Sample]:
    samples: list[Sample] = []
    if captures and captures.exists():
        for side in sorted(captures.glob("*.confirmed.json")):
            stem = side.name[: -len(".confirmed.json")]
            img = captures / f"{stem}.png"
            if img.exists():
                data = json.loads(side.read_text(encoding="utf-8"))
                samples.append(Sample(stem, img, Truth.from_confirmed(data)))
    if fixtures and fixtures.exists():
        for side in sorted(fixtures.rglob("*.truth.json")):
            stem = side.name[: -len(".truth.json")]
            img = side.with_name(f"{stem}.png")
            if img.exists():
                data = json.loads(side.read_text(encoding="utf-8"))
                samples.append(Sample(f"fixture:{side.parent.parent.name}/{stem}", img,
                                      Truth.from_truth_json(data, vocab)))
    return samples


# ---- scoring ----------------------------------------------------------------


@dataclass
class Score:
    captures: int = 0
    seconds: float = 0.0
    truth_rows: int = 0
    emitted_rows: int = 0
    rows_exact: int = 0  # paired rows with every field right
    parasites: int = 0  # emitted rows that pair with no truth row
    missed: int = 0  # truth rows no emitted row pairs with
    fused_unsplit: int = 0  # emitted rows still carrying a fused digit run
    field_total: dict[str, int] = field(default_factory=lambda: dict.fromkeys(NUMERIC, 0))
    field_right: dict[str, int] = field(default_factory=lambda: dict.fromkeys(NUMERIC, 0))
    confident_wrong: int = 0  # wrong AND not highlighted — the dangerous class
    flagged_right: int = 0  # right AND highlighted — the busywork class
    panels: int = 0
    order_right: int = 0
    order_right_flagged: int = 0
    station_right: int = 0
    errors: list[str] = field(default_factory=list)

    def add(self, other: Score) -> None:
        for k in ("captures", "seconds", "truth_rows", "emitted_rows", "rows_exact", "parasites",
                  "missed", "fused_unsplit", "confident_wrong", "flagged_right", "panels",
                  "order_right", "order_right_flagged", "station_right"):
            setattr(self, k, getattr(self, k) + getattr(other, k))
        for k in NUMERIC:
            self.field_total[k] += other.field_total[k]
            self.field_right[k] += other.field_right[k]
        self.errors.extend(other.errors)

    def metrics(self) -> dict[str, float | int | None]:
        def rate(a, b):
            return None if not b else round(a / b, 3)

        return {
            "captures": self.captures,
            "s_per_capture": rate(self.seconds, self.captures),
            "station_match": rate(self.station_right, self.captures),
            "rows_truth": self.truth_rows,
            "rows_exact": rate(self.rows_exact, self.truth_rows),
            "parasite_rows": self.parasites,
            "missed_rows": self.missed,
            "fused_unsplit": self.fused_unsplit,
            "quality_exact": rate(self.field_right["quality"], self.field_total["quality"]),
            "yield_exact": rate(self.field_right["yield_cscu"], self.field_total["yield_cscu"]),
            "todo_exact": rate(self.field_right["todo_cscu"], self.field_total["todo_cscu"]),
            "done_exact": rate(self.field_right["done_cscu"], self.field_total["done_cscu"]),
            "confident_wrong_cells": self.confident_wrong,
            "flagged_right_cells": self.flagged_right,
            "order_correct": rate(self.order_right, self.panels),
            "order_false_flag": rate(self.order_right_flagged, self.order_right),
            "errors": len(self.errors),
        }


def _highlighted(f) -> bool:
    return f.conf < UNCERTAIN or f.status not in OK_STATES


def _pair(truth_items, emitted_items, key_fns):
    """Greedy pairing by successive keys, then by position; returns
    [(truth_idx | None, emitted_idx | None)]."""
    free_e = list(range(len(emitted_items)))
    match: dict[int, int] = {}
    for key in key_fns:
        for i, t in enumerate(truth_items):
            if i in match:
                continue
            kt = key(t)
            if kt is None:
                continue
            j = next((j for j in free_e if key(emitted_items[j]) == kt), None)
            if j is not None:
                match[i] = j
                free_e.remove(j)
    for i in range(len(truth_items)):
        if i not in match and i in free_e:
            match[i] = i
            free_e.remove(i)
    pairs = [(i, match.get(i)) for i in range(len(truth_items))]
    pairs += [(None, j) for j in free_e]
    return pairs


def score_screen(screen: RefineryScreen, truth: Truth, seconds: float) -> Score:
    sc = Score(captures=1, seconds=seconds)
    if truth.station is not None and screen.station.value == truth.station:
        sc.station_right += 1

    def p_order(p):
        return getattr(p, "order_no", None) if isinstance(p, TruthPanel) else p.order_no.value

    panel_pairs = _pair(truth.panels, screen.panels, [p_order])
    for ti, ei in panel_pairs:
        if ti is None:
            if not truth.panels_truncated:  # extra panels count as parasites in full views
                sc.emitted_rows += len(screen.panels[ei].rows)
                sc.parasites += len(screen.panels[ei].rows)
            continue
        tp = truth.panels[ti]
        sc.panels += 1
        sc.truth_rows += len(tp.rows)
        if ei is None:
            sc.missed += len(tp.rows)
            continue
        ep = screen.panels[ei]
        if tp.order_no is not None and ep.order_no.value == tp.order_no:
            sc.order_right += 1
            if _highlighted(ep.order_no):
                sc.order_right_flagged += 1
        sc.emitted_rows += len(ep.rows)

        def r_mq(r):
            m = r.material if isinstance(r, TruthRow) else r.material.value
            q = r.quality if isinstance(r, TruthRow) else r.quality.value
            return None if m is None or q is None else (m, q)

        def r_m(r):
            m = r.material if isinstance(r, TruthRow) else r.material.value
            return m

        for rti, rei in _pair(tp.rows, ep.rows, [r_mq, r_m]):
            if rti is None:
                sc.parasites += 1
                continue
            if rei is None:
                sc.missed += 1
                continue
            tr, er = tp.rows[rti], ep.rows[rei]
            # a quality is never more than 4 digits: 5+ in the cell means
            # the row's numbers fused (793 54 -> "79354" on completed rows)
            fused = (er.quality.value is None and len(re.sub(r"\D", "", er.quality.raw)) >= 5)
            if fused:
                sc.fused_unsplit += 1
            all_right = er.material.value == tr.material
            for name in NUMERIC:
                tv = tr.get(name)
                if tv is None:
                    continue
                ef = getattr(er, name)
                sc.field_total[name] += 1
                right = ef.value == tv
                if right:
                    sc.field_right[name] += 1
                    if _highlighted(ef):
                        sc.flagged_right += 1
                else:
                    all_right = False
                    if not _highlighted(ef):
                        sc.confident_wrong += 1
            if all_right:
                sc.rows_exact += 1
    return sc


# ---- report -----------------------------------------------------------------


def markdown_table(results: dict[str, Score]) -> str:
    readers = list(results)
    metrics = [r.metrics() for r in results.values()]
    keys = list(metrics[0]) if metrics else []
    lines = ["| metric | " + " | ".join(readers) + " |",
             "|---|" + "---|" * len(readers)]
    for k in keys:
        cells = []
        for m in metrics:
            v = m[k]
            cells.append("—" if v is None else (f"{v:.3f}" if isinstance(v, float) else str(v)))
        lines.append(f"| {k} | " + " | ".join(cells) + " |")
    return "\n".join(lines)
