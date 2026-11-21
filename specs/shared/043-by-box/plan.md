# 043 — By box: plan

*Drafted 2026-11-14 from the clarified spec. Shared scope: one
migration, a pure web primitive and the engine on top of it, three
write flows made atomic and box-aware. Container-first as always;
tests in `web/tests/`, never colocated; migrations to hosted dev and
prod the day they are written, `_migrations` rows by hand.*

## Shape in one paragraph

A pure primitive, `freeOf`, answers the one question every claim site
asks today by hand ("quantity − reserved") and, when a holding's boxes
are known and not stale, answers it in whole boxes: `locked` (the exact
sum of claims), `free` (the fill of the boxes that can leave with at
least `locked` staying) and `bound` (the surplus pinned in a locked
box). The five places that subtract today move onto it first, with no
box data flowing, so every lens, allocation and pledge stays
byte-identical (scenario 8). Then boxes flow: `freeStock` hands the
engine rows that carry their boxes, and the engine's three box-sensitive
touches (keep, expose budget, cap) go through the same split. Movement
comes last: a `BoxSelector` component is the one door (rule 6), three
server functions make transit start, transit completion and a sell one
transaction each and move box rows along with the quantity, and the
pledge hand-over deduction opens the selector when the backing holding
is boxed. Crafting is untouched by design (rule 5).

## Current state that the plan builds on

- **Claims ladder** (`lib/api/reservations.ts`): lead custody →
  personal wishlist (`allocateWishlist`, exact) → open pledges
  (`pledgeClaims`) → lenses. Every rung is a `Map<holdingId, qty>`;
  `sumClaims` adds rungs; `minusClaims(holdings, claims)` nets a rung
  out of the holdings before the next rung runs. `useAllReservations`
  is what free-stock views subtract.
- **Subtraction sites** (the spec counted four; the code has these):
  1. `freeStock` — `lib/lensExposure.ts:119`, the engine's input.
  2. `buildWtsText` — `lib/wts.ts:31`, per tier cell
     (`quantity − reserved`).
  3. The free-stock toggle — `pages/MaterialsPage.tsx:142` AND the
     same block in `pages/TradeMarketView.tsx:99`.
  4. `aggregateCraftingMaterials` — `lib/api/materials.ts` ~line 323,
     the locked second line (`cell.reserved`, `row.reservedTotal`,
     plus the hard subset).
  5. `pledgeClaims` — `lib/orgPledges.ts:51` and the pledge dialog's
     `backable` in `pages/OrgWishlist.tsx` ~line 1170; `minusClaims`
     itself. These are rungs of the ladder: exact by rule 1, they
     move onto the primitive for one source of arithmetic but NEVER
     receive boxes.
- **Engine** (`lensExposure`): rows `{holdingId, subjectUuid, quality,
  quantity, unit}`; per row `left` (private, exposable) and `out`
  (exposed); keeps first (exact takes off `left`), then the chain
  (include takes `min(left, budget)`, exclude returns `out`, cap trims
  `out` to a ceiling, all-but withholds per material then exposes the
  rest); `trace` per row; `remaining` feeds 022's exclusive drain
  (`drainContributions` runs attachments over one shrinking pool).
  Consumers: `useLensExposure` (api/lenses), `LensesPage` preview,
  `LensShareSync`, `OrgContributionSync`, `OrgLensShareSync`,
  `orgContributions`, `orgLensStock` (contributions as stock —
  continuous by nature).
- **Boxes (042)**: `holding_boxes(holding_id, capacity_scu, fill_scu,
  count, source in (scan, manual), written_at)`; stale is derived
  (`isStale`), `BoxSpec`, `sumBoxes`, `groupBoxes`, `describeBox`,
  `BoxesStrip` / `BoxGlyph` / `ChurnGlyph` in
  `components/EditHoldingsDialog/BoxGlyphs.tsx`; `useHoldingBoxes()`
  → `Map<holdingId, HoldingBoxRow[]>` (`queryKeys.materials.boxes`);
  `TierTable` cells carry `hint` / `stale`, `CraftingMaterialsView`
  merges the box note per cell (`withBoxes`).
