# 043 — By box: claims, transits and trades in whole boxes

*Draft 2026-11-13, clarified 2026-11-14. Status: IMPLEMENTED on dev
(2026-11-14, 0.14.0 pending release). Scope: shared
(schema + web; the lens engine is shared with the 037 daemon).
Builds on 042 (box rows under holdings), touches 015 (wishlist
allocation), 021/039 (lenses), 022 (pledges), 007/032 (logistics),
008 (trade), 012 (crafting).*

## Why

042 taught the ledger what a holding is made of; nothing yet acts on
it. Every claim on stock is still a continuous number: the wishlist
reserves 0.4 SCU, a lens keeps 0.5 each, a pledge promises 0.682, a
transit takes 2.3. In the game none of those numbers exist on their
own. Ore lives in boxes, boxes move whole, and the only thing that
splits a box is crafting. Locking 0.4 of a 1 SCU box does not free
the other 0.6 for sale; a pledge of 0.682 is a box, not a figure; a
transit carries boxes, and the destination should know them.

Box data is also fragile today: a transit or a trade changes the
quantity through the usual path and the boxes go stale by 042's
design. Boxes that are known at the origin and forgotten at the
destination are worth little; **box data should survive moving
through the verse.**

Game facts this rests on (user, 2026-11-13; see 042 "Game facts"):
boxes are the unit of transfer; crafting consumes from a box and
leaves a partial; the refinery packs biggest-first, so the partials
the GAME hands out are 1 SCU boxes; the cargo-grid slot size is the
only lever on box size. **Flagged 2026-11-14 (unconfirmed):** a craft
from a 2 or 4 SCU box most likely leaves a partial of THAT size, as
the game does not repack — so the subset sum must take partials of
any size, and no rule may assume a partial is 1 SCU. This is one of
the reasons a craft leaves the boxes stale rather than rewriting
them (rule 5). An experiment (craft from a holding whose only box is
a full 2 SCU one, then read the kiosk) would confirm it.

## What

1. **Claims stay exact; FREE is box-aware.** (User, 2026-11-14,
   replacing the draft's "protect rounds up / release rounds down":
   rounding per claim compounds — two wishlists keeping 0.4 each of
   two 1 SCU boxes would lock both and free nothing.) A wishlist
   reservation, a pledge, a lens `keep` or an `all-but` reserve is
   the number it says, and locks add up: the holding's lock is their
   sum. The box question is asked ONCE, of the sum, when a holding's
   free stock is computed:
   - **Three numbers per holding.** `locked` — the sum of the exact
     claims; `free` — the fill of the boxes that can leave while at
     least `locked` stays behind; `bound` — what is left over, stock
     sitting in a box a lock pins (`quantity − locked − free`). Gold
     q864 as 2 × 1 SCU full with locks of 0.4 + 0.4: locked 0.8, one
     box can leave, free 1.0, bound 0.2. Bound is never claimed and
     never exposed; it is the honest reason free is below quantity −
     locked, and it is shown behind the lock, not on it: the lock line
     in the Materials table stays the exact number (user, 2026-11-16 —
     a "+0.019 bound" suffix beside "3.259 q874 🔒 0.31" made the cell
     sprawl), and clicking the cell opens the **claims dialog** — one
     line per holding of that tier (all tiers from the Total cell) with
     its boxes, the lock (hard part loud), bound, free, and the boxes
     that may leave.
   - **One primitive, both directions.** Splitting a holding's boxes
     into those that may leave and those that must stay, given an
     amount that must stay, is the whole operation. A `keep` adds to
     the stay amount for that lens's view; an `expose` budget or a
     `cap` is the same split with the stay amount being quantity
     minus the budget, so "expose up to 3 SCU" of stock that is all
     4 SCU boxes exposes nothing, which is the truth. The split is a
     smallest-excess subset sum (a stack is individually pickable; a
     partial counts at its fill), best-quality-first across rows as
     today.
   - **Unboxed, stale or piece-counted rows keep today's continuous
     arithmetic** (free = quantity − locked, bound 0), so every
     existing lens, allocation and pledge evaluates identically until
     boxes are known. Gems are pieces and never have boxes. The
     preview marks a boxless SCU row "by quantity (boxes unknown /
     stale)".
   - **Exposure is whole boxes.** A lens's exposed lines, a WTS post
     and an org contribution describe boxes that can actually be
     handed over. Share-link payloads keep their shape (quantities);
     the box breakdown is a hint on the owner's side only.
   - **The allocator never learns about boxes.** 015 keeps producing
     exact reservations against quantity − other locks; its results
     are the locks this rule sums.
