"""Extraction contract dataclasses.

All coordinates are ORIGINAL-image pixels (backends map back through
whatever warps they applied) so the confirm dialog can highlight cells
on the untouched screenshot.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

Pt = tuple[float, float]
Quad = tuple[Pt, Pt, Pt, Pt]


@dataclass(frozen=True)
class WordBox:
    text: str
    conf: float
    quad: Quad

    @property
    def cx(self) -> float:
        return sum(p[0] for p in self.quad) / 4

    @property
    def cy(self) -> float:
        return sum(p[1] for p in self.quad) / 4

    @property
    def height(self) -> float:
        ys = [p[1] for p in self.quad]
        return max(ys) - min(ys)

    @property
    def left(self) -> float:
        return min(p[0] for p in self.quad)

    @property
    def right(self) -> float:
        return max(p[0] for p in self.quad)


class FieldStatus(StrEnum):
    OK = "ok"
    SNAPPED = "snapped"  # corrected to a known-valid domain value
    REPAIRED = "repaired"  # fixed via arithmetic / confusion repair
    LOW_CONF = "low_conf"
    UNMATCHED = "unmatched"
    MISSING = "missing"


@dataclass
class Field[T]:
    value: T | None
    raw: str
    conf: float
    status: FieldStatus
    source: str = ""  # provenance: rapidocr | tesseract | helper | agreed | ocr≠helper | user …
    bbox: Quad | None = None
    # the OTHER reader's value when two readers disagreed (feature 041):
    # (value, source) — shown in the confirm dialog, one click to swap
    alt: tuple[Any, str] | None = None

    def to_dict(self) -> dict[str, Any]:
        d = {
            "value": self.value,
            "raw": self.raw,
            "conf": round(self.conf, 3),
            "status": self.status.value,
            "source": self.source,
        }
        if self.alt is not None:
            d["alt"] = {"value": self.alt[0], "source": self.alt[1]}
        return d


def missing_field(source: str = "") -> Field[Any]:
    return Field(value=None, raw="", conf=0.0, status=FieldStatus.MISSING, source=source)


@dataclass
class MaterialRow:
    material: Field[str]  # value = material uuid; raw = screen text
    quality: Field[int]
    yield_cscu: Field[int]
    todo_cscu: Field[int]
    done_cscu: Field[int]

    def to_dict(self) -> dict[str, Any]:
        return {
            "material": self.material.to_dict(),
            "quality": self.quality.to_dict(),
            "yield_cscu": self.yield_cscu.to_dict(),
            "todo_cscu": self.todo_cscu.to_dict(),
            "done_cscu": self.done_cscu.to_dict(),
        }


@dataclass
class WorkOrderPanel:
    order_no: Field[int]
    rows: list[MaterialRow]
    total_yield_cscu: Field[float]
    time_remaining_s: Field[int]
    rows_truncated: bool = False
    # COMPLETED panels drop the TO DO / DONE columns and show the
    # WORK ORDER COMPLETE banner — yields are fully done, ready to collect
    completed: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "order_no": self.order_no.to_dict(),
            "rows": [r.to_dict() for r in self.rows],
            "total_yield_cscu": self.total_yield_cscu.to_dict(),
            "time_remaining_s": self.time_remaining_s.to_dict(),
            "rows_truncated": self.rows_truncated,
            "completed": self.completed,
        }


@dataclass
class RefineryScreen:
    station: Field[str]  # value = location uuid; raw = screen text
    panels: list[WorkOrderPanel]
    panels_truncated: bool = False
    extractor: str = ""
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "station": self.station.to_dict(),
            "panels": [p.to_dict() for p in self.panels],
            "panels_truncated": self.panels_truncated,
            "extractor": self.extractor,
            "warnings": self.warnings,
        }
