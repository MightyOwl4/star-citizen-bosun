# 064 — tasks

- [x] T1 Migration 00115: native units table, tier bids table, the
      unit columns, grants; `bosun_sync.sql` write set.
- [x] T2 Sync: `native-unit.ts` and its tests.
- [x] T3 Sync: piece-count reading, native-unit classification,
      piece-good reference, in `market.ts`; tests.
- [x] T4 Sync: loosened storefront verdict; long-lived listings kept.
- [x] T5 Sync: tier bids from one-tier buy orders.
- [x] T6 Sync: DB layer and script — native units written, new
      columns, `--recompute-history`, `--dry-run`; round-trip test.
- [x] T7 Web: `unit` and `unit_price` read, labels name the unit,
      tests. The changelog entry is written with the release.
- [x] T8 MCP: `unit_price` and `unit` in `price_estimate`, the guide
      paragraph, tests.
- [x] T9 Migration to dev and prod, with the `_migrations` rows.
- [x] T10 Owner: web release and MCP deploy. (web 0.29.0 and the worker, 2026-12-17)
- [x] T11 Owner: dry run on prod, read the before/after:
      `npm run sync:market -- --dry-run` with the hosted
      `DATABASE_URL` and `UEX_API_TOKEN`.
- [x] T12 Owner: `--recompute-history` once on prod (2026-12-17, piece
      goods only — see the plan); check the
      spec's "Done when".
- [ ] T13 Later migration: drop `market_price_estimates.price_per_scu`.
