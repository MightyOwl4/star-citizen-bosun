# 043 — By box: claims, transits and trades in whole boxes

*Draft 2026-11-13. Status: DRAFT, awaiting review. Scope: shared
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
leaves a partial; the refinery packs biggest-first, so partials are
1 SCU boxes in practice; the cargo-grid slot size is the only lever
on box size.

## What

1. **Claims are box-aware.** When a holding's boxes are known (rows
   present and not stale), a claim takes whole boxes:
   - **Protect rounds UP.** A wishlist reservation, a pledge, a lens
     `keep` or an `all-but` reserve takes the smallest set of boxes
     whose fill covers the claim. Keeping 0.4 of Gold q864 held in
     1 SCU boxes keeps one box; the 0.6 above the claim is locked
     with it, and the trace says so ("withheld 0.4 · box-locked 1").
   - **Release rounds DOWN.** An `expose` budget or a `cap` takes only
     boxes that fit under its number. "Expose up to 3 SCU" of stock
     that is all 4 SCU boxes exposes nothing, which is the truth.
   - **Picking the boxes** is a smallest-excess subset sum over the
     holding's boxes (a stack is individually pickable; a partial
     counts at its fill), best-quality-first across rows as today.
   - **Unboxed or stale rows keep today's continuous arithmetic**, so
     every existing lens, allocation and pledge evaluates identically
     until boxes are known. The preview marks such a row "by
     quantity (boxes unknown / stale)".
   - **Exposure is whole boxes.** A lens's exposed lines, a WTS post
     and an org contribution describe boxes that can actually be
     handed over. Share-link payloads keep their shape (quantities);
     the box breakdown is a hint on the owner's side only.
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
4. **Pledges are backed by boxes.** The pledge dialog's hints come
   from the pledger's boxes ("that 0.682 box" is offered as a box);
   the hand-over deduction (022 §3) deducts the backing boxes rather
   than a number, so the holding's description stays true.
5. **Crafting consumes from a box** (042 deferred this): a craft that
   takes N SCU of a material from a boxed holding takes it from the
   smallest partial box first, then opens the smallest full box that
   covers the rest; the box rows are rewritten with the result. The
   quantity still moves as today; the boxes simply follow it. Without
   this, every craft would push the holding back to "by quantity" and
   undo rule 1 for exactly the stock the player crafts from.
6. **The box icon is the one door.** No dialog grows a boxes column.
   A boxed holding shows the icon; the icon opens the selector; the
   selector updates the dialog. Where a dialog shows a holding's
   quantity it may show the glyph strip next to it, nothing more.

## Clarifying questions (to fold into this spec)

1. **Trade in v1?** Rule 3 is written in; it is a second dialog and a
   second ledger table to touch. Ship with transits, or stage it?
2. **Craft-consumes-box in v1?** Rule 5 is the complement of rule 1.
   Without it locks degrade after each craft; with it the craft RPC
   learns about boxes. Together, or rule 1 first and accept the
   "by quantity" fallback after crafts until it lands?
3. **Which boxes does a craft open** when several full boxes could
   cover the rest: smallest that covers (fewest leftovers in the
   open box) or largest (keeps small boxes whole for trading)?
   Proposed: smallest.
4. **Partial-box surplus in the preview.** When a keep of 0.4 locks a
   1 SCU box, should the withheld line show 1 (what is locked) or
   0.4 (what was asked) with the box as a hint? Proposed: 1, hint
   "asked 0.4".
5. **Boxes on a transit row that is split at the destination?** A
   transit completes whole; no split exists today. Confirm nothing
   needs the cargo to be partially delivered.

## Data (for the plan; shapes, not SQL)

- `transit_cargo_boxes` (cargo_id → capacity, fill, count) and
  `trade_line_boxes` likewise: the boxes a cargo or trade line
  carries. On transit completion the rows become `holding_boxes`
  under the destination holding, source `moved`, `written_at` the
  completion time (so "stale since" reads from the move).
- `holding_boxes.source` gains `moved` and `craft` (rule 5).
- Transit start, completion, trade and craft become box-aware RPCs
  or extend the existing ones (`upsert_holding`, `craft_item`): one
  transaction per operation, as 042's writers.
- The engines stay pure: `freeStock` rows gain an optional `boxes`
  list; the take primitive becomes "take boxes covering N" returning
  what it took (≥ N for protect, ≤ N for release) and the boxes it
  chose. The allocator (015) and `lensExposure` (021/039) share it.

## Acceptance scenarios

1. **Given** Gold q864 at MIC-L5 held as 2 × 1 SCU full and 1 × 1 SCU
   at 0.202, **When** a lens keeps 0.4 each, **Then** the preview
   withholds one 1 SCU box (1.0, "asked 0.4"), exposes 1.202 as
   1 × 1 SCU plus the partial, and the trace shows the box lock.
2. **Given** the same holding, **When** a lens exposes up to 0.9,
   **Then** only the 0.202 box is exposed and the trace says the
   1 SCU boxes did not fit.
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
   **When** it runs, **Then** the boxes read 1 × 4 at 3.9 and the 0.2
   box is gone (question 3 decides the open rule), nothing stale.
8. **Given** no box rows anywhere, **When** every lens, allocation and
   pledge is evaluated, **Then** the results are byte-identical to
   today.

## Order of work (for the plan)

1. The shared take primitive and its use in `freeStock` → allocator →
   `lensExposure`, with the preview/trace wording (rule 1).
2. Transits by box: selector, cargo boxes, start and completion
   writers, origin shrink (rule 2).
3. Pledge backing and hand-over deduction (rule 4).
4. Craft consumption (rule 5) and trades (rule 3) in the order the
   answers above set.

## Out of scope (recorded)

- Splitting a box by any means other than crafting.
- Ship cargo-grid slots as a packing constraint on transits.
- Choosing *which* identical box of a stack leaves (they are
  indistinguishable).
- Box-aware pricing; a trade still prices per SCU.
