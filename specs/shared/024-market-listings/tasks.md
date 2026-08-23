# 024 — Market listings: tasks

- [x] T01 Migration 00043_market_listings.sql (six tables, RLS as
      planned) → local migrate, rls-audit green, applied to hosted
      2026-08-23.
- [x] T02 `src/market.ts` pure layer: schemas + mappers, quantity
      parser, cross-tag heuristic, classification, seller profiles +
      overrides, daily stats, blend/estimate; `tests/market.test.ts`
      (21 tests).
      CHANGED during implementation: the cross-tag category rule is
      not "≠ 36" — UEX files commodities under several categories (36,
      87 gems, …); the set of categories that are modal for some item
      is the commodity set, anything outside it is cross-tagged.
- [x] T03 `writeMarketDay` + `loadMarketState` (`src/market-db.ts`),
      `scripts/sync-market.mts` (throttled, fail-soft per item,
      35-day backfill on an empty table) + `market-sellers.json`;
      DB round-trip test.
      FOUND: the 008 resolver filed "Iron (Metal)" under raw because
      the wiki gives it kind raw_resource — market prices for refined
      Iron never resolved. Fixed in `uex.ts` (`isRawMaterial`: name
      first, kind as fallback) with a regression test; the prices sync
      inherits the fix.
- [x] T04 `.github/workflows/market.yml` daily 01:23 UTC + dispatch.
- [x] T05 Web data layer: `MarketEstimateRow`, `useMarketEstimates`,
      query key, `PriceBook.estimateSell/Buy`, `nearestEstimate`,
      `resolvePrice` prefers estimates + `reason`, `tradeSignal`
      without the confidence gate + `unreliable`/`reason`/units;
      `representativeQualities`; trade tests (32 across the three files).
- [x] T06 TierTable: per-SCU cell for empty buckets, `uexNeutral`
      replaces the dimmed `uexMuted`, ⚠ glyph (`warnMark`) with reason;
      TradeMarketView all-tiers cells + "show unheld" switch;
      TradeCellCard estimate row + Evidence line; tests.
- [x] T07 changelog 0.5.0 "Asks Are Not Deals"; tsc + targeted vitest
      green (tools 30, web 32); first live sync ran 2026-08-23 (170
      materials, 19 379 snapshots, 2 145 listings, 776 sellers / 29
      storefront, 148 estimates).
- [ ] T08 user smoke on the Market view; tune storefront thresholds /
      sanity band on the live census; seed `market-sellers.json`.
- [x] T09 (024b, 2026-08-23) Long-term benchmark: migration 00044
      (benchmark, benchmark_days, benchmark_patches, lifetime_listings;
      blend_window += 'benchmark'), `benchmark()` over persisted daily
      stats (finished patches' last week dropped, patch-age weights
      1/0.8/0.6), thin windows (< 3 listings) lean on it, lifetime
      listings carry the flag, ≥ 2 live listings > 50 % off the
      benchmark win ("diverging from long-term"); card shows the
      window and a Long-term row. Also: scu rows get a wide
      [0.1×, 10×] band, orphan snapshots meet it via the bracket
      reference (a "10M per cSCU" Iron q1000 = 1B/SCU ghost), and the
      daily-stats window is REPLACED per run so reclassified days
      vanish. Applied to hosted; 5 joke cells dropped (149 → 144).