2. **Transits move boxes.** In the transfer box (032), a holding with
   known boxes shows the **box icon**; clicking it opens the **by-box
   selector** for that row: the holding's boxes as the 042 glyph
   strip, each stack with a count stepper, partials individually.
   Choosing boxes sets the row's take to their sum and marks the row
   *by box*; every number on the dialog (row take, pinned rows, the
   cargo total) follows. A take typed as a quantity stays possible
   and is *by quantity*: at the origin it leaves the boxes stale as
   in 042, unless it equals a whole-box selection exactly, in which
   case the dialog treats it as by box. The cargo rows carry their
   boxes; **completing the transit writes them under the destination
   holding** (merged with identical boxes there) and the origin
   holding's rows shrink by the boxes taken. A transit started from a
   refinery order carries no boxes (the refinery screen does not show
   them) and lands unboxed, as today.
3. **Trades hand over boxes** the same way: a trade line from a boxed
   holding offers the box icon and the selector; the ledger's trade
   lines record the boxes handed over, and the origin's rows shrink.
   (Pricing is per SCU and unchanged; the selector only decides what
   leaves.)
4. **Pledges are exact; hand-over is by box.** A pledge is the
   number promised (a lock under rule 1); the pledge dialog may hint
   with the pledger's boxes ("that 0.682 box" is a natural promise).
   The hand-over deduction (022 §3) opens the by-box selector so the
   boxes that actually left are deducted, and the holding's rows
   shrink by them; typed as a quantity it leaves the boxes stale, as
   a transit does.
5. **Crafting leaves the boxes stale** (user, 2026-11-14): which box
   a craft draws on, and what size of partial it leaves, cannot be
   forecast reliably (see the flagged deviation above). So a craft
   moves the quantity as today and the holding's boxes go stale by
   042's rule; the holding is "by quantity" until the player rescans
   the kiosk or edits the boxes by hand. Rule 1 accepts this: locks
   on crafted-from stock degrade to the continuous arithmetic until
   the next scan, which is the truth of what is known.
6. **The box icon is the one door.** No dialog grows a boxes column.
   A boxed holding shows the icon; the icon opens the selector; the
   selector updates the dialog. Where a dialog shows a holding's
   quantity it may show the glyph strip next to it, nothing more.

## Clarifications (user, 2026-11-14, folded in above)

1. **Trades are in v1.** Rule 3 ships with transits.
2. **A craft does not consume boxes.** The deduction cannot be
   forecast reliably; a craft marks the holding's boxes stale and the
   player rescans or edits by hand (rule 5 rewritten).
3. **Which box a craft opens** is moot with 2.
4. **Partial-box surplus** — resolved by the rewrite of rule 1: the
   withheld line shows the exact 0.4; the box's other 0.6 is `bound`,
   a hint on the row, never a claim. The preview trace reads
   "locked 0.4 · bound 0.6 · free 1.0".
5. **Transits complete whole** — confirmed ("6. confirmed" read as
   this question; there is no sixth).

## Data (for the plan; shapes, not SQL)

- `transit_cargo_boxes` (cargo_id → capacity, fill, count) and
  `trade_line_boxes` likewise: the boxes a cargo or trade line
  carries. On transit completion the rows become `holding_boxes`
  under the destination holding, source `moved`, `written_at` the
  completion time (so "stale since" reads from the move).
- `holding_boxes.source` gains `moved`. A craft touches no box row:
  `craft_item` keeps writing the quantity, and 042's stale rule does
  the rest.
