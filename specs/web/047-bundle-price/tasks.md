# 047 — Tasks

- [x] T01 Migration 00092: nullable price pair + pair check, bundle
      shape in the subject check, `record_sell` replaced in place
      (unpriced lines, `bundle_total`).
- [x] T02 Apply to hosted dev, rolled-back smoke; apply to prod;
      ledger rows on both.
- [x] T03 data-sync SQL test: bundled record_sell + constraint
      refusals.
- [x] T04 Web types + `lib/trade.ts` (isBundleLine, filter keeps
      bundle, balances, payload) + tests.
- [x] T05 TradeDialog: bundle switch, optional prices, footer field,
      submit; transit path appends the bundle line.
- [x] T06 TradeLogView: bundle chip, "in bundle" lines, resource list
      skips bundle, rollback skips bundle.
- [x] T07 Changelog 0.17.1 + docs mirror; TradeDialog test; tsc -b;
      targeted vitest.
