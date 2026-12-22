# 068 — tasks

- [x] T1 Migration 00123: `direction` gains 'donate', `facility` gains 'direct'; `record_sell` takes `p_head.direction = 'donate'` (unpriced lines, money as the bundle-shaped line, money alone needs no goods and no place); tests in `tools/data-sync/tests/trade.test.ts`; applied to dev and prod 2026-12-23
- [x] T2 Logic: types; the balance and the earners leave donations out; `donatedTotals`; a donation of the money accounts for a SENT transfer suggestion; payload sends no price for a gift; tests
- [x] T3 Recording: `useRecordSell` takes a donation from a place, from a transit, or money alone
- [x] T4 Trade dialog: Donate in the chooser; the sell form without prices, money optional
- [x] T5 Suggestions: "Record donation…" on money sent to a player; a dismissed one is restored first (as before)
- [x] T6 Trade log: "donated" tag, kind filter, the donated line (money, goods per subject) beside the balance
- [ ] T7 Owner's look on dev: donate goods, donate money from a suggestion, delete with roll-back
- [ ] T8 Release notes entry at 1.0.1; docs draft: the trade dialog, trade log and pending-actions reference pages
