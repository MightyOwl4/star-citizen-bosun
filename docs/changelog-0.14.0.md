# Bosun 0.14.0 — By the box

*2026-11-14* · spec 043 (migration 00083)

## Free stock is whole boxes

- Where a holding's boxes are known (a scan or a hand entry that still
  matches the total), FREE is the boxes that can actually leave while
  every claim on the holding stays behind. Claims stay exact: a
  wishlist reservation, a pledge or a lens keep is the number it says,
  and locks add up. What a lock pins inside a box beyond its number is
  *bound* — shown as "+0.6 bound" beside the lock, never advertised,
  never claimed. Two plans keeping 0.4 each of two 1 SCU boxes lock
  0.8 and still free one whole box; the rounding does not compound.
- Unboxed, stale and piece-counted stock keep exactly the arithmetic
  they had; with no boxes anywhere nothing changes.
- A lens exposes whole boxes: "expose up to 3 SCU" of 4 SCU boxes
  exposes nothing, which is the truth; a cap trims whole boxes back;
  the preview's decision chain reads "locked 0.4 · bound 0.6" with the
  boxes that may leave, and a row without boxes says "by quantity
  (boxes unknown / stale)". The WTS post and an org contribution
  describe boxes that can be handed over; a second org attachment is
  handed the boxes the first left.

## Boxes move with the stock

- The transfer box and the trade dialog show a **box icon** on a
  boxed row — the one door. It opens the by-box selector: a stepper
  per stack, a tick per partial, the selection's sum as the row's take.
  A typed take that happens to be whole boxes (3 on 1 SCU boxes) is
  taken by box; one that is not (2.5) is by quantity and leaves the
  holding's boxes stale, as before. "Load all of it" on a boxed row is
  by box.
- Starting a transit, completing one and recording a sell from a
  location are one transaction each (start_transit, complete_transit,
  record_sell), and the origin's box rows shrink by exactly the boxes
  taken.
- A transit's cargo carries its boxes and the logistics view shows
  them; completing it writes them under the destination holding,
  merged with identical boxes there, source *moved*, dated at the
  move — a scan at the origin is not lost at the destination. A boxed
  transit landing on an unboxed holding that already has stock leaves
  it partly described, so stale, until the next scan.
- A sell's lines keep the boxes handed over and the trade log shows
  them. A partial sell by quantity off a transit cargo that carried
  boxes drops that cargo's boxes (which ones left is unknown). Rolling
  a trade back returns stock by quantity, so the holding's boxes go
  stale.
- A pledge is still the number promised. Marking it handed over offers
  the deduction by box, pre-filled with the smallest boxes that cover
  it ("that 0.682 box"); cleared, it deducts the exact quantity and the
  boxes go stale. The pledge dialog shows the backing holdings' boxes
  beside "you can back".
- Crafting leaves boxes stale on purpose: which box a craft draws on,
  and what size of partial it leaves, cannot be forecast (a craft from
  a 2 SCU box most likely leaves a 2 SCU partial — unconfirmed). Rescan
  the kiosk or edit the boxes by hand.
- A held SCU holding with no boxes at all (a refinery delivery, stock
  never scanned) wears a muted hollow box in the Materials table —
  "boxes unknown — scan or enter them" — so what still needs a scan is
  visible at a glance; stale keeps its warning glyph. The mark appears
  once the ledger has boxes somewhere; pieces never carry it.

## Under the hood

- `freeOf` is the one answer to "how much may leave": the five places
  that subtracted reservations by hand (lens free stock, the WTS post,
  the Materials and Trade free-stock switch, the locked second line,
  the pledge ladder) now share it. The claims ladder itself never
  learns about boxes.
- Migration 00083: `holding_boxes.source` gains `moved`;
  `transit_cargo_boxes`, `trade_line_boxes`; `take_from_holding`,
  `start_transit`, `complete_transit`, `record_sell`.
