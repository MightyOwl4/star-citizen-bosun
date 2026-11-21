"""One box per tile (042): the sweep reads the same tooltip in every
frame the cursor rests on a tile, so reads are clustered by cursor
position and each cluster votes one `BoxRead`.

Clustering is by position only (a cluster is a tile, whatever the
frames read on it), centroid-assigned in frame order so a slow pass
across the grid cannot chain neighbours together: a read joins the
nearest cluster within `radius` (half a tile pitch) or opens one. A
revisit lands in the tile's existing cluster. A group keyed by the
grid's cell carries a position too, so a hover the labels could not
place still joins its tile's group by distance (field, 2026-11-19:
one torn and one whole read of one tile, 33 px apart, became two
q947 boxes because the cell-keyed group had no position to join).

The vote is per field: the most read value wins, ties by confidence;
a winner without a strict majority is LOW_CONF and the runner-up is
kept as `alt` ("vote") for the one-click swap the confirm dialog
gives disputed fields. `empty` votes too. The count comes from the
tile's stack chip through `stack_count`, else stays 1.
"""

from __future__ import annotations

import copy
from collections import Counter
from collections.abc import Callable, Hashable, Sequence

from bosun.extract.boxes.models import BoxRead
from bosun.extract.models import Field, FieldStatus

VOTE = "vote"
VOTED_FIELDS = ("material", "quality", "capacity", "fill")
_FIRM = (FieldStatus.OK, FieldStatus.SNAPPED, FieldStatus.REPAIRED)

StackCount = Callable[[BoxRead], int | None]
#: a read's tile identity when the grid can tell (page, cell), else None
CellOf = Callable[[BoxRead], Hashable | None]


def cluster(reads: Sequence[BoxRead], radius: float,
            cell_of: CellOf | None = None) -> list[list[BoxRead]]:
    """Reads grouped by tile. With `cell_of` (the grid's cells from the
    tile labels) every read it places shares a cluster with the others of
    its cell, wherever on the tile the cursor sat; the rest group by
    cursor position within a page, a read without a position alone.
    Pages (042 T15) never share a cluster: after a scroll the same screen
    position is another tile, and the player is trusted not to hover one
    tile on two pages."""
    groups: list[list[BoxRead]] = []
    centroids: list[tuple[float, float] | None] = []
    pages: list[int] = []
    by_cell: dict[Hashable, int] = {}

    def join(i: int, r: BoxRead) -> None:
        g = groups[i]
        g.append(r)
        if r.tile_xy is None:
            return
        x, y = r.tile_xy
        c = centroids[i]
        if c is None:
            centroids[i] = (float(x), float(y))
        else:
            n = sum(1 for m in g if m.tile_xy is not None)
            centroids[i] = (c[0] + (x - c[0]) / n, c[1] + (y - c[1]) / n)

    def open_group(r: BoxRead) -> int:
        groups.append([r])
        centroids.append(None if r.tile_xy is None else (float(r.tile_xy[0]), float(r.tile_xy[1])))
        pages.append(r.page)
        return len(groups) - 1

    for r in sorted(reads, key=lambda r: (r.page, r.frame_index)):
        key = cell_of(r) if cell_of is not None and r.tile_xy is not None else None
        if key is not None:
            i = by_cell.get(key)
            if i is None:
                by_cell[key] = open_group(r)
            else:
                join(i, r)
            continue
        if r.tile_xy is None:
            open_group(r)
            continue
        x, y = r.tile_xy
        best = None
        for i, c in enumerate(centroids):
            if c is None or pages[i] != r.page:
                continue
            d = (c[0] - x) ** 2 + (c[1] - y) ** 2
            if d <= radius * radius and (best is None or d < best[0]):
                best = (d, i)
        if best is None:
            open_group(r)
        else:
            join(best[1], r)
    return groups


def _winner(fields: list[Field]) -> tuple[Field, Field | None, bool]:
    """(the field carrying the winning value, the runner-up's field or
    None, strict majority?) over the fields that have a value."""
    voted = [f for f in fields if f.value is not None]
    if not voted:
        return fields[-1], None, True
    tally = Counter(f.value for f in voted)
    best_of: dict = {}
    for f in voted:
        if f.value not in best_of or f.conf > best_of[f.value].conf:
            best_of[f.value] = f
    ranked = sorted(tally, key=lambda v: (tally[v], best_of[v].conf), reverse=True)
    win = ranked[0]
    runner = best_of[ranked[1]] if len(ranked) > 1 else None
    return best_of[win], runner, tally[win] * 2 > len(voted)


def vote(group: Sequence[BoxRead]) -> BoxRead:
    """One read for a cluster: a copy of the read agreeing with the
    vote on most fields, its dissenting fields replaced by the winning
    read's. Only the WHOLE reads vote when there are any: a torn read
    never outvotes a whole one (field, 2026-11-14: a panel over a
    bright crystal read twice with its left edge cut — "aranite",
    snapped to Taranite, no quality, the capacity taken for the fill —
    and once whole; two torn reads made the box Taranite at 1 SCU)."""
    if len(group) == 1:
        return copy.deepcopy(group[0])
    torn = [r for r in group if not r.whole()]
    whole = [r for r in group if r.whole()]
    group = whole or list(group)
    winners = {name: _winner([getattr(r, name) for r in group]) for name in VOTED_FIELDS}
    # a field the whole reads hold only loosely yields to a firm torn
    # majority at least as large (field, 2026-11-19: twelve torn reads
    # said Stileron, the one whole read's "1.00SCU" fuzzed to Nitrogen
    # and won the box)
    if whole and torn:
        for name in ("material", "quality"):
            win, _runner, _strict = winners[name]
            if win.value is not None and win.status in _FIRM:
                continue
            tw, _tr, tstrict = _winner([getattr(r, name) for r in torn])
            firm = sum(1 for r in torn
                       if getattr(r, name).value == tw.value and getattr(r, name).status in _FIRM)
            enough = tstrict and firm >= max(2, len(group))
            if tw.value is not None and enough and tw.value != win.value:
                winners[name] = (tw, win if win.value is not None else None, True)

    def agreement(r: BoxRead) -> tuple[int, float, int]:
        n = sum(getattr(r, k).value == w[0].value for k, w in winners.items())
        return n, sum(getattr(r, k).conf for k in VOTED_FIELDS), r.frame_index

    rep = copy.deepcopy(max(group, key=agreement))
    for name, (win, runner, strict) in winners.items():
        f = getattr(rep, name)
        if f.value != win.value:
            f = copy.deepcopy(win)
            setattr(rep, name, f)
        if runner is not None and f.alt is None:
            f.alt = (runner.value, VOTE)
        if not strict and f.status in _FIRM:
            f.status = FieldStatus.LOW_CONF
    empties = sum(r.empty for r in group)
    rep.empty = empties * 2 > len(group)
    return rep


def dedupe(reads: Sequence[BoxRead], radius: float,
           stack_count: StackCount | None = None,
           cell_of: CellOf | None = None) -> list[BoxRead]:
    """Clusters → one voted read each, in first-seen order, with the
    tile's stack count when `stack_count` reads one."""
    out = []
    for group in cluster(reads, radius, cell_of):
        r = vote(group)
        n = stack_count(r) if stack_count is not None else None
        if n is not None:
            r.count = Field(n, f"X{n}", 0.9, FieldStatus.OK, "tile")
        out.append(r)
    return out
