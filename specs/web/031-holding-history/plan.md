# 031 — Item history · declare lost: plan

## Data (migration 00057)

- `holding_changes` + `channel text not null default 'edited'` (check
  against the closed list), `ref_kind text` (`trade` | `transit` |
  `craft`), `ref_id bigint`, `note text`. Partial index
  `(user_id, item_uuid, changed_at desc) where item_uuid is not null`
  for the tab.
- **How the trigger learns the channel** (`log_holding_change`, SECDEF):
  read `current_setting('bosun.channel', true)` (+ `bosun.ref_kind`,
  `bosun.ref_id`, `bosun.note`) — transaction-local GUCs; fall back to
  the request headers `x-bosun-channel` / `x-bosun-ref-kind` /
  `x-bosun-ref-id` / `x-bosun-note` via
  `current_setting('request.headers', true)::json` for client-side
  writes; else `edited`. Values are validated against the closed list;
  a bad value degrades to `edited`, never fails the write.
- RPCs set the GUC first thing: `perform set_config('bosun.channel',
  'craft', true)` — `craft_item` (`craft`, ref = the craft_log row,
  inserted before the holdings write), `undo_craft` (`uncraft`, same
  ref), `move_holding` (`equip` — its only caller is Fleet),
  `roll_patch` (`patch`), `set_holding` (`edited`), `upsert_holding`
  (`added`). Signatures unchanged → plain `create or replace`, no
  overload risk (see the craft_item lesson).
- New RPCs, SECURITY INVOKER with owner checks:
  `write_off_holding(p_id bigint, p_quantity numeric, p_note text)` —
  qty ≤ held, decrement / delete under channel `lost` + note;
  `write_off_ship(p_ship_id uuid, p_note text)` — every holding at
  `location_uuid = ship` linked from `fleet_loadout` is deleted under
  `lost`; the 00056 trigger empties the ports.
- rls-audit: `write_off_holding`, `write_off_ship` join the
  authenticated-only function list.

## Web

- `lib/api/channel.ts`: `withChannel(builder, channel, ref?, note?)` →
  postgrest `.setHeader('x-bosun-channel', …)` etc. Applied in
  `trade.ts` (sell decrement / buy insert: `trade`, ref = trade id),
  `logistics.ts` (load / deliver / lost: `transit`, ref = transit id),
  `materials.ts` bulk add (`added`) and delete (`deleted`, note
  optional).
- `lib/api/history.ts`: `useItemHistory(userId, {item?, channel?,
  limit})` over `holding_changes` (own rows via RLS; `fetchAllPages`,
  order `changed_at desc, id desc`), `useWriteOff`, `useWriteOffShip`.
- `lib/history.ts` (pure): `historyRows(changes, items, locationNames)`
  → view rows (Δ = after − before with sign; ship name for ship
  locations via `buildLocationNames`); `CHANNELS` labels.
- `pages/HistoryView.tsx` under the Storage strip (`/storage/history`);
  filters live in the query string (`?item=<uuid>&channel=lost`).
- `EditHoldingsDialog`: `onLost` (items only) → `LostDialog` (qty +
  note + confirm). `ShipPage`: "Declare lost…" → `LostShipDialog`
  listing the parts about to be written off.
- Stash row: "History" link (pencil menu or a small clock icon).

## Tests

- SQL (`tools/data-sync/tests/holdings.test.ts`): trigger stamps the
  channel from GUC, from header, default; write-off decrements + logs
  `lost` with note; ship write-off empties ports.
- web: `tests/lib/history.test.ts` (rows, Δ, ship naming),
  `HistoryView` smoke with filters, `EditHoldingsDialog` lost path,
  rls-audit.

## Order

1. Migration 00057 → prod + dev. 2. Channel headers on every client
write. 3. History tab + pure lib. 4. Lost dialogs (holding, ship).
5. Tests, changelog, smoke.
