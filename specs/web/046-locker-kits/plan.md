# 046 — Plan

Web + migration 00091. The server keeps doing the atomic moves; the
client keeps doing the thinking (the fleet idiom: ports and points are
versioned game data the SQL side has no business re-deriving).

## Data (migration `00091_locker_kits_v2.sql`)

1. **Stowed rows are keyed by point.** Grammar for a kit with a
   location: body roots stay `torso`, `backpack`…; gear becomes the
   character point name (`wep_stocked_2`, `wep_sidearm`,
   `gadget_attach_1`, `utility_attach_1`…); a rail is
   `<point>/<rail ordinal>`. The WORN kit keeps 035's
   `root/ordinal[/rail]` grammar — it renders under providing pieces.
   Existing stowed rows are converted in place: `root/ord` → the
   port name of (the kit's root item, ord) from `item_ports` at the
   newest game version carrying that item; rails follow. A row that
   cannot map (no root in the kit, no ports) is deleted with a
   notice. Prod today: one kit, five such rows (`backpack/0`,
   `backpack/0/1..3`, `backpack/1`), all mappable.
2. **`locker_slots.from_stash boolean not null default false`** —
   backfilled `holding_id is not null`. A stowed row whose unit is
   gone keeps `from_stash = true` with `holding_id = null` ("away");
   a loose pick has `false`. The two are indistinguishable without it.
3. **The consumed-holding trigger releases, no longer deletes, stowed
   rows.** `empty_ports_of_holding`: fleet ports empty (unchanged);
   WORN rows delete (unchanged); rows of located kits set
   `holding_id = null`.
4. **`stow_worn(uuid)` and `equip_kit(uuid)` are dropped** (signature
   change ⇒ drop first, never overload — craft_item 2026-08-27) and
   replaced:
   - `stow_worn(p_kit_id uuid, p_rows jsonb) returns jsonb` —
     `[{worn_key, kit_key}]`. Per row: the worn row must exist; a
     linked unit moves (1) to the kit's location; the kit row is
     **upserted** by `(kit_id, kit_key)` with item, quality, new
     link, `from_stash`; the worn row goes. The kit need not be
     empty any more. Receipt `{stowed}`.
   - `equip_kit(p_kit_id uuid, p_steps jsonb) returns jsonb` —
     ordered steps the client planned: `{op:'strip', key}` (worn row
     + children go; a linked unit lands loose at the kit's
     location), `{op:'rehome', from, to}` (worn row and children
     re-keyed; two-phase via a `~` prefix so swaps cannot collide),
     `{op:'dress', worn_key, kit_key, holding_id|null}` (the kit row
     must exist; a given holding must sit at the kit's location,
     match item and quality, and have a unit free of fleet + worn
     claims; one unit moves onto the worn kit id; worn row inserted
     with `from_stash` = kit row's). Receipt `{stripped, rehomed,
     dressed}`. Kit rows are never touched by an equip — the recipe
     stays; the trigger marks consumed units away.
5. Grants as 00058; `_migrations` rows on dev and prod; a rolled-back
   DO-block smoke on hosted dev (stow part, equip part, swap with a
   shared unit, trigger release).

## Web — `web/src/lib/kits.ts` (new, pure) + `locker.ts` refactor

- `pointTargets(bodyRows, itemsByUuid, itemPortsByItem): Map<point,
  wornKey>` — extracted from `lockerView`'s byPointName/shownMounts
  pass (lockerView calls it; behaviour unchanged, tests prove it).
- `pointOf(wornKey, bodyRows, itemPortsByItem): point | null`.
- `pointLabel(point)`: `wep_stocked_*` → "Weapon", `wep_sidearm` →
  "Sidearm", `gadget_attach_*` → "Gadget", `utility_attach_*` →
  "Utility" (the page's loadout names, for the contents panel).
- `stowRows(views, picked: Set<wornKey>, bodyRows, itemPortsByItem):
  {wornKey, kitKey}[]` — rails ride with a picked gun; a picked root
  does not drag its mounts' gear (point-based, it re-homes).
- `equipPlan(input): { steps, missing, kept }` with
  `input = { kitRows, kitLocation, wornRows, holdings, claimed:
  Map<holdingId, count> (fleet + WORN links only), itemsByUuid,
  itemPortsByItem }`:
  1. resulting body = worn roots overridden by kit roots whose unit
     resolves (or is loose); an unresolvable kit root → `missing`
     ("not here"), the worn root stays.
  2. `targets = pointTargets(resulting body)`.
  3. kit gear rows → target key by point; none → `missing` ("no
     point on this body"). Target occupant same item + quality →
     `kept` (no-op; rails left as worn). Otherwise the occupant is
     stripped (its rails with it) and the kit row dressed; its rails
     dressed under the new key.
  4. unit resolution: the kit row's own link if it still sits at the
     location with a free unit; else any holding there with the item
     and quality (`null` quality matches `null`) and a free unit;
     else `missing` ("not here"). A loose kit row dresses loose.
  5. worn gear the kit does not displace: key still a target value →
     untouched; else its point (via the OLD body) resolves to a new
     target → `rehome`; else stripped and reported ("no point").
  6. step order emitted: strips of gear, rehomes, strips of roots,
     dresses (roots first, then gear, then rails) — strip deletes by
     prefix, so children are moved out before their root goes.
- `kitMembership(kits, slots): Map<holdingId, kitName[]>` — located
  kits only, for the Stash reminder.

## Web — API (`lib/api/locker.ts`)

- `useStowWorn` takes `{ kitId, rows }`; `useEquipKit` takes
  `{ kitId, steps }` and returns the receipt. Both on channel `equip`,
  both invalidate kits + slots + holdings.

## Web — UI

- **Stow checklist**: `StowKitDialog` grows a checklist of the worn
  pieces (Armor / Weapons / Utility as on the page; rails shown
  under their gun, not tickable; all ticked). Used for "Stow worn as
  a new kit…" (name + location + list) and for a new **"Stow worn
  here…"** on every located kit (list only; upsert).
- **Contents panel** (`KitContentsDialog`): opened by the piece
  count on the card. Lines grouped Armor / Weapons / Utility by
  `pointLabel`, rails indented under their gun; each line the photo,
  name, `q`, source, and for stash rows *here* / *away*. Read-only.
- **Card meta**: "Lorville · 11 pieces · 2 away".
- **Equip**: runs `equipPlan`, sends steps, then shows a warning
  line under the Kits title listing what did not go by plan
  ("P8-SC SMG q979 not at Lorville · Weapon 3: no point on this
  body"), dismissable. The worn outfit still takes the kit's name.
- **Stash reminder**: the place cell and the by-location dialog
  append a muted "· FPS kit" (every kit listing that unit). Not a
  facet value.
- Changelog **0.17.0** "Kits, second pass"; `docs/changelog-0.17.0.md`.

## Tests

- `tests/lib/kits.test.ts`: pointTargets parity with lockerView;
  stowRows (gun drags rails, root does not drag gear); equipPlan —
  the P6 survives FPS→industrial (kept), a torso swap re-homes the
  P8, a smaller backpack reports "no point", a unit at another
  place reports "not here", a loose kit row dresses loose, claimed
  units (fleet/worn) are not drawn, step ordering.
- `tests/lib/locker.test.ts` unchanged (lockerView parity).
- `tests/pages/LockerPage.test.tsx`: card meta + contents opens.
- Migration smoke on hosted dev, rolled back.
