"""Where to point the helper: panel crops from OCR geometry.

The helper stays blind to OCR's VALUES; it borrows OCR's layout only —
where each work-order panel sits, where the station name sits. First
pilot capture (2026-11-10, 5120 px ultrawide, three panels): a
whole-screen read dropped a repeated-material row from the third
panel on every attempt, and neither a forced row count nor a name
list in the schema fixed it (the row surfaced in the wrong panel
instead). The same panel cropped out read 4/4 at native resolution in
1.6 s. One table per request leaves nothing to confuse, and the crop
reaches the model at full size instead of the 3840 px downscale.
"""

from __future__ import annotations

import numpy as np

from bosun.extract.models import Field, WorkOrderPanel

Box = tuple[int, int, int, int]  # x0, x1, y0, y1 in full-resolution pixels


def pad_for(width: int) -> int:
    """80 px on a 5120 px screen, 60 on 4K, never under 40: room for
    the panel title above the boxes and the YIELD line below."""
    return max(40, width // 64)


def _box_around(fields: list[Field], shape, pad_x: int, pad_y: int) -> Box | None:
    xs: list[float] = []
    ys: list[float] = []
    for f in fields:
        if f.bbox:
            xs += [p[0] for p in f.bbox]
            ys += [p[1] for p in f.bbox]
    if not xs:
        return None
    h, w = shape[0], shape[1]
    x0, x1 = max(0, int(min(xs)) - pad_x), min(w, int(max(xs)) + pad_x)
    y0, y1 = max(0, int(min(ys)) - pad_y), min(h, int(max(ys)) + pad_y)
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None
    return x0, x1, y0, y1


def panel_box(panel: WorkOrderPanel, shape, pad: int | None = None) -> Box | None:
    """The panel's extent from every box OCR placed in it, padded."""
    pad = pad_for(shape[1]) if pad is None else pad
    fields = [panel.order_no, panel.total_yield_cscu, panel.time_remaining_s]
    for r in panel.rows:
        fields += [r.material, r.quality, r.yield_cscu, r.todo_cscu, r.done_cscu]
    return _box_around(fields, shape, pad, pad)


def station_box(station: Field, shape, pad: int | None = None) -> Box | None:
    """The banner strip around the station name, wide to the right so a
    name OCR cut short still fits whole."""
    pad = pad_for(shape[1]) if pad is None else pad
    box = _box_around([station], shape, pad * 2, pad)
    if box is None:
        return None
    x0, x1, y0, y1 = box
    return x0, min(shape[1], x1 + pad * 4), y0, y1


def crop(img: np.ndarray, box: Box) -> np.ndarray:
    x0, x1, y0, y1 = box
    return img[y0:y1, x0:x1]
