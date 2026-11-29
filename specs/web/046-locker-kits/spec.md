# 046 — Locker kits, second pass: see, share, swap in part

**Status**: implemented 2026-11-29 (dev, 0.17.0; migration 00091 live on dev + prod) · **Scope**: web + one
migration · builds on 035 (Locker) and 00090 (worn gear through a
patch roll). Raised by the user after two months of real use.

## What & why

035 shipped kits as *whole outfits*: stowing takes everything worn,
equipping strips everything worn, and a stowed kit *owns* its units —
a unit linked by any kit is withheld from every other slot. Real play
broke that in four places (user, 2026-11-29):

1. **A stowed kit is a sealed box.** After "Stow worn as a new kit"
   the card says "Lorville · 11 pieces" and nothing else. There is no
   way to see what is inside without equipping it.
2. **The grain is the whole body.** The user wears the same undersuit
   (Stoneskin) under every outfit; today it must ride into every kit
   and come back out again.
3. **One gun, two jobs.** Patches have left a single crafted P6. FPS
   wants P6 + P8 + med gun; industrial wants P6 + tractor + Coda. The
   moment the P6 is stowed in one kit it is unequippable anywhere
   else — the double-equip guard treats a stowed kit's link as a
   claim. Swapping a *whole* kit should still swap the whole kit; the
   P6 should simply be in both.
4. **The stash does not say which kit a unit belongs to.** A part
   aboard a ship reads "aboard Prospector"; a kit's unit just reads
   "Lorville".

## Decisions (clarified with the user 2026-11-29)

### A kit is a list of gear, not a box of units

- A kit row names **an item at a quality on an attachment point**;
  the link to a stash unit is a *preference*, not a claim. Several
  stowed kits may list the same unit. Only the **worn** loadout and
  **fleet** ports claim units (the double-equip guard counts those
  two).
- When a linked unit leaves the kit's location by any road (worn by
  hand, worn by another kit, moved, sold, lost, a patch roll), the
  kit row **keeps the item and quality and releases the link**; the
  preview shows it as *away*. Today the row is deleted outright when
  its holding is fully consumed (00058 trigger) — that deletion stays
  for *worn* rows only.
- Equipping a kit row **draws a free unit of that item and quality at
  the kit's location**, the preferred unit first. None free → the row
  is **skipped and said so**; the slot stays as it was. Never dressed
  loose to look complete.

### Gear is remembered by attachment point, not by the piece that offers it

- 035 keys a worn gun as `torso/2` — port ordinal 2 of the torso worn
  at the time. A kit without that torso cannot place the gun; the
  worn view silently drops a row whose port is gone.
- A stowed kit remembers gear by the **character-level point name**
  (`wep_stocked_2`, `wep_sidearm`, `gadget_attach_1`…) and a rail by
  its gun's rail ordinal. On equip, each point resolves to the worn
  piece that offers it, exactly as the worn view already picks "the
  outermost provider" — so a weapons-only kit dresses over any armor
  that has the points, and a torso swap re-homes the guns the old
  torso carried.

### Stow in part

- "Stow worn as a new kit…" and "Stow worn here" open a **checklist
  of the worn pieces** (grouped as on the page: Armor, Weapons,
  Utility), everything ticked by default. Unticked pieces stay worn.
- A gun's rails follow the gun; a piece's ticks do not force its
  mounts' gear (point-based: the gear simply re-homes).
- The kit's name and location are picked as today.

### Equip in part — the worn body is the canvas, the kit paints on it

- Equipping a kit touches **only the points the kit names**. Worn
  gear on other points stays on. A worn piece displaced from a point
  the kit claims goes **loose to the kit's location** (as today). A
  kit row whose unit is *already worn on that point* is a no-op — the
  P6 stays in hand across the FPS→industrial swap.
- Armor displaced by the kit's armor hands its gear over: the gear
  **re-homes** to the incoming piece's same-named point (user: both
  readings have their scenario; re-home first, usage will tell).
  Points the new body no longer offers (a smaller backpack) are
  reported, their gear goes loose.
- "Equip" keeps meaning *put this on*; nothing new to learn. The kit
  header still survives empty-handed after an equip for a symmetric
  re-stow — but note that with partial kits "empty" becomes rarer:
  the kit's rows stay (they are the recipe), what changes is whether
  their units are *here*.

### See inside

- The kit card's piece count opens a **contents panel**: the same
  Armor / Weapons / Utility grouping as the worn panel, each line the
  item, its quality, source (stash / loose), and for stash units
  **where the unit is now** — *here* (at the kit's location), *worn*,
  or *away at <place>* — with photos as on the page. Read-only; "edit
  a stored kit in place" stays a v2 item (035).

### The stash says *kit*

- A unit a stowed kit lists shows its membership on the Stash row as
  a **quiet reminder beside the place** ("Lorville · FPS kit" in
  muted text, every kit that lists it). Not a facet value — a
  reminder, not a filter (user).

## Out of scope

- Editing a stored kit in place, kit share links, hardsuit ports
  (035 v2 list) — unchanged.
- Consumables, magazines, grenades — still unmanaged.

### Kits are a shortcut, not a ledger (user, 2026-11-29)

A kit is **best effort against its explicit list**. Bosun does not
chase integrity for it: a hand-unequipped unit is not re-linked to
the kits that list it, nothing is reserved, nothing is reconciled.
Equipping finds what it can at the location and **warns about what
did not go by plan** (missing units, points the body no longer
offers). The preference link exists only so the *same* unit is taken
when several match; it is released when the unit leaves and never
re-established except by a stow.

## Clarifications (folded)

1. Missing unit on equip → skip and say so.
2. Displaced armor's gear → re-homes to the incoming piece's points.
3. Stash membership → a quiet reminder beside the place, not a facet.
4. Hand-unequip to the kit's location → no re-link; kits stay best
   effort.
