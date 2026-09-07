# 035 — Locker: the FPS-gear twin of Fleet

**Status**: implemented 2026-09-06 · **Scope**: web + migration 00058
(applied to prod same day) · builds on 034 (gear ports) and the 027
loadout machinery. Decided with the user 2026-09-06.

## What & why

Star Citizen gives personal gear the same designated-slot treatment
ships get (034 banked the data). The Locker manages it: one **worn
loadout** — what the character carries now — and **named kits stored
at storage locations**, equipped as one. Bosun-flavored name: the
ship's locker where gear hangs.

## Decisions

- **Name**: Locker (route `/locker`, nav after Fleet, ledger accent).
- **Worn = a distinguished kit row** (`locker_kits.location_uuid IS
  NULL`, one per user) whose id doubles as a holdings location — the
  ships-as-locations trick, so `move_holding`, place labels ("worn"),
  the Stash place facet and History all work unchanged.
- **Stash-tied**: equipping draws a stash unit and links it
  (fleet_loadout's idiom); loose catalog picks allowed. Double-equip
  guarding counts links across fleet AND locker.
- **Six flat body roots**: helmet, undersuit, torso, arms, legs,
  backpack. The backpack slot is size-gated by the equipped torso's
  own `Char_Armor_Backpack` port (Light/Medium/Heavy → ≤1/2/3) at
  view time — not keyed to the torso port (per-item ordinals would
  orphan rows on a torso swap).
- **Consumable-class slots are not managed** (user: "we don't care to
  manage them"): magazine and grenade attach points, FPS_Consumable
  loops, helmet internals (FPS_Radar / Display / Char_Flair /
  Char_Clothing_Hat), AttachedPart. Hardsuit undersuits' own
  `Char_Armor_*` ports are v2.
- **Port names are character-level points** (user smoke, 2026-09-07):
  backpack, torso and undersuit all OFFER `wep_stocked_2/3` and
  `gadget_attach_1`; legs and undersuit both offer `wep_sidearm` and
  the utility loops. One name = one slot: an occupied point silences
  its empty twins, an all-empty group renders only the outermost
  piece's slot (backpack > torso > arms > legs > undersuit > helmet) —
  never four big-weapon slots from torso + backpack.
- **Weapon rails in v1**: a stowed gun opens IronSight ("optics"),
  Barrel, BottomAttachment ("underbarrel", also takes Utility items);
  the magazine rail stays ignored. Rail slots match item sub_type,
  not just type.
- **No empty rows**: gear has no stock part, so no row = empty slot;
  a deleted backing holding DELETES its locker rows (00056 trigger
  widened).
- **Kit swaps are SQL functions** (`stow_worn`, `equip_kit`) — a
  dozen holding moves must not half-fail. Equipping a kit strips worn
  gear LOOSE to the kit's location; the kit header survives empty for
  a symmetric re-stow. v1 does not edit a stored kit's slots — edit
  worn, then stow.

## Vocabulary (prod-pinned 2026-09-06)

Gun slots: `WeaponPersonal` ports sub Small ("sidearm", size 1) /
Medium (2–4, 2–5) / Large; guns' item sub_type IS the size class, so
gun slots take subTypes Small|Medium|Large and knives (`sub 'Knife'`)
stay out. Rails: port_type `WeaponAttachment`, sub IronSight (≤3) /
Barrel (exact) / BottomAttachment (≤2). Gadgets: port_type `Gadget`
or `WeaponPersonal`+sub `Gadget`; items type `Gadget`. The catalog
pass gained the 9 FPS types (T01) — before it, the item catalog held
36 magazines and zero sights/gadgets/knives and half the armor.
