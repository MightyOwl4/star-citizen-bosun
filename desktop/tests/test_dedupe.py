"""Dedupe of sweep reads (042): one box per cursor cluster, a vote per
field, a revisit folds in, a stacked tile multiplies, a lone tile is
one."""

from __future__ import annotations

from bosun.extract.boxes.dedupe import VOTE, cluster, dedupe, vote
from bosun.extract.boxes.models import BoxRead
from bosun.extract.models import Field, FieldStatus

IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
A, B = (500, 500), (900, 500)
RADIUS = 175


def br(quality=970, fill=1.0, xy=A, frame=0, material=IRON, capacity=1,
       empty=False, conf=0.95) -> BoxRead:
    def f(v):
        status = FieldStatus.OK if v is not None else FieldStatus.MISSING
        return Field(v, "" if v is None else str(v), conf, status, "rapidocr")

    return BoxRead(material=f(material), quality=f(quality), capacity=f(capacity),
                   fill=f(fill), count=Field(1, "", 1.0, FieldStatus.OK, ""),
                   empty=empty, tile_xy=xy, frame_index=frame)


def test_two_tiles_are_two_clusters_in_first_seen_order():
    reads = [br(xy=A, frame=0), br(xy=(505, 498), frame=1),
             br(xy=B, frame=2), br(xy=(903, 502), frame=3)]
    groups = cluster(reads, RADIUS)
    assert [len(g) for g in groups] == [2, 2]
    out = dedupe(reads, RADIUS)
    assert [r.tile_xy[0] < 700 for r in out] == [True, False]


def test_a_revisit_folds_into_the_tiles_cluster():
    reads = [br(xy=A, frame=0), br(xy=A, frame=1), br(xy=B, frame=2), br(xy=(498, 503), frame=3)]
    groups = cluster(reads, RADIUS)
    assert [len(g) for g in groups] == [3, 1]


def test_reads_without_a_cursor_stay_apart():
    reads = [br(xy=None, frame=0), br(xy=None, frame=1)]
    assert len(dedupe(reads, RADIUS)) == 2


def test_majority_outvotes_a_misread_and_keeps_it_as_alt():
    reads = [br(quality=970, frame=0), br(quality=970, frame=1), br(quality=907, frame=2)]
    r = vote(reads)
    assert r.quality.value == 970
    assert r.quality.status is FieldStatus.OK
    assert r.quality.alt == (907, VOTE)
    assert r.fill.alt is None  # unanimous fields carry no alt


def test_a_tie_goes_to_confidence_and_is_low_conf():
    reads = [br(quality=970, conf=0.9, frame=0), br(quality=907, conf=0.95, frame=1)]
    r = vote(reads)
    assert r.quality.value == 907
    assert r.quality.status is FieldStatus.LOW_CONF
    assert r.quality.alt == (970, VOTE)


def test_a_missing_value_does_not_vote():
    reads = [br(fill=None, frame=0), br(fill=1.0, frame=1)]
    r = vote(reads)
    assert r.fill.value == 1.0 and r.fill.status is FieldStatus.OK and r.fill.alt is None


def test_empty_votes_too():
    assert vote([br(empty=True), br(empty=True, frame=1), br(empty=False, frame=2)]).empty
    assert not vote([br(empty=True), br(empty=False, frame=1)]).empty


def test_stacked_tile_takes_the_chips_count_and_a_lone_tile_stays_one():
    reads = [br(xy=A, frame=0), br(xy=B, frame=1)]
    out = dedupe(reads, RADIUS, stack_count=lambda r: 3 if r.tile_xy == A else None)
    assert (out[0].count.value, out[0].count.source) == (3, "tile")
    assert (out[1].count.value, out[1].count.source) == (1, "")


def test_the_vote_returns_copies():
    reads = [br(frame=0), br(frame=1)]
    r = vote(reads)
    r.quality.value = 1
    assert reads[0].quality.value == 970 and reads[1].quality.value == 970


def test_the_same_position_on_another_page_is_another_tile():
    a1, a2 = br(frame=0), br(frame=1)
    b = br(frame=2, fill=0.5)
    b.page = 2  # the player scrolled: the tile under the cursor is a new one
    groups = cluster([a1, a2, b], 50)
    assert [len(g) for g in groups] == [2, 1]
    assert [g[0].page for g in groups] == [1, 2]


