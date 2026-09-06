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
- [ ] T11 Full web suite + tsc green (done 2026-09-06: 62 files, 334
      tests); user smoke: equip pieces from
      stash (worn shows in the Stash place facet), mounts open per
      piece, rails on a stowed gun, backpack gate follows torso class,
      stow worn as a kit, equip it back (old gear lands loose at the
      kit's location), double-equip blocked across ship/locker,
      deleting a worn-linked holding empties its slot.
