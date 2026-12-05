# 048 — tasks

- [x] T1 `00095_craft_set.sql` + `tools/data-sync/tests/craft-set.test.ts`
- [x] T2 `web/src/lib/wishlistSet.ts` (`setFragments`, `setPieces`,
      `uniformSetPlan`, `bestSetLocation`) + `tests/lib/wishlistSet.test.ts`
- [x] T3 hooks in `web/src/lib/api/wishlist.ts`: remove set, break up
      set, take out of set, craft set
- [x] T4 `SetContainer` on the Wishlist page: fragments, header,
      "take out of the set" on a piece, block move, remove-set
      confirm — needs T2, T3
- [x] T5 `WishlistSetCraftDialog` + test — needs T1–T3
- [ ] T6 (done: tsc -b, targeted suites, 00095 on dev; open: page-level test for the set block, browser look, prod migration, changelog)
      was: `tsc -b`, targeted suites, apply 00095 to dev (prod with the
      release, or at once — owner's call), changelog entry
