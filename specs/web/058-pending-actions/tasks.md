# 058 — tasks

- [x] T1 Migration 00107: `trades.logbook_event_id` (unique where not
      null, on delete set null); `pending_dismissals` with RLS, grants,
      own-event insert check. Database tests (as `authenticated`).
      Apply to dev and prod with the `_migrations` row.
- [x] T2 `lib/pendingActions.ts`: `fromEvent`, `placeAt`, `matches`,
      `resolve`, `qualityHint` — with unit tests, the 2026-12-13
      Stileron sale as the first fixture (10M and 10.1M both match,
      a different total does not).
- [x] T3 `lib/api/pendingActions.ts`: `usePendingActions`, dismiss,
      restore; query keys; invalidation from the trade mutations.
- [x] T4 `useRecordSell` / `useRecordBuy`: optional event id and
      traded-at, passed through `insertTrade`.
- [x] T5 `TradeDialog` `prefill` prop (sell, then buy); the existing
      dialog tests untouched and green; a new test for the prefill.
- [x] T6 Quality hint wired into the prefill with its "suggested"
      mark: only quality held → the one that covers the quantity.
      (No price rule: a terminal pays the same for every quality.)
- [x] T7 "Sold but not in stock here" paths in the dialog, including
      recording the trade without drawing stock.
- [x] T8 `PendingActionsChip` + panel in the header; Trade page link;
      "Dismissed" disclosure. Component tests.
- [x] T9 Privacy/Settings → Logbook wording: one line saying the
      logbook can propose trades, never record them on its own.
- [x] T10 Changelog entry (with the web release that carries it) —
      web 0.25.0, 2026-12-13.
- [ ] T11 Owner's live check: a real sale → pending → recorded; a
      hand-recorded sale → its pending action gone; a dismissed one
      stays gone and can be restored.
      Seen on production 2026-12-13: a terminal sale → pending →
      prefilled dialog; dismissed ones stay gone and restore. Still
      open: a hand-recorded sale clearing its pending action.

## Stage 2 — player trades (2026-12-13)

- [x] S1 Migration 00108 `trades.peer_ign` (80-character cap); test;
      dev and prod with the `_migrations` row.
- [x] S2 Logic: `kind`, `counterparty`, `fromEvent` for transfers,
      the player match; unit tests (the 5,000,000 received on
      2026-12-13 as the fixture).
- [x] S3 API: both kinds in the source; `peerIgn` through the tie.
- [x] S4 Dialog: player prefill (UEX, place, note, amount on the first
      line, empty UEX handle → IGN); tests.
- [x] S5 Panel wording and buttons; trade log shows the IGN; tests.
- [x] S6 Settings → Logbook and privacy wording: a recorded trade
      keeps the other player's name in the trade log.
- [x] S8 One deal in several transfers (the game's cap): grouped into
      one pending action, settled together; tests (20 + 20 + 30).
- [x] S7 Owner's live check: a real player trade → pending → recorded
      with the IGN; a gift dismissed as "Not a trade". Owner,
      2026-12-14: a UEX sale recorded from its transfer on production;
      transfers dismissed as "Not a trade" 2026-12-13.
