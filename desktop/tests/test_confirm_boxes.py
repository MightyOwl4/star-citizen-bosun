"""Box confirm dialog rules (042), headless: the problems list, the
location ladder and picker, cell edits, box descriptions. The Qt
dialog itself is checked by the owner over `make dev`."""

from __future__ import annotations

from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.extract.models import Field, FieldStatus
from bosun.sync.boxes import Before, BeforeBox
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
    recheck_pairs,
    refetch_pairs,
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
    # 057: from the logbook — fine as it is, a caution when the header read another place
    log = Field(RUIN, "RUIN STATION", 1.0, FieldStatus.OK, "logbook")
    st = location_state(screen(location=log, source="logbook"), vocab)
    assert st == LocationState("logbook", "RUIN STATION", "from the logbook", "ok")
    log.alt = ("LORVILLE", "screen")
    st = location_state(screen(location=log, source="logbook"), vocab)
    assert st.level == "caution" and st.note.endswith("the screen reads LORVILLE")
    # confirming it unchanged keeps it the logbook's; picking another makes it the user's
    s2 = screen(location=Field(RUIN, "RUIN STATION", 1.0, FieldStatus.OK, "logbook"),
                source="logbook")
    apply_location(s2, "RUIN STATION", vocab)
    assert s2.location_source == "logbook" and s2.location.source == "logbook"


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
    s = screen(box(quality=874), warnings=["2 empty boxes skipped"])
    s.tiles_per_quality = {874: 2}
    assert coverage_note(s, 874) == "1 of 2 tiles of q874 hovered"  # live, not the warnings
    assert coverage_note(s, 970) is None
    s = screen(box(quality=517))
    assert coverage_note(s, 517) == "q517 hovered, no tile label read"


def test_regroup_rows_follows_a_quality_fix_and_reuses_the_befores(vocab):
    """Field, 2026-11-14: an Aluminum box read q968 was fixed to q896 —
    the pair rows must regroup, the q896 Before (0.75) carried over, the
    q968 row gone; a box moved onto a 'not in the scan' pair takes that
    pair's Before and boxes."""
    from bosun.sync.boxes import BeforeBox, DiffRow, MissingRow
    from bosun.ui.confirm_boxes import regroup_rows

    wrong, right = box(quality=968, fill=0.491), box(quality=896, fill=0.265)
    other = box(quality=919)
    s = screen(wrong, right, other)
    rows = [DiffRow(IRON, 968, None, 0.491, [wrong]),
            DiffRow(IRON, 896, 0.75, 0.265, [right], [BeforeBox(1, 0.75, 1, "scan")]),
            DiffRow(IRON, 919, 0.7, 1.0, [other])]
    # 664 is a known Iron tier: the edit snaps to the vocabulary
    missing = [MissingRow(IRON, 664, 0.5, [BeforeBox(1, 0.5, 1, "scan")])]
    assert apply_box_edit(wrong, "quality", "896", vocab) is None
    out = regroup_rows(rows, missing, s)
    assert [(r.quality, r.before, r.scanned, r.delta, len(r.boxes)) for r in out] == [
        (896, 0.75, 0.756, 0.006, 2), (919, 0.7, 1.0, 0.3, 1)]
    assert [b.fill for b in out[0].before_boxes] == [0.75]
    assert apply_box_edit(other, "quality", "664", vocab) is None
    out = regroup_rows(out, missing, s)
    assert [(r.quality, r.before) for r in out] == [(896, 0.75), (664, 0.5)]
    assert [b.fill for b in out[1].before_boxes] == [0.5]


def test_coverage_is_live_after_a_quality_fix(vocab):
    """Both q896 boxes read q968; fixed, the q896 pair covers its two
    tiles and the stale '0 of 2 tiles' amber goes with the q968 line."""
    from bosun.ui.confirm_boxes import live_coverage, refresh_warnings

    a, b = box(quality=968, fill=0.491), box(quality=968, fill=0.265)
    s = screen(a, b, warnings=["helper off — OCR only", "0 of 2 tiles of q896 hovered",
                               "q968 hovered, no tile label read"])
    s.tiles_per_quality = {896: 2}
    assert coverage_note(s, 896) == "0 of 2 tiles of q896 hovered"
    assert apply_box_edit(a, "quality", "896", vocab) is None
    assert apply_box_edit(b, "quality", "896", vocab) is None
    assert live_coverage(s) == []
    assert coverage_note(s, 896) is None
    assert refresh_warnings(s) == ["helper off — OCR only"]
    assert s.warnings == ["helper off — OCR only"]