- **Transits (007/032)**: `transits` + `transit_cargo` (merge key
  transit, material, item, quality); `useCreateTransit` inserts the
  rows client-side then decrements the origin holdings row by row
  (`planHoldingDecrements`, channel `transit` + ref);
  `useCompleteTransit` calls `upsert_holding` per cargo then flips the
  status; refinery yields become cargo via `createTransitWithCargo`
  (no holdings touched); `NewTransitDialog` is the transfer box (kind
  switch, name filter, pinned loads, `takes[h.id]` as typed, "load all
  of it" on the stock number).
- **Trades (008/033)**: `trades` + `trade_lines`; `useRecordSell`
  from a location decrements holdings like a transit start (channel
  `trade`), from a transit decrements `transit_cargo` and
  auto-completes a drained transit; `useDeleteTrade` with rollback
  returns stock by quantity; `TradeDialog` sell rows carry `available`
  and `takes[r.id] = {take, price}`.
- **Pledges (022)**: `hand_over_pledge` flips status; the web then
  offers "Deduct … from your holdings too?" and `useDeductFromHoldings`
  (local to `OrgWishlist.tsx`) computes the backing rows with
  `pledgeClaims` and shrinks them through `deductFromHoldings`
  (`lib/api/holdingsMutations.ts`, plain row updates).
- **History (031)**: `holding_change_context()` prefers the
  transaction GUCs (`bosun.channel`, `bosun.ref_kind`, `bosun.ref_id`)
  over the request headers, so a server function can pin its channel
  and ref the way `replace_scanned_boxes` pins `scan`.
- **037 daemon**: not built; `OrgLensShareSync` still runs in the web.
  The engine stays a pure module under `web/src/lib`, which is the
  property the daemon spec relies on; when it lands it must load
  `holding_boxes` alongside holdings.
- Precision is milli-SCU everywhere (`round3`, `formatQty`); the
  hosted max-rows cap makes `fetchAllPages` mandatory for the new
  box tables.

## Shared

### Migration `00083_by_box.sql`

- `holding_boxes.source` check gains `'moved'` (drop + re-add the
  check constraint by name lookup, as 00080 did for the channel).
- `transit_cargo_boxes (id identity, cargo_id bigint references
  transit_cargo on delete cascade, capacity_scu, fill_scu, count)` with
  00080's three checks; index on `cargo_id`; RLS "own rows" through
  `transit_cargo → transits.user_id`; explicit grants to
  `authenticated`.
- `trade_line_boxes (id, line_id → trade_lines cascade, capacity_scu,
  fill_scu, count)`: same shape, RLS through `trade_lines → trades`.
- `holding_take(p_holding_id, p_quantity, p_boxes jsonb)` — private
  (execute revoked from everyone; called by the three functions
  below and by `take_from_holding`): locks the row, checks ownership,
  `p_quantity ≤ quantity + 0.0005`, shrinks or deletes the holding;
  when `p_boxes` is a non-empty array, each `{capacity, fill, count}`
  must match a `holding_boxes` row by (capacity, round(fill,3)) with
  enough count, else raise "the holding does not have N × C SCU at F";
  decrements the count, deletes at zero. With `p_boxes` null or empty
  the box rows are left alone — stale by 042's rule.
- `take_from_holding(p_holding_id, p_quantity, p_boxes jsonb default
  null) returns void` — security invoker, the public wrapper (the
  pledge hand-over deduction); channel from the request headers.
- `start_transit(p_head jsonb, p_cargo jsonb) returns bigint` —
  security invoker. `p_head = {means, carrier, origin_uuid,
  destination_uuid}`; `p_cargo = [{holding_id, quantity, boxes?}]`.
  Inserts the transit, sets `bosun.channel='transit'`, `ref_kind`,
  `ref_id`; per entry: copies identity from the holding (material,
  item, quality, unit, recorded_build) into `transit_cargo`, inserts
  the boxes as `transit_cargo_boxes` when given, and calls
  `holding_take`. Returns the id. One transaction replaces the
  client's insert-then-loop.
- `complete_transit(p_transit_id) returns void` — security invoker.
  Status must be `in_transit`. Per cargo: upsert the destination
  holding with the merge key `(user, material, item, location,
  quality)` adding the quantity (the body of `upsert_holding`, inlined
  or called), then when the cargo has boxes, merge them under the
  destination holding: an existing row with the same (capacity,
  round(fill,3)) gets `count += n` and `written_at = now()`, source
  `moved`; otherwise insert with source `moved`. Status → `completed`,
  `ended_at = now()`. Channel `transit` + ref pinned. An unboxed
  destination that already holds stock is left partially described
  — stale by 042, the honest state until the player scans (scenario
  4's "neither stale" assumes the destination is empty or boxed).
- `record_sell(p_head jsonb, p_lines jsonb) returns bigint` —
  security invoker, the LOCATION source only. `p_head = {facility,
  peer_handle, location_uuid, recorded_build}`; `p_lines =
  [{holding_id, quantity, unit_price, boxes?}]`. Inserts the trade
  and its lines (identity copied from the holding, `amount =
  round(quantity × unit_price)` as `lineAmount` does), the boxes as
  `trade_line_boxes`, and calls `holding_take` per line under channel
  `trade` + ref. Selling off a transit stays the client path (below).
- All signatures are new, so no overload hygiene is needed; `revoke
  all … from public; grant execute … to authenticated` on the three
  public ones. **Owner: apply to dev and prod on the day; insert the
  `_migrations` rows.** Smokes as `authenticated` with the jwt GUC
  (memory: owner-run psql bypasses RLS): a user cannot start a
  transit from another user's holding; `holding_take` refuses a box
  the holding does not have; `complete_transit` merges identical
  boxes and dates them at completion; `record_sell` shrinks the
  origin rows.

## Web

### `lib/freeOf.ts` (new, pure, the primitive)

```ts
export interface FreeSplit {
  locked: number;        // the exact claims, clamped to [0, quantity]
  free: number;          // what may leave
  bound: number;         // quantity − locked − free; 0 when continuous
  byBox: boolean;        // the split was decided by boxes
  leaving: BoxSpec[];    // boxes that may leave (empty when continuous)
  staying: BoxSpec[];    // boxes that must stay
}
export function freeOf(quantity: number, locked: number,
                       boxes?: readonly BoxSpec[] | null): FreeSplit;
export function splitBoxes(boxes: readonly BoxSpec[], stay: number):
  { staying: BoxSpec[]; leaving: BoxSpec[]; excess: number };
export function freeOfHolding(h: HoldingRow, claims: Map<number, number>,
                              boxes?: BoxesByHolding): FreeSplit;
```

- **Continuous** when `boxes` is absent or empty, when
  `isStale(quantity, boxes)`, or when the holding is piece-counted:
  `free = max(0, round3(quantity − locked))`, `bound = 0`, `byBox =
  false`. This is today's arithmetic, verbatim, so scenario 8 holds
  by construction.
- **Boxed**: `locked ≤ 0` → everything leaves; `locked ≥ quantity` →
  everything stays, `free = 0`; otherwise `splitBoxes(boxes, locked)`,
  `free = sumBoxes(leaving)`, `bound = round3(quantity − locked −
  free)`.
- **`splitBoxes`** is the one primitive both directions use: stacks
  expand to individually pickable units (a `count` of 3 is three
  units at the same fill, partials at their fill), fills in
  milli-SCU; a reachability DP over integer milli-SCU sums with parent
  pointers finds the staying set with the **smallest excess over
  `stay`**, ties broken by **fewest boxes staying**, then by the
  stable unit order (largest capacity first) — deterministic. Guard:
  when `units × totalMilli` exceeds 5 × 10⁷ (a few hundred boxes of a
  big hold) it falls back to a greedy largest-first fill of `stay`
  and says so with `excess` computed honestly. Output is re-grouped
  into `BoxSpec` rows by (capacity, fill).
- **Direction**: a budget B over boxes `S` (an expose budget, a cap
  ceiling) is `splitBoxes(S, sumBoxes(S) − B)`: what leaves fits
  under B, whole boxes only; "expose up to 3 SCU" of 4 SCU boxes
  leaves nothing.

### Step 1 — the five sites move onto the primitive (no box data)

- `freeStock(holdings, reserved, boxes?)` → `freeOfHolding` per
  holding; without the third argument the result is identical to
  today.
- `minusClaims(holdings, claims, boxes?)` moves from
  `lib/api/reservations.ts` into `lib/freeOf.ts` (pure; the api file
  re-exports), built on `freeOfHolding`. The ladder keeps calling it
  without boxes. `MaterialsPage` and `TradeMarketView` replace their
  inline blocks with `minusClaims(filtered, reserved, boxes)` (boxes
  wired in step 2).
- `aggregateCraftingMaterials(…, reserved?, hard?, boxes?)` computes
  `freeOfHolding` per holding; `cell.reserved` / `row.reservedTotal`
  stay the exact lock, `cell.bound` / `row.boundTotal` are new and
  zero until boxes are passed.
- `buildWtsText`: `WtsCell` gains optional `bound`; the advertised
  figure is `quantity − reserved − bound` (= Σ free). The lens path
  (`exposureToWtsRows`) is already free stock and needs nothing.
- `pledgeClaims` and the pledge dialog's `backable` express their
  `quantity − prior − claims` through `freeOf(q, prior + claims).free`.
  Still continuous: the ladder's rungs are exact by rule 1.
- Tests: `tests/lib/freeOf.test.ts` (continuous cases; boxed cases
  from scenarios 1 and 2; stale → continuous; pieces → continuous;
  the two clamps; tie-breaks; the greedy fallback) and NO edits to
  `lensExposure.test.ts`, `wts.test.ts`, `orgPledges.test.ts`,
  `wishlistAllocation.test.ts`: they are scenario 8's net and must
  stay green untouched.

### Step 2 — boxes flow through `freeStock` → the engine → the preview

- `FreeStockRow` gains optional `held` (the holding's quantity),
  `locked` (the ladder's lock) and `boxes` (ALL the holding's boxes,
  present only when known and not stale); `quantity` stays `free`.
  `bound` is derived (`held − locked − quantity`). Rows from
  `contributionsToStock` and from stale/unboxed holdings carry none of
  it and walk the continuous path.
- Engine (`lensExposure`), boxed rows only — three touches:
  1. **After the keep phase** the row's exposable stock is
     `freeOf(held, locked + kept, boxes)`: the box question asked once,
     of the sum. `left` becomes that `free`; the difference to
     `held − locked − kept` is this lens's `bound` and is recorded as a
     trace step `{ruleIndex: null, kind: 'rest', action: 'bound',
     quantity}` (new action). The leaving boxes become `leftBoxes`.
  2. **Include budget**: `take` is the fill of
     `splitBoxes(leftBoxes, sum(leftBoxes) − budget).leaving`; those
     boxes move to `outBoxes`. All-but's exposure of "the rest" is the
     same call with the kept amount as the stay.
  3. **Cap**: the ceiling trims `outBoxes` by the same split; trimmed
     boxes return to `leftBoxes`. Exclude returns every box.
  `remaining` rows carry `boxes = leftBoxes ∪ kept-side boxes` with
  `held`/`locked` adjusted so 022's drain gives the next attachment
  whole boxes too. `LensRowTrace` gains `leaving?: BoxSpec[]` and
  `byBox: boolean` for the preview. `ExposureLine` is unchanged:
  share-link payloads keep their shape.
- Wiring: `useLensExposure`, `LensesPage`, `LensShareSync`,
  `OrgContributionSync` pass `useHoldingBoxes().data` into
  `freeStock`. `MaterialsPage`, `TradeMarketView` and
  `CraftingMaterialsView` pass boxes into `minusClaims` /
  `aggregateCraftingMaterials`.
- Preview (`LensesPage`): the chain dialog's row head reads
  `q864 · 1.202 SCU free · locked 0.4 · bound 0.6` with the
  `BoxesStrip` of the leaving boxes when `byBox`, or "by quantity
  (boxes unknown / stale)" muted for an SCU row without boxes; the
  `bound` step line reads "0.6 SCU bound in a locked box"
  (`effectOf` gains the action). The withheld footer stays exact.
- `TierTable`: the lock line stays the exact number; when
  `cell.bound > 0` it appends a muted `+0.6 bound` and the title
  explains ("0.6 more sits in a box the lock pins — not free, not
  claimed"). Same on the row total.
- Tests: `lensExposure.test.ts` gains a boxed section (scenarios 1,
  2, 3 and the two-lock case; `remaining` carries boxes; a second
  attachment in `orgContributions.test.ts` exposes whole boxes);
  `TierTable.test.tsx` renders the bound suffix; a `LensesPage` chain
  assertion for the trace wording.

### Step 3 — `BoxSelector` and the box-aware flows

- `lib/boxes.ts` gains `removeBoxes(rows, taken)` (shrink by
  (capacity, fill) key, delete at zero, throws when absent),
  `mergeBoxes(rows, incoming)` (the server's merge, for optimistic
  display and tests) and `wholeBoxTake(boxes, take)` → the subset
  whose fill equals `take` exactly (`splitBoxes(boxes, sum − take)`
  with `excess === 0`), or null — the rule that makes a typed 3 on
  1 SCU boxes "by box" and a typed 2.5 "by quantity".
- `components/BoxSelector/BoxSelector.tsx` (+ test): props `boxes:
  BoxSpec[]`, `value: BoxSpec[]`, `onChange`. The 042 glyph strip's
  groups, each full-box group with a `0…count` stepper, each partial
  with a tick, a footer "3 boxes · 3.202 SCU selected", "all" /
  "none". Rendered in its own small dialog (portalled over the owning one — a popover inside the scrolling row list was clipped, 2026-11-16), opened from the **box icon**
  (`BoxGlyph` at the holding's largest capacity, `aria-label="pick
  boxes"`), the one door of rule 6.
- `NewTransitDialog`: a row whose holding has boxes and is not stale
  shows the icon after the stock number; the selector sets
  `takes[h.id]` to the selection's sum and `byBox[h.id]` to the
  boxes; the row shows a small `BoxesStrip` of the selection. Typing
  a take clears `byBox` unless `wholeBoxTake` matches, in which case
  the dialog adopts the match. `TransitPick` gains `boxes?: BoxSpec[]`;
  `cargoFromPicks` carries them; a new `startTransitPayload(input)`
  (pure) builds `p_head`/`p_cargo`; `useCreateTransit` calls
  `rpc('start_transit')` and `holdingsChanged`. The refinery path
  (`createTransitWithCargo`) is unchanged and lands unboxed.
- `useTransits` also fetches `transit_cargo_boxes` (fetchAllPages,
  by cargo id) and attaches `boxes` per cargo; `useCompleteTransit`
  calls `rpc('complete_transit')`; `LogisticsView` shows the strip
  next to a cargo line's quantity (rule 6: strip beside a quantity,
  nothing more). Lost transits need nothing (cascade).
- `TradeDialog`, location source: the icon + selector per boxed row
  exactly as the transfer box; `PricedHoldingPick` gains `boxes?`;
  `useRecordSell` for `source: 'location'` calls `rpc('record_sell')`
  with `recordSellPayload(input)` (pure). The transit source keeps the
  client path; a by-quantity partial sell off a cargo that carries
  boxes deletes that cargo's `transit_cargo_boxes` (the description
  is no longer known), a sell of the whole cargo deletes the cargo
  row (cascade). `useTrades` attaches `trade_line_boxes`;
  `TradeLogView` shows the strip per line. `useDeleteTrade` rollback
  stays by quantity (the origin's boxes go stale; noted in the UI
  message).
- Pledge hand-over (`OrgWishlist`): the deduct prompt computes the
  backing rows (`pledgeClaims`) as today; when a backing holding is
  boxed, the prompt embeds the selector pre-filled with
  `splitBoxes(boxes, quantity − take).leaving` (the smallest set
  covering the take; "that 0.682 box") and deducts through
  `take_from_holding` with the chosen boxes; otherwise by quantity
  through the same function with null boxes (`deductFromHoldings`
  retires). `useDeductFromHoldings` moves to `lib/api/orgs.ts`. The
  pledge dialog's "you can back" chip gets the strip of the backing
  holdings' boxes as a hint.
- Types: `TransitCargoBoxRow`, `TradeLineBoxRow`; `HoldingBoxRow.source`
  gains `'moved'`; `describeBox` unchanged.
- Tests: `boxes.test.ts` (remove, merge, wholeBoxTake incl. 2.5 vs
  3), `logistics.test.ts` / `trade.test.ts` (payload builders),
  `NewTransitDialog.test.tsx` (icon only on boxed non-stale rows;
  selector sets the take; typed 2.5 is by quantity, typed 3 by box),
  `TradeDialog.test.tsx` (same for a sell), `LogisticsView.test.tsx`
  (cargo strip), `BoxSelector.test.tsx`, an `OrgsPage`/`OrgWishlist`
  assertion for the pre-filled deduction.

### Changelog

`web/src/changelog.ts` 0.14.0 (name to pick) and
`docs/changelog-0.14.0.md`: free stock in whole boxes with the bound
hint; transits and trades move boxes; pledges hand over by box;
crafting leaves boxes stale on purpose.

## Order of work (tasks.md follows this)

1. `lib/freeOf.ts` + its test; the five sites moved; existing suites
   untouched and green (scenario 8).
2. Migration 00083 written, smoked, applied to dev and prod with
   ledger rows — early, so the hosted schema never trails the app
   (the 0.13.1 lesson).
3. Boxes into `freeStock`, the engine's three touches, `remaining`,
   trace; preview and TierTable hints (scenarios 1–3).
4. `BoxSelector`; transits by box end to end (scenarios 4, 5).
5. Trades by box (rule 3).
6. Pledge hand-over by box (scenario 6).
7. Changelog, full web suite, `tsc -b`.

## Decisions taken here (say so if any is wrong)

- The ladder (custody, wishlist, pledges, `minusClaims` between
  rungs) moves onto `freeOf` but never receives boxes: rule 1's
  "allocator never learns about boxes" applied to every rung.
- A boxed transit landing on an unboxed destination that already
  holds stock leaves a partially described, hence stale, holding.
- A by-quantity partial sell off a boxed transit cargo drops that
  cargo's boxes; trade rollback returns stock by quantity.
- `splitBoxes` ties: smallest excess, then fewest boxes staying;
  greedy fallback above the size guard.
- Transit start, completion and the location sell become server
  functions (one transaction each); the refinery-origin transit and
  the transit-source sell keep their client paths.
- `move_holding` (equip/locker) and `craft_item` are untouched; both
  leave boxes stale by 042's rule.

## v2 — partial boxes (2026-11-21)

Pure functions only; no migration, no RPC change, no new column.

- `boxes.ts`: `boxState(quantity, rows)` → `none | exact | partial |
  over`, `undescribedOf()`; `isStale` narrows to `over`. Every reader
  that filtered "stale" boxes out (the transit, trade and hand-over
  selectors, the org wishlist, the claims dialog, the tier-cell note)
  therefore keeps a partial holding's boxes with no change of its own.
- `freeOf.ts`: a partial holding splits its boxes by the existing
  primitive with the lock capped at the boxes' sum (rule 2: holds
  land on described boxes first); the remainder takes only the lock
  the boxes could not absorb and is free by quantity after that.
  `FreeSplit` gains `undescribed` and `undescribedFree` (partial only;
  absent otherwise, so every existing equality test holds).
- `lensExposure.ts`: `freeStock` hands the engine TWO rows for a
  partial holding — the boxed row (held = boxes' sum, the lock the
  boxes absorbed, the boxes) and an `undescribed` row by quantity.
  The engine is untouched: each row walks its existing path, the
  exposure lines aggregate by (subject, quality, unit) as before, the
  trace shows both rows.
- Display: the edit dialog's boxes panel says "+ M undescribed"
  (muted chip) and "over by M since <date>" (warn chip); the claims
  dialog lists "+ M undescribed" beside the boxes and "M by quantity
  (undescribed)" among what may leave; the tier-cell hover appends
  "+ M undescribed" to the boxes line.

Decision taken here: an `over` holding stays by quantity in every
reader (as v1's stale did) and its list stays visible — no heuristic
guesses which box a craft or a typed take changed.
