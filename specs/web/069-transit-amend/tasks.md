# 069 Amend a transit — tasks

- [x] T1 Migration 00124: `unload_transit` (everything / some lines /
      part of a line by quantity or by box; an emptied transit closes
      as delivered at the place of the last unload), `load_transit`
      (stock from any place; a line of the same subject and quality
      grows), `redirect_transit`; all three refuse a transit that is
      no longer under way; signed-in players only.
- [x] T2 Database tests: `tools/data-sync/tests/transit-amend.test.ts`.
- [x] T3 Web: payloads (`lib/logistics.ts`), hooks
      (`lib/api/logistics.ts`), the logbook's current place as a
      pre-set (`useCurrentLocationUuid`).
- [x] T4 Web: Unload… / Load… / Reroute… on a transit under way
      (`LogisticsView`, `TransitUnloadDialog`, the new-transit dialog
      in its "load more" form).
- [x] T5 Found on the way: deleting a buy that started a transit rolls
      back from the transit, not from the place of purchase; Discard
      only loses a transit that is still under way.
- [x] T6 Applied to dev and prod.
- [ ] T7 Owner's look in the app.
- [ ] T8 Release notes entry at 1.0.1; the Logistics reference page
      and the "move materials" guide in the docs.

Known limit, by design of the box model: part of a boxed line taken
off by a quantity that is not whole boxes leaves the line without
box knowledge (same as a by-quantity load at the origin).
