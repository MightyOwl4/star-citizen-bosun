"""The vision helper over a tooltip crop (042): the second reader beside
OCR, blind to it, in the 041 conventions — deterministic request,
schema-constrained decoding with the material as an enum of the
vocabulary plus UNKNOWN, a versioned prompt recorded with every read.
"""

from __future__ import annotations

import numpy as np

from bosun.extract.boxes.models import BoxRead, missing_field
from bosun.extract.boxes.vocab import CAPACITIES_SCU, snap_capacity
from bosun.extract.helper.client import HelperClient
from bosun.extract.helper.schema import UNKNOWN, response_format
from bosun.extract.models import Field, FieldStatus
from bosun.extract.validate import match_material, snap_quality
from bosun.extract.vision_api import _extract_json
from bosun.vocab import Vocab

SOURCE = "helper"
PROMPT_VERSION = "042.1"
HELPER_CONF = 0.8

BOX_PROMPT = """This crop shows ONE item tooltip from a Star Citizen freight
kiosk: a dark panel with a title line, a line "Capacity: N SCU", and
usually a row of three chips — the material name, a quality number
(0-1000) and the amount in the box as "N SCU". Extract exactly what is
printed into JSON (no prose):
{"material": "<NAME as printed, upper case>", "quality": <int or null>,
 "capacity_scu": <number after Capacity>, "fill_scu": <number before the
 last SCU in the chip row, or null>, "empty": <true if there is NO chip
 row under the capacity line, else false>}
Use null for anything unreadable; never guess. Output only the JSON."""


def box_schema(vocab: Vocab) -> dict:
    names = sorted(vocab.materials.keys())
    return {
        "type": "object",
        "properties": {
            "material": {"type": ["string", "null"], "enum": [*names, UNKNOWN, None]},
            "quality": {"type": ["integer", "null"]},
            "capacity_scu": {"type": ["number", "null"]},
            "fill_scu": {"type": ["number", "null"]},
            "empty": {"type": "boolean"},
        },
        "required": ["material", "quality", "capacity_scu", "fill_scu", "empty"],
    }


def tag(client: HelperClient) -> str:
    return f"{SOURCE}:{client.model}@{PROMPT_VERSION}"


def read_tooltip(crop: np.ndarray, client: HelperClient, vocab: Vocab,
                 *, constrain: bool = True) -> BoxRead:
    """One helper read of a tooltip crop → BoxRead with helper provenance.
    Values arrive LOW_CONF at the one-sided confidence; agreement with
    OCR lifts them in the merge."""
    fmt = response_format(box_schema(vocab), "box_tooltip") if constrain else None
    text = client.read_image(crop, BOX_PROMPT, fmt, max_tokens=96, max_width=10_000)
    data = _extract_json(text)
    return read_from_json(data, vocab)


def read_from_json(data: dict, vocab: Vocab) -> BoxRead:
    name = data.get("material") or ""
    if name == UNKNOWN:
        name = ""
    material = Field(None, str(name), HELPER_CONF if name else 0.0,
                     FieldStatus.LOW_CONF if name else FieldStatus.MISSING, SOURCE)

    quality = _int_field(data.get("quality"))
    cap_raw = data.get("capacity_scu")
    capacity = missing_field(SOURCE)
    if cap_raw is not None:
        cap_num = _num(cap_raw)
        if cap_num is not None and cap_num >= 100:
            cap_num /= 1000  # "125.00mSCU" comes back as 125
        snapped = snap_capacity(cap_num)
        status = FieldStatus.LOW_CONF if snapped in CAPACITIES_SCU else FieldStatus.UNMATCHED
        capacity = Field(snapped, str(cap_raw), HELPER_CONF, status, SOURCE)
    fill_raw = data.get("fill_scu")
    fill = missing_field(SOURCE)
    if fill_raw is not None:
        value = _num(fill_raw)
        fill = Field(value, str(fill_raw), HELPER_CONF if value is not None else 0.0,
                     FieldStatus.LOW_CONF if value is not None else FieldStatus.UNMATCHED, SOURCE)
    empty = bool(data.get("empty")) and fill.value is None

    material = match_material(material, vocab, quality.value)
    if material.value and quality.value is not None:
        quality = snap_quality(quality, vocab.tiers.get(material.value, ()))
    count = Field(1, "", 1.0, FieldStatus.OK, "")
    return BoxRead(material=material, quality=quality, capacity=capacity, fill=fill,
                   count=count, empty=empty)


def _num(v) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        try:
            return float(str(v).replace(",", ".").rstrip("SCUscu "))
        except ValueError:
            return None


def _int_field(v) -> Field[int]:
    if v is None or v == "":
        return missing_field(SOURCE)
    try:
        return Field(int(v), str(v), HELPER_CONF, FieldStatus.LOW_CONF, SOURCE)
    except (TypeError, ValueError):
        return Field(None, str(v), 0.0, FieldStatus.UNMATCHED, SOURCE)