def test_a_piece_describes_and_passes_as_pieces():
    gem = box(capacity=0.001, fill=0.001, count=13)
    assert describe_box(gem) == "13 pieces"
    assert box_problem(gem) is None
    assert box_problem(box(capacity=0.001, fill=0.001, count=0)) is not None


def test_a_gem_with_an_unread_chip_asks_for_its_count():
    """Field 2026-11-14: `X 3` unread, three Dolivine pushed as one."""
    gem = box(capacity=0.001, fill=0.001, count=None)
    assert describe_box(gem) == "? pieces"
    assert box_problem(gem) == "count must be a positive whole number"


def test_drop_box_shrinks_its_pair_or_removes_it(vocab):
    """Field 2026-11-19: a tile read twice gave two q947 boxes and the
    whole scan had to be redone. Dropping one keeps the pair with the
    other; dropping a pair's last box removes the pair, which Confirm
    then leaves alone at the location."""
    from bosun.sync.boxes import DiffRow
    from bosun.ui.confirm_boxes import drop_box, regroup_rows

    twin_a, twin_b = box(quality=947, fill=0.911), box(quality=947, fill=0.911)
    lone = box(quality=874, fill=0.913)
    s = screen(twin_a, twin_b, lone)
    rows = [DiffRow(IRON, 947, 0.911, 1.822, [twin_a, twin_b]),
            DiffRow(IRON, 874, 0.913, 0.913, [lone])]
    assert drop_box(s, twin_b) is True
    assert drop_box(s, twin_b) is False  # already gone
    out = regroup_rows(rows, [], s)
    assert [(r.quality, r.scanned, len(r.boxes)) for r in out] == [(947, 0.911, 1), (874, 0.913, 1)]
    assert drop_box(s, lone) is True
    out = regroup_rows(out, [], s)
    assert [(r.quality, len(r.boxes)) for r in out] == [(947, 1)]


def test_refetch_pairs_rebuilds_before_and_deletions_for_the_picked_location():
    # the scan: iron q970 (1 SCU) and q874 (1 SCU); the sweep guessed Ruin
    s = screen(box(quality=970), box(quality=874), location=fld(RUIN, raw="Ruin Station"))
    lorville = "0d1a3b4c-0000-4000-8000-00000000000b"
    ledgers = {
        lorville: {
            (IRON, 970): Before(7, 2.0, [BeforeBox(1, 1.0, 2, "scan")]),
            (IRON, 664): Before(8, 0.5, [BeforeBox(1, 0.5, 1, "scan")]),
        },
    }
    rows, missing, known = refetch_pairs(lambda uuid: ledgers[uuid], s, lorville)
    assert known
    # Lorville's own Before: q970 had 2, q874 nothing
    assert [(r.quality, r.before, r.delta) for r in rows] == [(970, 2.0, -1.0), (874, None, 1.0)]
    # and Lorville's own deletion — not Ruin's
    assert [(m.quality, m.quantity) for m in missing] == [(664, 0.5)]

    # the ledger could not be asked: every Before unknown, nothing proposed for deletion
    def down(_uuid):
        raise OSError("offline")

    rows, missing, known = refetch_pairs(down, s, lorville)
    assert not known
    assert [r.before for r in rows] == [None, None]
    assert missing == []


