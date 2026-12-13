# 058 — tasks

- [ ] T1 Migration 00107: `trades.logbook_event_id` (unique where not
      null, on delete set null); `pending_dismissals` with RLS, grants,
      own-event insert check. Database tests (as `authenticated`).
      Apply to dev and prod with the `_migrations` row.
- [x] T2 `lib/pendingActions.ts`: `fromEvent`, `placeAt`, `matches`,
      `resolve`, `qualityHint` — with unit tests, the 2026-12-13
      Stileron sale as the first fixture (10M and 10.1M both match,
      a different total does not).
- [ ] T3 `lib/api/pendingActions.ts`: `usePendingActions`, dismiss,
      restore; query keys; invalidation from the trade mutations.
- [ ] T4 `useRecordSell` / `useRecordBuy`: optional event id and
      traded-at, passed through `insertTrade`.
- [ ] T5 `TradeDialog` `prefill` prop (sell, then buy); the existing
      dialog tests untouched and green; a new test for the prefill.
- [ ] T6 Quality hint wired into the prefill with its "suggested"
      mark: only quality held → the one that covers the quantity →
      the price rule (only if `terminal_commodity_prices` proves fine
      enough — otherwise recorded here as dropped, spec amended).
- [ ] T7 "Sold but not in stock here" paths in the dialog, including
      recording the trade without drawing stock.
- [ ] T8 `PendingActionsChip` + panel in the header; Trade page link;
      "Dismissed" disclosure. Component tests.
- [ ] T9 Privacy/Settings → Logbook wording: one line saying the
      logbook can propose trades, never record them on its own.
- [ ] T10 Changelog entry (with the web release that carries it).
- [ ] T11 Owner's live check: a real sale → pending → recorded; a
      hand-recorded sale → its pending action gone; a dismissed one
      stays gone and can be restored.
