"""Box sweep contract dataclasses (042). Coordinates are frame pixels
of the sweep's frames (all frames share one geometry: the primary
monitor), so the confirm dialog can show where each tooltip was.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from bosun.extract.models import Field, FieldStatus, Quad

MISSING = "missing"


def missing_field(source: str = "") -> Field:
    return Field(None, "", 0.0, FieldStatus.MISSING, source)


@dataclass
class BoxRead:
    """One hovered box as a reader saw it: the tooltip's material,
    quality, capacity and fill, plus the tile's stack count. `empty`
    is a container with nothing in it (a tooltip of title + capacity
    only — the refinery bug): the sweep drops it and says so."""

    material: Field[str]  # value = material uuid; raw = tooltip text
    quality: Field[int]
    capacity: Field[int]  # SCU, from the closed vocabulary
    fill: Field[float]  # SCU in the box, ≤ capacity
    count: Field[int]  # identical boxes on the tile (the tile label), 1 when unread
    empty: bool = False
    #: where the cursor sat when this tooltip was read (frame px)
    tile_xy: tuple[int, int] | None = None
    #: the tooltip's bounds in the frame
    tooltip: Quad | None = None
    frame_index: int = -1
    #: the warehouse page the frame was shot on (042 T15)
    page: int = 1
    #: the tooltip's OCR lines as read ("Iron | Capacity: 1.00SCU | Iron 874
    #: 0.336 SCU"): the evidence when a field comes back wrong
    text: str = ""

    @property
    def key(self) -> tuple[str | None, int | None]:
        return (self.material.value, self.quality.value)

    @property
    def pieces(self) -> bool:
        """Counted in pieces, not SCU: the kiosk shows a gem as a container
        of 1 mSCU holding 0.001 SCU, stacked `X13`; the ledger holds 13
        (quantity means pieces for gems — the web's precedent). The
        1 mSCU capacity is the tell — the eighth-SCU box (125 mSCU) is a
        box, holding SCU."""
        return self.capacity.value is not None and 0 < float(self.capacity.value) < 0.01

    def whole(self) -> bool:
        """A read with everything a box needs: material, quality and
        fill (an empty box needs none). A torn read — a panel cut at
        an edge, text lost under an icon — is retried in the session,
        never outvotes a whole one, and never stands in for a tooltip
        the finder did not see."""
        return self.empty or (self.material.value is not None
                              and self.quality.value is not None
                              and self.fill.value is not None)

    def fields(self) -> list[tuple[str, Field]]:
        return [
            ("material", self.material),
            ("quality", self.quality),
            ("capacity", self.capacity),
            ("fill", self.fill),
            ("count", self.count),
        ]

    def to_dict(self) -> dict[str, Any]:
        return {
            **{name: f.to_dict() for name, f in self.fields()},
            "empty": self.empty,
            "tile_xy": list(self.tile_xy) if self.tile_xy else None,
            "tooltip": [list(p) for p in self.tooltip] if self.tooltip else None,
            "frame_index": self.frame_index,
            "page": self.page,
            "text": self.text,
        }


@dataclass
class BoxScreen:
    """A sweep's reading. The kiosk does not name its location: the
    `location` field is the header strip when it resolved (`header`),
    the remembered last pick (`remembered`), or None (`none`)."""

    location: Field[str] | None
    location_source: str
    boxes: list[BoxRead]
    #: tiles per quality label seen in the grid (`874Q` → 874: 3)
    tiles_per_quality: dict[int, int] = field(default_factory=dict)
    #: empty containers hovered and dropped
    empties_skipped: int = 0
    #: other items hovered (no SCU capacity, no known material) and dropped
    others_skipped: int = 0
    extractor: str = ""
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "boxes",
            "location": self.location.to_dict() if self.location else None,
            "location_source": self.location_source,
            "boxes": [b.to_dict() for b in self.boxes],
            "tiles_per_quality": {str(k): v for k, v in self.tiles_per_quality.items()},
            "empties_skipped": self.empties_skipped,
            "others_skipped": self.others_skipped,
            "extractor": self.extractor,
            "warnings": list(self.warnings),
        }
