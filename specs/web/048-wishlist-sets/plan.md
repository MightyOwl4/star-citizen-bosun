ho# 048 — plan

## Data

The link is already there: `wishlist_entries.set_group uuid` (00060),
stamped by the fan-out. No new table, no backfill.

One migration, **00095_craft_set.sql** — `craft_set(p_crafts jsonb)`:

- `p_crafts`: an array of `craft_item` argument objects (item,
  quality, location, build, slot_qualities, deductions,
  wishlist_entry_id) — the plan the client computed (the fleet / kit
  idiom: the browser thinks, the function moves atomically).
- Guards, before anything moves:
  - signed in; two or more crafts;
  - every `wishlist_entry_id` is the caller's, open, and all share ONE
    non-null `set_group`; no entry twice;
  - one location for all;
  - uniform: for each slot ordinal, the same material and the same
    quality in every craft;
  - exact: every deducted holding of a material sits at a quality one
    of that material's slots declares (no blend smuggled in through
    the deductions).
- Then `craft_item(...)` once per piece inside the same transaction —
  its own guards (stock, location, entry progress, craft log) stay
  the final enforcement, and any failure rolls the whole set back.
- `security invoker`, `revoke … from public`, `grant execute … to
  authenticated`. New function, no signature change → no DROP.

Break up / take out / remove need no function: each is ONE statement
under RLS — `update … set set_group = null where set_group = $1`,
`… where id = $1`, `delete … where set_group = $1 and archived_at is
null and crafted_count < count`.

## Web

**`src/lib/wishlistSet.ts`** (pure, tested):

- `setFragments(list)` — a tier's entries (already in position order)
  → blocks: a lone entry, or a run of adjacent same-`set_group`
  entries. A set with fewer than two unarchived pieces yields no
  blocks (plain entries).
- `setPieces(entries, group)` — all pieces: open ones, and the count
  of fulfilled ones (for the container's note).
- `uniformSetPlan(pieces, locationStock, picks?)` →
  `{ slots: [{ ordinal, name, unit, need, candidates: [{quality, qty,
  meetsWish}], pick, problem }], units: Map<entryId, CraftUnit> | null }`.
  - structure check (same subject per ordinal across pieces);
  - candidates per slot = held qualities whose pile covers the
    combined need;
  - default pick = lowest candidate that meets every piece's wish for
    the slot (`>= max(min)`; range slots: inside the range), none
    otherwise;
  - the takes come from `allocateWishlist(pieces as count-1 entries,
    stock, picks)` — its `picks` map is already ordinal → exact
    quality, and running the pieces together makes twin slots of one
    material compete honestly; `units` is null unless every slot of
    every piece is fully covered.
- `bestSetLocation(pieces, stockByLocation)` — the first location
  where the default plan is whole (the dialog opens there).

**`src/lib/api/wishlist.ts`**: `useRemoveSet`, `useBreakUpSet`,
`useTakeOutOfSet`, and `useCraftSet` (rpc `craft_set`; invalidates
what `useCraftItem` invalidates through `holdingsChanged`).

**`src/pages/WishlistPage.tsx`**: tier lists render through
`setFragments`. New `SetContainer` (header: "Set · <preset name> ·
n pieces", "m already crafted", block ↑↓, **Craft set**, **Break up
set**, **Remove**) wrapping the unchanged `EntryCard`s; a card
inside a container gains one control, "take out of the set". Piece
↑↓ keeps today's swap-with-neighbour. Block ↑↓ re-assigns the
positions of the container and the neighbouring block in one go.

**`src/pages/WishlistSetCraftDialog.tsx`** (new; the per-piece dialog
stays untouched): location picker, then one row per slot — material,
combined need, the chips, or the reason nothing fits ("no single
quality covers 3.2 SCU here — largest pile q912 × 1.4"). Below: the
pieces this run crafts with their product quality, and the pieces
skipped as already crafted. "Craft n pieces" is enabled only when the
plan is whole. Inputs frozen at mount, like the per-piece dialog.

**Remove set** asks once (a small confirm naming the pieces); break
up and take out act at once — nothing is lost by them.

## Tests

- `tools/data-sync/tests/craft-set.test.ts`: whole set crafted and
  logged; a blended deduction, a second quality in a slot, two sets
  mixed, a foreign entry, one piece → each refused with nothing
  changed; a failing piece rolls the others back.
- `web/tests/lib/wishlistSet.test.ts`: fragments (adjacent, split by
  tier, interleaved, one piece left); plan (default pick meets the
  wish without overspending, no default when nothing meets it, a pile
  too small for the combined need is not a candidate, twin slots,
  structure mismatch).
- `web/tests/pages/WishlistSetCraftDialog.test.tsx` and a container
  case in the Wishlist page test.

## Risks / notes

- Block move writes several positions client-side (as the existing
  swap does, non-atomic); positions are cosmetic-plus-priority and a
  refetch settles them. Acceptable; no function for it.
- The fab's batch cap (6) is per item: a set run crafts up to six
  suits (00096), every piece the same number of times.
- Org wishlists (022) never carry `set_group` (`orgNeeds` sets null) —
  unaffected.
