"""Box confirm dialog rules (042), headless: the problems list, the
location ladder and picker, cell edits, box descriptions. The Qt
dialog itself is checked by the owner over `make dev`."""

from __future__ import annotations

from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.extract.models import Field, FieldStatus
from bosun.ui.confirm_boxes import (
    LocationState,
    apply_box_edit,
    apply_location,
    box_problem,
    coverage_note,
    describe_box,
    fmt_qty,
    location_state,
    pair_total,
    screen_problems,
)

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"


def fld(v, conf=0.97, source="rapidocr", raw=None):
    status = FieldStatus.OK if v is not None else FieldStatus.MISSING
    return Field(v, (str(v) if v is not None else "") if raw is None else raw, conf, status,
                 source)


def box(material=IRON, quality=970, capacity=1, fill=1.0, count=1, **raw) -> BoxRead:
    return BoxRead(material=fld(material, raw=raw.get("material_raw")),
                   quality=fld(quality), capacity=fld(capacity, raw=raw.get("capacity_raw")),
                   fill=fld(fill), count=fld(count))


def screen(*boxes, location=None, source="none", warnings=()) -> BoxScreen:
    return BoxScreen(location, source, list(boxes), warnings=list(warnings))


def test_describe_box_and_quantities():
    assert describe_box(box(count=3, capacity=4, fill=4.0)) == "3 × 4 SCU · full"
    assert describe_box(box(fill=0.722)) == "1 × 1 SCU · 0.722"
    assert describe_box(box(capacity=None, fill=None)) == "1 × ? SCU · ?"
    assert fmt_qty(2.0) == "2" and fmt_qty(0.5) == "0.5" and fmt_qty(None) == "—"


def test_box_problems_name_the_cell():
    assert box_problem(box()) is None
    assert box_problem(box(material=None)) == "material unresolved"
    assert box_problem(box(quality=None)) == "quality unread"
    assert box_problem(box(capacity=None, capacity_raw="5")).startswith("5 is not a box size")
    assert box_problem(box(fill=None)) == "fill unread"
    assert box_problem(box(fill=0)) == "fill must be positive"
    assert box_problem(box(fill=1.2)) == "fill 1.2 exceeds a 1 SCU box"
    assert box_problem(box(count=0)).startswith("count must be")
    s = screen(box(), box(fill=2.0), box(material=None))
    assert screen_problems(s) == [(1, "fill 2 exceeds a 1 SCU box"), (2, "material unresolved")]


def test_location_ladder(vocab):
    loc = Field(RUIN, "RUIN", 1.0, FieldStatus.OK, "remembered")
    st = location_state(screen(location=loc, source="remembered"), vocab)
    assert st == LocationState("remembered", "RUIN STATION",
                               "last used — check it is where you are", "caution")
    st = location_state(screen(location=Field(RUIN, "RUIN STATION", 0.9, FieldStatus.OK,
                                              "header"), source="header"), vocab)
    assert st.kind == "header" and st.level == "ok" and st.text == "RUIN STATION"
    st = location_state(screen(), vocab)
    assert st.kind == "none" and st.level == "error" and "pick the location" in st.note


def test_apply_location_pick_free_text_and_clear(vocab):
    s = screen(location=Field(RUIN, "RUIN", 1.0, FieldStatus.OK, "remembered"),
               source="remembered")
    apply_location(s, "MIC-L5 Modern Icarus Station", vocab)
    assert s.location.value == vocab.stations["MIC-L5 MODERN ICARUS STATION"]
    assert s.location.source == "user" and s.location_source == "user"
    # the same pick again, from a remembered default, still counts as the user's
    s = screen(location=Field(RUIN, "RUIN", 1.0, FieldStatus.OK, "remembered"),
               source="remembered")
    apply_location(s, "RUIN STATION", vocab)
    assert s.location.value == RUIN and s.location_source == "user"
    # free text resolves fuzzily, or leaves it unresolved
    s = screen()
    apply_location(s, "ruin statoin", vocab)
    assert s.location.value == RUIN
    s = screen()
    apply_location(s, "nowhere", vocab)
    assert s.location.value is None and s.location_source == "none"
    apply_location(s, "", vocab)
    assert s.location.value is None


def test_apply_box_edits(vocab):
    b = box()
    assert apply_box_edit(b, "quality", "874", vocab) is None
    assert b.quality.value == 874 and b.quality.source == "user"
    assert apply_box_edit(b, "quality", "x", vocab) == "quality must be a number"
    assert b.quality.value == 874
    assert apply_box_edit(b, "capacity", "4", vocab) is None and b.capacity.value == 4
    assert "not a box size" in apply_box_edit(b, "capacity", "5", vocab)
    assert b.capacity.value == 4
    assert apply_box_edit(b, "fill", "0,7225", vocab) is None and b.fill.value == 0.723
    assert apply_box_edit(b, "fill", "full", vocab) is None and b.fill.value == 4.0
    assert "positive" in apply_box_edit(b, "fill", "0", vocab)
    assert apply_box_edit(b, "count", "3", vocab) is None and b.count.value == 3
    assert "whole number" in apply_box_edit(b, "count", "1.5", vocab)
    assert apply_box_edit(b, "material", "stileron", vocab) is None
    assert b.material.value == vocab.materials["STILERON"] and b.material.source == "user"
    assert "not a material" in apply_box_edit(b, "material", "zzzz", vocab)
    assert apply_box_edit(b, "material", "", vocab) == "material unresolved"


def test_pair_total_and_coverage_note():
    assert pair_total([box(fill=0.5), box(fill=0.8, count=2)]) == 2.1
    s = screen(warnings=["1 of 2 tiles of q874 hovered", "2 empty boxes skipped"])
    assert coverage_note(s, 874) == "1 of 2 tiles of q874 hovered"
    assert coverage_note(s, 970) is None
    s = screen(warnings=["q517 hovered, no tile label read"])
    assert coverage_note(s, 517) is not None


def test_missing_defaults_tick_only_the_scanned_materials_qualities():
    from bosun.sync.boxes import MissingRow
    from bosun.ui.confirm_boxes import missing_defaults

    rows = [MissingRow("iron", 667, 0.5, [], True), MissingRow("copper", 855, 3.0, [], False)]
    assert missing_defaults(rows) == [True, False]
    assert missing_defaults([]) == []
