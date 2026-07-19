# 008 — tasks

- [x] T01 Migration 00020_trade.sql: price tables (world-readable,
      cron-written) + trades/trade_lines (own-rows RLS); audit
      whitelist += trades, trade_lines; local migrate + tools green.
- [x] T02 UEX client + sync:prices script (marketplace averages,
      terminal prices, commodity averages; id→uuid mapping;
      fail-soft: on fetch error keep existing data, non-zero log but
      graceful skip when UEX_API_TOKEN unset) + fixtures/tests.
- [x] T03 GH Actions prices.yml — 12h cron + dispatch; secrets
      DATABASE_URL, UEX_API_TOKEN.
- [x] T04 Web data layer: uexBracketFor, price/trade types + query
      keys + hooks; pure lib/trade.ts (bucket price resolution with
      confidence threshold, assessment aggregation, sell-source
      stock + decrement plans) + unit tests.
- [x] T05 Trade section shell: nav entry + icon, /trade routes,
      tab bar (Market | Log).
- [x] T06 Market view: priced holdings table (per-bucket unit price +
      slot totals, greyed low-confidence), assessed grand total in
      header; smoke test.
- [x] T07 Log view: ledger list (date, facility, peer, lines, deal
      total), delete-own.
- [x] T08 Trade dialog: sell (source = location | active transit,
      validated partial subtraction, price prefill from market data,
      auto-complete drained transit) and buy (add-holding + trade
      extras); validation tests.
- [ ] T09 Hosted migration ✓; user registers UEX app ✓ (2026-07-19) →
      secrets set → first live sync → browser E2E (assessed totals visible, sell
      from holdings, sell partial from transit, buy, log renders).

## Follow-ups (not this feature)

- [ ] F1 Stage 2: trade masks / per-material sell policy + wishlist
      conflict warnings (see spec).
- [ ] F2 UEX listing linkage (marketplace_listings GET/POST) +
      availability updates from holdings/transit changes.
- [ ] F3 Where-to-sell advisor over per-terminal prices (Ruin 120k vs
      Stanton 150k tradeoff display).
- [ ] F4 Own price history tables + trend charts.
- [ ] F5 Trade editing (v1 is create + delete only).
- [x] F6 Curated quality-tiers vocab BUILT 2026-07-19
      (shared/vocab/quality-tiers.json, polyfill IFF sync has no rows;
      seeded with the user-observed Sadaryx ladder 258→1000). Free
      0-1000 entry remains the fallback for orphans not yet curated —
      new observations are one JSON line each.
