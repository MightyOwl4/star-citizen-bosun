# 007 — plan

## Schema (supabase/migrations/00019_logistics_transits.sql)

Two tables, mirroring the holdings/yields shapes so merges are plain:

```
transits
  id             bigint identity PK
  user_id        uuid FK users cascade
  means          text check in ('personal','ship')
  carrier        text not null default ''      -- free text "where"
  origin_uuid    uuid not null                 -- storage location
  destination_uuid uuid not null               -- storage location
  status         text check in ('in_transit','completed','lost')
                 default 'in_transit'
  started_at     timestamptz default now()
  ended_at       timestamptz null              -- set on complete/lose

transit_cargo
  id             bigint identity PK
  transit_id     bigint FK transits cascade
  material_uuid / item_uuid / quality / quantity / unit /
  recorded_build — exactly the holdings column semantics + checks
  unique (transit_id, material_uuid, item_uuid, quality)
    nulls not distinct
```

No FK into the versioned catalog (same reason as holdings). RLS in the
post-00016 style: `own rows` keyed on `(select auth.uid())` for
transits, `exists` against the parent for cargo; grants to
`authenticated` only — anon gets nothing. The RLS audit whitelist
(tools/data-sync/tests/rls-audit.test.ts AUTH_WRITE) gains both tables.

## Web

- **Types** (`types/materials.ts`): `TransitRow`, `TransitCargoRow`.
- **Query keys**: `queryKeys.transits(userId)`.
- **Hooks** (`lib/api/logistics.ts`):
  - `useTransits()` — all transits + cargo, started_at desc; UI splits
    active vs closed.
  - `useCreateTransit({means, carrier, originUuid, destinationUuid,
    picks})` — picks = holdings rows + take-quantity; validates
    0 < take ≤ held; inserts transit + cargo, decrements holdings
    (delete at zero).
  - `useCompleteTransit(transit)` — merge each cargo row into holdings
    at destination (read-merge-write like useTransferOrder), then
    status='completed', ended_at.
  - `useLoseTransit(transitId)` — status='lost', ended_at. Nothing
    else touched.
  - `useTransferOrderToTransit({order, means, carrier,
    destinationUuid, recordedBuild})` in `lib/api/refinery.ts` —
    transit with origin=order.location_uuid, cargo from yields
    (cSCU÷100, unit 'scu'), order → 'transferred'.
- **Routing** (`App.tsx`): `/materials` → Navigate
  `/materials/holdings`; `/materials/:tab` → MaterialsPage. (The old
  `/inventory` redirect chains through — fine.)
- **MaterialsPage**: tab bar (NavLink, Settings-style) → Holdings tab
  = today's content unchanged; Logistics tab = `LogisticsView`.
- **LogisticsView** (`pages/LogisticsView.tsx`): active-transit grid
  (started, transport, origin→destination, cargo chips, Complete /
  Discard-with-confirm) + muted closed list + "+ New transit" button.
- **NewTransitDialog** (`pages/NewTransitDialog.tsx`): means segment,
  carrier text, origin picker (storage locations, chip like bulk-add),
  destination picker, then the holdings at the picked origin listed
  with take-quantity inputs (blank = leave). Submit enabled when at
  least one valid pick and origin ≠ nothing picked wrongly.
- **RefineryOrdersPanel**: the Transfer flow gains a destination-kind
  toggle: "to storage" (today's flow) | "to transit" (asks means +
  carrier + destination → useTransferOrderToTransit).
- **Pure helpers** (`lib/logistics.ts`): pick validation + holdings
  decrement plan + yield→cargo conversion, unit-tested without mocks.

## Tests

- `web/tests/lib/logistics.test.ts` — pure helpers: validation
  boundaries, decrement plan (partial take vs full take deletes),
  yield conversion ÷100.
- `web/tests/lib/api/logistics.test.ts` — hooks with mocked supabase
  (pattern of materials.test.ts): create decrements holdings, complete
  merges + closes, lose only flips status.
- `tools/data-sync/tests/rls-audit.test.ts` — AUTH_WRITE + two tables
  (the migration chain picks 00019 up automatically).
- Component smoke: LogisticsView renders a transit row.

## Apply order

1. Migration → local compose DB (`npm run migrate` in tools/) →
   tools tests green (incl. updated audit).
2. Web implementation → web tests green.
3. Migration → hosted (DATABASE_URL from .env.hosted) so the live app
   sees the tables.
