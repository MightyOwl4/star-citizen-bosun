# 046 — Tasks

- [x] T01 Migration 00091: point-keyed conversion of stowed rows,
      `from_stash`, trigger release, drop + recreate `stow_worn` /
      `equip_kit` with jsonb plans and receipts, grants.
- [x] T02 Apply 00091 to hosted dev; rolled-back smoke (stow part,
      equip part with a shared unit, trigger release, rehome swap);
      apply to prod; ledger rows on both.
- [x] T03 `lib/kits.ts`: pointTargets (extracted, lockerView parity),
      pointOf, pointLabel, stowRows, kitMembership + tests.
- [x] T04 `lib/kits.ts`: equipPlan + tests (the scenario list in the
      plan).
- [x] T05 API: useStowWorn / useEquipKit new shapes.
- [x] T06 StowKitDialog checklist; "Stow worn here…" on every kit.
- [x] T07 KitContentsDialog; card meta with away count.
- [x] T08 Equip through equipPlan; the "not by plan" warning line.
- [x] T09 Stash reminder (place cell + by-location dialog).
- [x] T10 Changelog 0.17.0 + docs mirror; LockerPage test; tsc -b;
      targeted vitest.