- Transit start, completion and trade become box-aware RPCs or
  extend the existing ones (`upsert_holding`): one transaction per
  operation, as 042's writers.
- The engines stay pure. A `freeOf(holding, locked, boxes?)`
  primitive returns `{ free, locked, bound, byBox, leaving, staying }`
  (the two box sets empty when boxless). Today "quantity − reserved"
  is written out in four places — `freeStock` (lensExposure.ts), the
  WTS post builder (wts.ts), the free-stock toggle (MaterialsPage)
  and the locked second line of `aggregateCraftingMaterials`
  (api/materials.ts) — and they all move onto it BEFORE any box data
  flows; scenario 8 is the net. `lensExposure` applies `keep` /
  `expose` / `cap` through the same split, with the stay amount per
  rule. `FreeStockRow` gains optional `boxes` and `bound`.

## Acceptance scenarios

1. **Given** Gold q864 at MIC-L5 held as 2 × 1 SCU full and 1 × 1 SCU
   at 0.202, **When** a lens keeps 0.4 each, **Then** the preview
   withholds 0.4, shows 0.6 bound, exposes 1.202 as 1 × 1 SCU plus
   the partial, and the trace reads "locked 0.4 · bound 0.6 · free
   1.202 (1 × 1, 1 × 1 at 0.202)". **And** a second lock of 0.4 on
   the same holding (a wishlist reservation) makes it locked 0.8,
   bound 0.2, free 1.202 still — locks add, the box rounding does
   not compound.
2. **Given** the same holding, **When** a lens exposes up to 0.9,
   **Then** only the 0.202 box is exposed and the trace says the
   1 SCU boxes did not fit under the budget.
3. **Given** a boxed holding and a stale one at the same location,
   **When** the lens runs, **Then** the stale row is drained by
   quantity and marked so; the boxed row by boxes.
4. **Given** a transit loaded from a boxed holding via the selector
   (1 × 4 SCU, 1 × 1 SCU at 0.6), **When** it completes, **Then** the
   destination holding carries those two box rows (merged with any
   identical ones) dated at completion, the origin's rows have lost
   them, and neither holding is stale.
5. **Given** a take typed as 2.5 on a holding of 1 SCU boxes, **When**
   the transit starts, **Then** the origin's boxes go stale (042) and
   the cargo carries no boxes; typed 3 on the same holding is treated
   as three boxes.
6. **Given** a pledge of 0.682 backed by a 1 SCU box at 0.682, **When**
   it is handed over with deduction, **Then** that box row is removed
   and the holding's quantity and boxes agree.
7. **Given** a craft taking 0.3 Gold from 1 × 4 full and 1 × 1 at 0.2,
   **When** it runs, **Then** the quantity drops by 0.3, the two box
   rows are unchanged and marked stale, and every claim on that
   holding evaluates by quantity until the next scan or hand edit.
8. **Given** no box rows anywhere, **When** every lens, allocation and
   pledge is evaluated, **Then** the results are byte-identical to
   today.

## Order of work (for the plan)

1. The `freeOf` primitive, and the four "quantity − reserved" sites
   moved onto it with no box data yet (scenario 8 green); then boxes
   flow through `freeStock` → `lensExposure` with the preview/trace
   wording and the `bound` hint (rule 1).
2. Transits by box: selector, cargo boxes, start and completion
   writers, origin shrink (rule 2).
3. Trades by box: the trade line's selector and `trade_line_boxes`,
   origin shrink (rule 3).
4. Pledge backing and hand-over deduction (rule 4).

## Out of scope (recorded)

- Splitting a box by any means other than crafting.
- Ship cargo-grid slots as a packing constraint on transits.
- Choosing *which* identical box of a stack leaves (they are
  indistinguishable).
- Box-aware pricing; a trade still prices per SCU.

## v2 — partial boxes (user, 2026-11-21, after a week with box data)

