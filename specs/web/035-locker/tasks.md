# 035 — tasks

- [x] T01 Catalog pass learns FPS gear + in-place v19 retrofit (run
      against prod: +1,859 items, ports 6,845 → 16,362).
- [x] T02 Migration 00058 + SQL integration tests; applied to hosted.
- [x] T03 loadout.ts generalizations (subTypes, links union, placeId).
- [x] T04 lib/locker.ts model + tests.
- [x] T05 lib/api/locker.ts + query keys + shared moveHolding.
- [x] T06 Dialog generalization; ShipPage links union.
- [x] T07 Place guards: "worn" in buildPlaceNames, StashPage pending
      gate + equippedOn, EditHoldingsDialog copy.
- [x] T08 LockerPage worn panel + route/nav + smoke test.
- [x] T09 Kits rail + StowKitDialog + RPC wiring.
- [x] T10 Home card, changelog 0.7.0, spec docs.
- [x] T11 Full web suite + tsc green (2026-09-06: 62 files, 334
      tests); user smoke FIELD-VERIFIED 2026-09-07/08 against the
      in-game equipment screen — and it taught the model things the
      checklist never dreamed of: character-level weapon points, tools
      riding weapon slots, the knife slot as second utility, the
      multitool's mandatory head. View re-prototyped from the user's
      mocks (armor rack, banner cards, attachment tiles, folder tabs).
- [x] T12 (0.7.0 pack, 2026-09-08) changelog finalized; released via
      the dev → main PR + release ceremony.
