# 058 — plan

Web only, plus one migration. No desktop change: the events are
already sent (056).

## Facts checked before planning (prod, read-only, 2026-12-13)

- The sale line's `resourceGUID` is the Catalog's material uuid:
  `8cd317a3-…` resolves to "Stileron (Metal)", kind refined, in the
  current build. No mapping table is needed.
- The logbook holds 19 commodity trades since 2026-11-09, all sales;
  no purchase has been seen live yet (the buy side is built from the
  parser's fixture shape: `scu`, `unit_price_cscu`, `total`).
- A terminal's price does not depend on quality (owner, 2026-12-13),
  so the unit price cannot hint at it — no price rule.
- `game_place_codes.location_slug` ties a place code to a location.

## Design

### No reconciler — pending is derived, two small writes

Pending actions are **computed on read**, never stored:

    pending = commodity_trade events of the last 14 days
              − events a trade is tied to        (completed)
              − events in pending_dismissals     (dismissed)
              − events a manual trade matches    (bypassed)

The "bypassed" match is pure arithmetic over rows already loaded, so
nothing is written when a manual trade resolves a pending action —
there is no client-side sync loop to go wrong (the reconciler smell
this repo has been bitten by). The only writes are the two the player
makes: saving a trade, dismissing an action.

### Database — migration 00107

- `trades.logbook_event_id bigint null references logbook_events (id)
  on delete set null`, unique per event where not null (one trade per
  event). Set by the web when a pending action is completed. When the
  logbook is deleted or pruned the link goes null and the trade stays.
- `pending_dismissals (user_id, event_id → logbook_events on delete
  cascade, dismissed_at)`, PK (user_id, event_id). RLS: own rows,
  select/insert/delete for `authenticated`; the insert check also
  requires the event to be the caller's own (a lookup in
  `logbook_events`, never in the table itself). Explicit grants;
  nothing for `anon`.
- `logbook_clear()` needs no change: dismissals cascade with the
  events.
- `trades.traded_at` is already writable: a completed pending action
  stamps the event's time.

### Pure logic — `web/src/lib/pendingActions.ts`

- `PendingAction`: `{ eventId, at, direction, materialUuid, scu,
  total, unitPrice, shop, placeCode, locationUuid | null }`.
- `fromEvent(event, placeAt)`: reads the payload — sold: `boxes_total`
  and `total` (never the box list); bought: `scu`, `total`,
  `unit_price_cscu × 100`.
- `placeAt(events, at)`: the last `location` event with phase
  `arrived` at or before the trade, not followed by a `left` before
  it; code → `location_slug` → location uuid.
- `matches(action, trade)`: same direction, a line with the same
  material, quantity equal (to 0.01 SCU), `traded_at` within 24 h,
  line amount within 5 % of the total. `resolve(actions, trades)`
  assigns greedily, oldest first, each trade used once.
- `qualityHint(action, stock)` → `{ quality, why, candidates }`:
  stock within reach summed per quality; (1) one quality held → it,
  `why: 'only'`; (2) exactly one quality with quantity ≥ the sale →
  it, `why: 'covers'`; (3) else `quality: null`, `candidates` = the covering qualities
  first. Nothing within reach covers it → the same over all stock,
  flagged `elsewhere`. The dialog shows "suggested" beside a
  prefilled quality, with the reason as its tooltip.

### API — `web/src/lib/api/pendingActions.ts`

- `usePendingActions()`: commodity trades of 14 days, the location
  events around them, the user's trades of 15 days (with lines), the
  dismissals; returns the derived list. Query key under
  `['logbook', userId, 'pending']`, so deleting the logbook clears it;
  also invalidated by the trade mutations.
- `useDismissPendingAction()`, `useRestorePendingAction()`.
- `useRecordSell` / `useRecordBuy` accept an optional
  `{ logbookEventId, tradedAt }` and pass both to `insertTrade`.

### UI

- `components/PendingActionsChip/` — beside `LogbookChip` in the
  header: a count, rendered only when it is above zero; click opens a
  panel listing each action (sold/bought, material, SCU, total, place,
  when) with **Record…** and **Dismiss**. No toast, no auto-open.
- **Record…** opens the existing `TradeDialog` with a new optional
  `prefill` prop: mode, facility `commodity`, location, material,
  quantity, unit price, total, the quality hint, the event's time and
  id. Every field stays editable. The dialog needs the data the Trade
  page loads for it, so the chip mounts a launcher that loads it on
  demand (the pattern `TradeLauncher` already uses).
- A sale that cannot be drawn as recorded shows the three ways out in
  the dialog (record without drawing stock is the one new code path:
  a sell trade with no holding pick).
- Trade page: a one-line "N pending from the logbook" link above the
  log that opens the same panel; and a "Dismissed" disclosure inside
  the panel to restore one.

## Stage 2 — player trades

- **Migration 00108:** `trades.peer_ign text not null default ''`,
  capped at 80 characters like `peer_handle`. Nothing else: the IGN is
  written by the same follow-up update that ties a trade to its event.
- **Logic:** `PendingAction` gains `kind: 'commodity' | 'player'` and
  `counterparty`; material, SCU and unit price become nullable.
  `fromEvent` reads `transfer` (received → sell, sent → buy).
  `matches` for a player action: facility `uex` or `discord`, same
  direction, within 24 h, the sum of the trade's line amounts within
  5 % of the transfer.
- **Grouping:** `groupTransfers` chains player actions by
  counterparty and direction with gaps of at most 15 minutes into one
  action (`eventIds`, summed `total`, the first transfer's time). A
  group is settled when ANY of its events is tied to a trade or
  dismissed — the saved trade is tied to the first event only, so
  nothing but the grouping rule has to be stored.
- **API:** the source query reads both kinds; `FromLogbook` carries
  `peerIgn`; `useTrades` selects it.
- **Dialog:** a player prefill opens on UEX with the place set, shows
  the note, and puts the amount on the first line that gets a
  quantity (through the existing `prefillPrice`); at save an empty
  UEX handle becomes the IGN.
- **Panel:** "Received 5,000,000 aUEC from <IGN>" with **Record
  sale…** / **Not a trade** (sent: **Record purchase…**).
- **Trade log:** the IGN beside the handle when it differs.

## Risks

- **`TradeDialog` is 1 170 lines** and stateful; the prefill is the
  largest piece of work and the likeliest to regress the manual flow.
  Mitigation: prefill only seeds initial state, behind one prop; the
  existing dialog tests must stay green untouched.
- **Purchases are unproven live.** Built to the fixture; the first
  real purchase is the test.
- **Partial boxes** (spec, known limits): quantity stays editable.

## Verification

Unit tests for the pure logic (fromEvent, placeAt, matches/resolve,
qualityHint); component tests for the chip and panel; a dialog test
for the prefill; database tests for the migration (RLS as
`authenticated`, not as owner; anon gets nothing; the unique link;
cascade and set-null). Migration applied to dev and prod when written,
with its `_migrations` row. Then the owner's live check: the next
commodity sale appears as a pending action and records in two clicks.
