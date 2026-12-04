# 047 — Plan

## Data (migration 00092_bundle_price.sql)

- `trade_lines.unit_price` and `amount` become nullable; new check
  `(unit_price is null) = (amount is null)` — a line is priced or it
  is not, never half.
- The subject check gains a third shape, the **bundle line**:
  `material_uuid is null and item_uuid is null and unit = 'count' and
  quantity = 1 and unit_price is not null`. (Drop the unnamed 00020
  check by its generated name, verified on dev before applying.)
- `record_sell(p_head, p_lines)` (00083) is **replaced in place**
  (same signature, `create or replace`): a line's `unit_price` may be
  null (unpriced, in the bundle) → inserted null/null; `p_head
  ->> 'bundle_total'`, when present, inserts the bundle line after the
  goods lines. Still one transaction with the stock shrink.
- Grants unchanged (no new table/function). Apply to hosted dev,
  rolled-back smoke (bundled sell with one priced + one unpriced line,
  constraint refusals), then prod, ledger rows on both.
- data-sync SQL test: extend the record_sell suite — bundled sell
  writes 3 lines, the pair check and the bundle shape refuse.

## Web

### types / lib
- `TradeLineRow.unit_price | amount: number | null`.
- `lib/trade.ts`: `isBundleLine(l)`; `lineAmount` unchanged (callers
  guard null); `filterTradeLog` keeps a trade's bundle lines when any
  goods line matches; `tradeBalances` coalesces null to 0 (explicit).
- `recordSellPayload(head, picks, bundleTotal)`: `unit_price` may be
  null; `bundle_total` on p_head when not null.
- `PricedHoldingPick` / `PricedCargoPick.unitPrice: number | null`;
  the transit path appends the bundle line itself (`insertTrade`).

### TradeDialog (sell tab)
- state `bundle: boolean` (reset off when facility flips to kiosk),
  `bundleTotal: string`.
- switch in the sell header row next to the stash/materials segment,
  rendered only when `facility !== 'commodity'`.
- price input: placeholder "in bundle" when bundle on; a row is bad
  only when its price is non-empty and does not parse.
- `sellPicks[].total` null = unpriced (bundle on) — `sellInvalid`
  counts a null total only when bundle is off.
- footer: bundle field (`bundle total aUEC`, parsed; marked bad when
  needed and unparsable); `sellTotal` = Σ priced + bundle; `sellWhy`
  "type the bundle total" when needed and empty; button label adds
  "· bundle".
- submit: `unitPrice: p.total === null ? null : p.total / p.take`;
  `bundleTotal` passed when any pick is unpriced.

### TradeLogView
- bundle line renders as chip `bundle` + amount (no name lookup, no
  "@"); unpriced goods line shows `in bundle` in place of "@ · amount".
- the resource list skips bundle lines; `useDeleteTrade` rollback
  skips them.

### changelog
- 0.17.1 "One price for the lot" + docs mirror.

## Tests
- `web/tests/lib/trade.test.ts`: filter keeps the bundle line,
  balances with nulls, payload with/without bundle_total.
- `web/tests/pages/TradeDialog.test.tsx`: bundle on → unpriced rows
  valid, bundle total required, mutation receives null unit prices +
  bundle_total; kiosk hides the switch.
- `tools/data-sync/tests`: record_sell bundle cases (above).
- `tsc -b`, targeted vitest in Docker.