def test_a_cell_key_joins_two_distant_hovers_on_one_tile_and_keeps_tiles_apart():
    far = (A[0] + 225, A[1] + 10)  # on the same tile, but outside the radius
    a1, a2 = br(frame=0), br(frame=1, xy=far)
    b = br(frame=2, xy=(A[0] + 350, A[1]), fill=0.5)
    cells = {A: 0, far: 0, (A[0] + 350, A[1]): 1}
    groups = cluster([a1, a2, b], 50, cell_of=lambda r: (r.page, cells[r.tile_xy]))
    assert [len(g) for g in groups] == [2, 1]
    # a read the cells cannot place still groups by radius with its kind
    groups = cluster([a1, a2, b], 50, cell_of=lambda r: None)
    assert [len(g) for g in groups] == [1, 1, 1]


def test_torn_reads_never_outvote_a_whole_one():
    """Field 2026-11-14: a panel over a bright crystal read twice with its
    left edge cut — 'aranite' (snapped to Taranite), no quality, the
    capacity taken for the fill — and once whole. The whole read is the
    box; the torn ones carry no vote and leave no runner-up."""
    TARANITE = "06cafea0-49fe-4dce-b0f0-dc583316c66d"
    LARANITE = "7f4599b0-a2b2-4178-8c7e-13292054ab20"
    torn = [br(material=TARANITE, quality=None, fill=1.0, frame=i) for i in (4, 5)]
    good = br(material=LARANITE, quality=698, fill=0.253, frame=6)
    r = vote(torn + [good])
    assert (r.material.value, r.quality.value, r.fill.value) == (LARANITE, 698, 0.253)
    assert r.material.alt is None and r.fill.alt is None
    assert r.material.status == FieldStatus.OK and r.frame_index == 6
    # all torn: they vote among themselves as before
    r = vote(torn)
    assert r.material.value == TARANITE and r.quality.value is None


def test_a_hover_the_labels_cannot_place_joins_its_tiles_cell_group_by_distance():
    """Field 2026-11-19: one tile hovered twice 33 px apart — the labels
    placed one hover in its cell, not the other — became two q947 boxes
    because a cell-keyed group carried no position to join."""
    placed = br(frame=2, xy=(3327, 851), fill=None)  # torn: no fill
    unplaced = br(frame=4, xy=(3299, 868), fill=0.911)
    other = br(frame=5, xy=(3737, 830), quality=747)
    cells = {(3327, 851): 7, (3737, 830): 9}
    groups = cluster([placed, unplaced, other], 152,
                     cell_of=lambda r: (r.page, cells[r.tile_xy]) if r.tile_xy in cells else None)
    assert [len(g) for g in groups] == [2, 1]
    out = dedupe([placed, unplaced, other], 152,
                 cell_of=lambda r: (r.page, cells[r.tile_xy]) if r.tile_xy in cells else None)
    assert [(r.quality.value, r.fill.value) for r in out] == [(970, 0.911), (747, 1.0)]


def test_a_firm_torn_majority_wins_a_field_the_whole_read_holds_loosely():
    """Field 2026-11-19: twelve torn reads of one tile said Stileron q517
    (no fill); the one whole read had "1.00SCU" for a name, fuzzed to
    Nitrogen at low confidence, and won the box."""
    STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
    NITROGEN = "8ee121cc-0000-4000-8000-000000000000"
    torn = [br(material=STILERON, quality=517, fill=None, frame=i) for i in range(7, 19)]
    whole = br(material=NITROGEN, quality=517, fill=0.179, frame=19)
    whole.material.status = FieldStatus.LOW_CONF
    whole.material.conf = 0.55
    r = vote(torn + [whole])
    assert (r.material.value, r.quality.value, r.fill.value) == (STILERON, 517, 0.179)
    assert r.material.status == FieldStatus.OK
    assert r.material.alt == (NITROGEN, VOTE)  # the whole read's name, one swap away
    # a whole read that is FIRM keeps its field against any number of torn reads
    firm = br(material=NITROGEN, quality=517, fill=0.179, frame=19)
    assert vote(torn + [firm]).material.value == NITROGEN
    # one torn read against one loose whole read is no majority
    assert vote(torn[:1] + [whole]).material.value == NITROGEN
