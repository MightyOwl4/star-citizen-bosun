# 036 — Craft picks: the operator chooses a slot's quality in the craft box

**Status**: implemented 2026-09-07 · **Scope**: web (no schema change) ·
builds on the 015/029 wishlist-craft flow. Decided with the user
2026-09-07.

## What & why

Real crafts diverge from the allocator's greedy plan for good reasons:
DR breakpoints make the last sliver of a scarce high-quality stack
worthless (the trigger case: Defiance Legs crafted all-q912 in-game
rather than burn 0.03 SCU of q960 for no gain). Range slots treat
quality as a goal, not a filter, so even editing the wish could not
drop a slot to q912 — the craft box could only record the greedy mix.

## Decisions

- The **craft dialog's material lines are clickable**: per slot,
  choose either the **calculated mix** (the Σ blend the wishlist
  chevrons show — today's default) or **one exact quality** held at
  the crafting location ("use ONLY q912").
- Exact means exact: a pick that cannot cover the batch drops the
  craftable count (to zero when dry) and the row says
  "not enough at this quality here" instead of blanking the grid.
- **Anything more custom is out of scope by design** — the Crafting
  page's own craft button covers free-form crafts.
- Chooser lives in the dialog only; the wishlist card ladder stays a
  read-only goal display. Picks reset on location change and are not
  persisted — the wish stays a clean target.
- Side benefit: a single-quality slot logs a clean blend, so a later
  `undo_craft` refunds at the true quality.

## Shape

`allocateWishlist` / `planCraftBatch` / `maxCraftable`
(`web/src/lib/wishlistAllocation.ts`) take an optional
`picks: ReadonlyMap<ordinal, quality>` narrowing that slot's
eligibility to the exact quality; everything downstream (deductions,
logged `slotQualities`, product quality) flows unchanged into
`craft_item`. UI in `WishlistCraftDialog.tsx`: the quality cell
toggles a chip row (mix Σq… + one chip per held quality with its
stock). Tests: `tests/lib/wishlistAllocation.test.ts` (picks section),
`tests/pages/WishlistCraftDialog.test.tsx` (new).