def test_a_pair_dropped_from_the_scan_is_offered_like_any_the_kiosk_did_not_show():
    """Field 2026-12-15: one q330 box was scanned by mistake and dropped
    in the review; q330 — held at the location, its ore still in the
    scan — was not offered for deletion, though it would have been had
    it never been scanned."""
    from bosun.sync.boxes import DiffRow, MissingRow
    from bosun.ui.confirm_boxes import drop_box, known_befores, pairs_now

    kept, stray = box(quality=517, fill=0.9), box(quality=330, fill=1.0)
    s = screen(kept, stray)
    opened_rows = [DiffRow(IRON, 517, 0.9, 0.9, [kept]),
                   DiffRow(IRON, 330, 37.0, 1.0, [stray], [BeforeBox(1, 1.0, 37, "scan")])]
    opened_missing = [MissingRow(IRON, 664, 0.5, [])]
    known = known_befores(opened_rows, opened_missing)

    rows, missing = pairs_now(known, s)
    assert [(r.quality, r.before) for r in rows] == [(517, 0.9), (330, 37.0)]
    assert [(m.quality, m.quantity) for m in missing] == [(664, 0.5)]

    drop_box(s, stray)
    rows, missing = pairs_now(known, s)
    assert [r.quality for r in rows] == [517]
    gone = sorted((m.quality, m.quantity, len(m.boxes)) for m in missing)
    assert gone == [(330, 37.0, 1), (664, 0.5, 0)]

    # scanned again (a quality fixed back): it returns with its Before
    s.boxes.append(stray)
    rows, missing = pairs_now(known, s)
    assert [(r.quality, r.before) for r in rows] == [(517, 0.9), (330, 37.0)]
    assert [m.quality for m in missing] == [664]

    # the ore's last box gone: a scan says nothing about an ore it does not hold
    drop_box(s, kept)
    drop_box(s, stray)
    assert pairs_now(known, s) == ([], [])

    # a pair that was new to the ledger has nothing to delete when dropped
    fresh = box(quality=999)
    s2 = screen(box(quality=517), fresh)
    k2 = known_befores([DiffRow(IRON, 517, 1.0, 1.0, []), DiffRow(IRON, 999, None, 1.0, [])], [])
    drop_box(s2, fresh)
    assert pairs_now(k2, s2)[1] == []


def test_check_again_keeps_the_edits_and_follows_the_ledger(vocab):
    """075: an order collected after the scan was read. The review is
    checked against the ledger again; what the player edited and
    dropped in the meantime stays."""
    import pytest

    from bosun.sync.boxes import diff, missing_rows
    from bosun.ui.confirm_boxes import drop_box, known_befores, pairs_now

    edited, stray = box(quality=970, fill=0.5), box(quality=330)
    s = screen(edited, box(quality=874), stray, location=fld(RUIN, raw="Ruin Station"))
    first = {(IRON, 970): Before(7, 2.0, [BeforeBox(1, 1.0, 2, "scan")]),
             (IRON, 330): Before(9, 1.0, [BeforeBox(1, 1.0, 1, "scan")])}
    known = known_befores(diff(first, s), missing_rows(first, s))
    assert apply_box_edit(edited, "quality", "947", vocab) is None  # a misread quality
    drop_box(s, stray)  # scanned by mistake
    # meanwhile the order was collected: the edited quality is now held, q874 too
    now = dict(first)
    q = edited.quality.value
    now[(IRON, q)] = Before(11, 3.0, [BeforeBox(1, 1.0, 3, "scan")])
    now[(IRON, 874)] = Before(12, 1.0, [BeforeBox(1, 1.0, 1, "scan")])
    asked = []
    fresh_rows, fresh_missing, reached = recheck_pairs(
        lambda uuid: asked.append(uuid) or now, s, RUIN)
    assert reached and asked == [RUIN]
    known.clear()
    known.update(known_befores(fresh_rows, fresh_missing))
    rows, missing = pairs_now(known, s)
    # the edit stayed (half a box, its new quality) and has its new Before; so has q874
    assert [(r.quality, r.before, r.scanned) for r in rows] == [(q, 3.0, 0.5), (874, 1.0, 1.0)]
    # the dropped box did not come back: its pair is offered like any not scanned
    assert sorted((m.quality, m.quantity) for m in missing) == [(330, 1.0), (970, 2.0)]
    assert len(s.boxes) == 2

    # the ledger cannot be asked: it raises, and the caller keeps the review
    def down(_uuid):
        raise OSError("offline")

    with pytest.raises(OSError):
        recheck_pairs(down, s, RUIN)
