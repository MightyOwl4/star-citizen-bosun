# 035 — plan (as built)

The full pre-implementation plan (design trade-offs, risks) lived in
the planning session; this records the shape that shipped.

- **T01 sync**: `CATALOG_ITEM_TYPES` + the 9 FPS gear types; `Gadget`
  taxonomy bucket; `sync:catalog-items` in-place retrofit
  (`mergeCatalogItemsInPlace`) — prod v19 +1,859 items, item_ports
  6,845 → 16,362.
- **T02 migration 00058**: `locker_kits` (worn = location null,
  partial unique) + `locker_slots` (item NOT NULL, PK kit+slot_key);
  own-rows RLS; 00056 trigger widened to DELETE locker rows;
  `stow_worn` / `equip_kit` (SECURITY INVOKER, call move_holding, the
  loops ride cursor insensitivity past the trigger's mid-swap
  deletes). SQL tests in `tools/data-sync/tests/locker.test.ts` incl.
  the strip-merge case.
- **T03/T04 model**: `loadout.ts` gains `Slot.subTypes` (slotAccepts
  honors it), `linksByHolding` over `{holding_id}[]`, `placeId`
  wording. `lib/locker.ts`: `BODY_SLOTS`, `gearPortRule` (the
  whitelist table), `backpackGate`, `lockerView` (roots → mounts →
  rails, keys `torso` / `torso/14` / `torso/2/1`), `portHolderUuids`.
- **T05 api**: `lib/api/locker.ts` + `queryKeys.locker.{kits,slots}`;
  `moveHolding` lifted to `holdingsMutations.ts`; `ensureWornKit`
  (23505 retry); equip/unequip mirror fleet minus stock, children
  dropped on both paths; kit RPCs via `withChannel('equip')`.
- **T06/T07 shared UI + guards**: EquipDialog/UnequipDialog
  generalized by props (placeId, aboardLabel, noun, tip, guide
  texts); `buildPlaceNames(…, wornKitId)` → kind `'worn'`, StashPage
  invariant effect gates on the locker query (BOSUN-4 lesson),
  `equippedOn` covers kits, ShipPage unions fleet+locker links.
- **T08/T09 page**: `LockerPage` (worn panel with page-side slot
  labels — SlotRow names nothing on leaves — and the kits rail),
  `StowKitDialog`, route + nav + `loadoutLinkBroken` reuse on worn
  rows.
- **T10**: Home card real, changelog 0.7.0, these docs.

Left open, deliberately: fleet's own change-over-linked-children gap
(locker blocks both directions; fleet only blocks unequip) — a small
fleet follow-up. Kit share links would reuse 027e's snapshot pattern.