**Problem.** 042's stale rule is one word for two situations, and
every reader (free-of, lens free stock, the transit, trade and
pledge selectors, WTS, the Materials view) answers it the same way:
drop to continuous arithmetic and hide the list. Adding refined or
traded stock of unknown boxing on top of a well-described holding
therefore wipes the description for every purpose — exported lenses
lose their boxes, holds lose their box backing — although nothing
about the known boxes changed. Too harsh. The rows themselves are
never deleted; only the readers give up on them.

**Rules.**

1. **Three states, still derived, nothing stored.** From the same
   two numbers, quantity and the sum of the box rows:
   - **exact** — they agree: by box, as today.
   - **partial** — boxes sum to *less* than the quantity: something
     was added with unknown boxing (refinery output, a trade in, a
     transit landing on stock that was there). The known boxes are
     still true; the difference is the **undescribed** amount. The
     holding is *N boxed + M undescribed*, and the readers treat it
     so: whole boxes for the boxed part, continuous arithmetic for
     the undescribed part.
   - **over** — boxes sum to *more* than the quantity: something
     left or was consumed without naming boxes (a typed take, a sale
     by quantity, a craft). Some box changed and nobody knows which:
     by quantity until the next scan or hand edit, as 042 says — but
     the list stays *visible*, marked over with its "since" date,
     instead of disappearing. Only this state is "stale" from now on.
   An explicit stored flag was considered and declined: every writer
   would have to set it (craft, take, set, the refinery push, trades,
   transits), which is the design the derived rule exists to avoid,
   and the derived rule misses only coincidences (a craft of 0.3
   followed by an add of 0.3 reading as exact) — accepted.
2. **Holds land on described boxes first** (user, 2026-11-21). A
   lock on a partial holding is satisfied from the known boxes by
   the rule-1 split; only when no boxes are known does it fall back
   to the undescribed amount. A hold pinned to real boxes is certain;
   a hold on undescribed stock is a promise about packaging nobody
   has seen. If the undescribed part could give a better fit (less
   bound), the answer is to scan it, not to guess — the claims dialog
   says so ("0.6 undescribed — scan to let holds use it"). The
   undescribed amount is therefore **free by quantity** after the
   boxes have absorbed the locks, and is exposed by a lens as a
   quantity line, never as a box.
3. **Selectors offer what is known.** The transit, trade and
   hand-over selectors on a partial holding offer the known boxes and
   a typed quantity for the rest; a take typed against the
   undescribed part shrinks the quantity and leaves the boxes as they
   are (the holding stays partial, or becomes exact when the
   undescribed part is used up). On an over holding the selectors
   stay by quantity, as today.
4. **Display.** The Materials boxes cell and the edit dialog's boxes
   panel show the list with "+ M undescribed" beside it for a partial
   holding, and the warn glyph with "over by M · since <date>" for an
   over one. WTS and the lens preview list the boxes and add one
   "M by quantity" line.

**Acceptance scenarios (added).**

9. **Given** Gold q864 as 2 × 1 SCU full, **When** 0.6 of refined
   Gold lands on it (quantity 2.6, no box rows written), **Then** the
   holding is partial: a lens exposes 2 × 1 SCU by box plus 0.6 by
   quantity, a wishlist lock of 0.4 makes locked 0.4, one box stays,
   free 1.6 (one box + 0.6 undescribed), bound 0.6 — and the claims
   dialog shows "0.6 undescribed".
10. **Given** the same holding and a lock of 1.0, **When** free stock
    is computed, **Then** one box stays, free is 1.6 — not 1.0 with
    the box kept whole for exposure: the lock takes boxes first.
11. **Given** a holding whose boxes sum above its quantity, **When**
    any reader runs, **Then** it behaves exactly as scenario 7 today
    (by quantity), and the boxes list remains visible with "over by
    M · since <date>".
12. **Given** a partial holding, **When** a transit takes the two
    boxes by the selector, **Then** the origin keeps the 0.6 as an
    unboxed holding (no rows, not stale), and the destination gets
    the two rows.
13. **Given** no box rows anywhere, **When** everything is
    evaluated, **Then** results are byte-identical (scenario 8 still
    holds).
