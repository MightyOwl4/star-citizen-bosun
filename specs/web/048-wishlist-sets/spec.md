# 048 — Wishlist sets: the pieces of a set stay together

**Status**: implemented 2026-12-05 (dev), awaiting acceptance · **Scope**:
web + one migration (the whole-or-nothing craft) · builds on 015
wishlist, the armor-set fan-out (2026-09-15), 036 craft picks.
Decided with the user 2026-12-05.

## Why

"Wishlist the whole set" on an item's crafting page turns one preset
into a wish per armor piece — and then lets go. On the Wishlist the
four to six pieces are ordinary, unrelated entries: each is removed
by hand, each is crafted in its own dialog, and nothing guarantees
the suit comes out uniform. The pieces were wished as one thing; the
Wishlist should keep treating them as one thing.

The link itself already exists in the data: entries born from the
fan-out share a `set_group` id (00060). Today only the
delete-a-preset dialog reads it. This feature surfaces it.

## Ubiquitous language

- **Set** — the wishlist entries born together from one "Wishlist the
  whole set" run. A set is a link between entries, not a thing of its
  own: no name, no row. Each entry remains a full entry (its own
  preset copy, count, progress).
- **Piece** — one entry of a set.
- **Uniform craft** — crafting every open piece of a set in one step,
  out of the same materials at the same qualities.

## What the user gets

1. **The set is visible.** The pieces of a set sit inside a **set
   container** on the Wishlist. Every piece inside is still a full
   entry with its own controls (count, tier, order, offsets, craft,
   remove) — the container only adds the bulk actions.
2. **Remove the set.** One action, confirmed once, removes every open
   piece of the set from the Wishlist. Presets are kept (they are
   removed, as today, from the crafting page). Pieces already
   fulfilled stay in "Crafted" — they are records, not wishes.
3. **Craft the set.** One action crafts every piece (one suit or several) that
   still has quantity to craft, at one location. It is allowed only
   when the craft is uniform; otherwise the dialog says, per slot,
   why not. Per-piece crafting stays exactly as it is.
4. **Break up the set.** One action cuts the link: the container goes
   and the pieces stay on the Wishlist as stand-alone entries,
   untouched otherwise. Not reversible (a new fan-out makes a new
   set).
5. **Take one piece out.** A piece can leave the set and stay on the
   Wishlist as a stand-alone entry. Removing a piece from the
   Wishlist also shrinks the set. A set left with one piece is no
   longer a set — the container goes.

## The uniform rule

"Craft the set" is allowed only when ALL of these hold at the chosen
location:

- every piece being crafted shares the set's slot structure (same
  ordinals, same material per slot — the fan-out guarantees this for
  pieces whose preset carried);
- for each slot, ONE exact quality of that material covers the
  combined need of every piece — no blending, no second quality to
  top up (user call: "one exact quality");
- every piece is filled with that same quality in that slot.

So the suit's pieces carry identical material mixes. The craft is
whole or not at all: either every piece is crafted and its materials
deducted, or nothing changes. The server checks the rule again; the
dialog is not the only guard.

Which quality: the dialog lists, per slot, every held quality that
covers the whole set (chips, as in 036). The default is the best one
that meets every piece's wish for the slot — the exact target of a
precise wish, the highest quality inside a range (the allocator's own
best-first-up-to-the-max rule). When none meets the wish there is no
default: the operator may pick another quality by hand (the chip says
"off wish"), as 036 already allows per piece.

## Which pieces a run crafts

One run crafts the same number of each piece with quantity remaining
(count − crafted > 0). When every piece has quantity remaining that
is the whole suit; when some are already fulfilled it is the
remainder, and the dialog says which pieces are skipped. Two or more
pieces are needed — one piece is the ordinary craft dialog.

Several suits go in one run (user call 2026-12-05: the game's
crafting is clumsy enough, the books just follow): beside the Craft button sits a
suit selector (2026-12-06), any number from 1 up to what EVERY open piece still wants and six
at most (the fab's job size, as in the per-piece craft). The uniform
rule covers the whole run — one exact quality per slot must cover
every unit of every piece. The dialog opens on that maximum (user call 2026-12-06), at the
location that crafts the most of them as wished.

## Where the container sits

Order on the Wishlist IS allocation order (tier, then position), and
this feature does not bend it: the page still lists entries by tier
and position, and wraps each run of adjacent pieces of the same set
in a container. Fan-out pieces are born adjacent, so a set is
normally one container. The arrows never break a set (user call
2026-12-05): a piece's arrows move it among its siblings only, a
stand-alone entry's arrows step past a whole set, and the set header's
arrows move the set as a block. Tier is the same: giving one piece
another tier takes the whole set there, pieces in the order they
stood. So nothing on the page separates a set short of taking a piece
out. (A set split before this feature existed shows a header per
run — "2 of 5 here" — until its tier is next changed, which gathers
it.)

## The set's quantity

A set is counted in one place: the header's quantity control. Using
it writes that one quantity over every piece (fulfilled pieces too —
a raised quantity reopens them). The pieces' own counters stay
visible but are switched off, as is "+1" on a fulfilled piece of a
live set; a piece that needs its own quantity is taken out of the set
first. Pieces that already differ (set up before this rule) show as a
range (×2–3) and the header's − / + first level them to the lowest /
highest. Nothing is stored for the set itself.

## Edge behaviour

- Fulfilled or archived pieces are not part of a craft or a removal;
  the container notes how many pieces are already crafted.
- Materials elsewhere count as non-existent (the game's rule, as in
  the per-piece dialog).
- Each crafted piece +1s its own entry's progress and writes its own
  craft-log line, exactly as a per-piece craft would.
- Sets wished before this feature already carry the link (00060,
  2026-09-16) and show up as sets without any migration of data.

## Out of scope

- Sets on the organisation wishlist (022) — pledges are per need.
- Linking stand-alone entries into a set by hand (user call: fan-out
  is the only way a set is born).
- A stored set-level quantity, or pieces kept in step with each
  other; any change to presets, the fan-out dialog, or the
  allocation rules.
