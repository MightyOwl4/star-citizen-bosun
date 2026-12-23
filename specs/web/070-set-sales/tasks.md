# 070 Set sales — tasks

- [x] T1 Migration 00125: `trade_lines.set_name`, the bundle line may
      count sets; `record_sell` takes `p_head.bundle_set {name, count}`
      (same signature). Database tests in `trade.test.ts`; the
      connection-door column list (audit F-11) reviewed.
- [x] T2 Web: `wholeSetsOf` (lib/stashSets), payload, sell hook.
- [x] T3 Trade dialog: a suggestion's amount becomes the bundle total
      when the sale turns into a bundle; "recorded as N × “name”".
- [x] T4 Trade log chip and Top earners rows by set name.
- [x] T5 Applied to dev and prod.
- [ ] T6 Owner's look in the app.
- [ ] T7 Release notes entry at 1.0.1; the trade log and insights
      reference pages.
