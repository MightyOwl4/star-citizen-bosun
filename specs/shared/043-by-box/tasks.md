# 043 — By box: tasks

Dependency-ordered, from `plan.md` (2026-11-14). **Status 2026-11-14:
T1–T7 implemented on dev (web 87 files / 527 tests green, `tsc -b`
clean); 00083 applied to hosted dev, prod pending the owner's psql.** Web tests in
`web/tests/`, run with `docker compose run --rm web npm run test:run`
at the repo root, `tsc -b` for the typecheck. Targeted test files
while working, the full suite before T7. Commits feature-sized and
only when asked.

## T1 — `freeOf`, and the subtraction sites moved (scenario 8)

`web/src/lib/freeOf.ts`: `FreeSplit`, `splitBoxes` (unit expansion,
min-count DP over milli-SCU sums with the per-stage used matrix,
smallest excess then fewest boxes, greedy above the cell guard,
regroup), `freeOf`, `freeOfHolding`, `minusClaims` (moved from
`api/reservations.ts`, re-exported there). Sites: `freeStock`,
`buildWtsText` (`WtsCell.bound`), `MaterialsPage` + `TradeMarketView`
free-stock toggle → `minusClaims`, `aggregateCraftingMaterials`
(`boxes?` param, `cell.bound`, `row.boundTotal`), `pledgeClaims`, the
pledge dialog's `backable`. Tests: `tests/lib/freeOf.test.ts` new;
`lensExposure`, `wts`, `orgPledges`, `wishlistAllocation`,
`api/materials` suites untouched and green.

## T2 — Migration `00083_by_box.sql` [P with T3]

`holding_boxes.source` + `moved`; `transit_cargo_boxes`,
`trade_line_boxes` (checks, RLS through the parent chain, grants);
`holding_take` (private), `take_from_holding`, `start_transit`,
`complete_transit`, `record_sell` (channel + ref pinned by GUC).
Smokes as `authenticated` (cross-user refusal, missing-box refusal,
merge-on-complete dated now, sell shrinks origin). **Owner: apply to
dev and prod, `_migrations` rows.**

## T3 — Boxes through the engine and the preview (scenarios 1–3)

`FreeStockRow` + `held`/`locked`/`boxes`; `freeStock(…, boxes?)`;
engine: post-keep `freeOf(held, locked + kept, boxes)` with the
`bound` trace step, include budget and cap through `splitBoxes`,
`remaining` carries boxes; `LensRowTrace.leaving`/`byBox`. Wiring of
`useHoldingBoxes` into `useLensExposure`, `LensesPage`,
`LensShareSync`, `OrgContributionSync`, `MaterialsPage`,
`TradeMarketView`, `CraftingMaterialsView`. Preview chain head and
`bound` line; `TierTable` `+bound` suffix (0.14.1: the suffix is gone —
a held cell (and the Total cell, `onTotalClick`) opens the claims
dialog in `CraftingMaterialsView`, `CraftingMaterialEntry.claim` carries the
split; tests `TierTableLock.test.tsx`, `CraftingMaterialsClaims.test.tsx`).
Tests: boxed section in
`lensExposure.test.ts`, `orgContributions.test.ts` whole-box second
attachment, `TierTable.test.tsx`.

## T4 — `BoxSelector` and transits by box (scenarios 4, 5)

`lib/boxes.ts`: `removeBoxes`, `mergeBoxes`, `wholeBoxTake`.
`components/BoxSelector/`. `NewTransitDialog` icon + selector dialog +
by-box state + `wholeBoxTake` adoption; `TransitPick.boxes`,
`startTransitPayload`; `useCreateTransit` → `start_transit`,
`useCompleteTransit` → `complete_transit`, `useTransits` attaches
cargo boxes; `LogisticsView` strip. Types. Tests: `boxes`,
`logistics`, `NewTransitDialog`, `LogisticsView`, `BoxSelector`.

## T5 — Trades by box (rule 3)

`TradeDialog` location rows icon + selector; `PricedHoldingPick.boxes`,
`recordSellPayload`; `useRecordSell` location → `record_sell`;
transit-source by-quantity partial drops the cargo's boxes;
`useTrades` attaches line boxes; `TradeLogView` strip; rollback
message. Tests: `trade`, `TradeDialog`.

## T6 — Pledge hand-over by box (scenario 6)

Deduct prompt embeds the selector pre-filled by `splitBoxes`;
`useDeductFromHoldings` → `lib/api/orgs.ts` on `take_from_holding`;
`deductFromHoldings` retires; "you can back" box hint. Test in the
orgs page suite.

## T8 — "Boxes unknown" mark (2026-11-15, after review)

A refinery delivery lands unboxed and showed nothing (by 042's rule,
no boxes = nothing to be stale). The owner needs a visual cue for
what still needs a scan: `boxesNote` gains `unknown` (held SCU
holding, no box row), `TierCell.unknown` draws a muted dashed box
beside the quantity, `withBoxes` gates it on the row unit and on the
ledger having boxes anywhere. Tests in `boxes.test.ts`,
`TierTable.test.tsx`. Synthesising refinery boxes from the packing
rule was declined until the rule is confirmed by scans.

## T7 — Changelog and the full run

`web/src/changelog.ts` 0.14.0 + `docs/changelog-0.14.0.md`; full
web suite, `tsc -b`.

## v2 — partial boxes (2026-11-21)

- [x] V1 `boxState` / `undescribedOf`; `isStale` = over only; the
  tier-cell note's "+ M undescribed" (`boxes.ts`, `boxes.test.ts`).
- [x] V2 `freeOf` partial split, boxes first (scenarios 9, 10;
  `freeOf.test.ts`).
- [x] V3 `freeStock` two rows per partial holding; engine untouched
  (scenario 9 exposure, budget under a box; `lensExposureBoxes.test.ts`).
- [x] V4 Displays: boxes panel chips, claims dialog lines.
- [x] V5 Scenario 13: the full web suite and `tsc -b` green with no
  fixture changed outside the three "stale" tests that now read "over".
- [ ] V6 Field check (owner): a refinery push onto a scanned holding
  shows "+ M undescribed", the lens still lists the boxes, a hold lands
  on a box, a rescan returns the holding to exact.
