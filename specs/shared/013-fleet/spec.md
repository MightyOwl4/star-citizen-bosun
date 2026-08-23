# Feature 013 — Fleet (stage 1: registry + equipment aboard)

**Scope:** shared (data-sync + web) · **Status:** implemented (stage 1) ·
**Created:** 2026-07-21

## Why

Items (012) closed the crafted/looted blind spot, but items don't only
sit in warehouses: ship components get equipped to ships, FPS gear to
the character. That is an architectural fork from Materials — a ship is
a *user-owned entity* that holds equipment, not a game location. Without
ships as first-class entities, "where is my q950 quantum drive?" has no
answer, and the future loadout planner (simplified erkul, wired into
the whole loop) has no foundation.

Stage 1 builds that foundation: the game's vehicle data in the catalog,
a personal fleet registry, and ships as places where item entries can
live. The erkul-like loadout/stat planner is a later stage.

## Ubiquitous language

- **Fleet** — the player's owned ships. Nav/route term.
- **Ship** — one fleet entry: a catalog vehicle plus the player's
  custom name. Identified by its own uuid, which doubles as a storage
  key for item entries ("equipment aboard").
- **Vehicle** — the catalog side: the game's ship/vehicle model with
  its stats. (Catalog = game's things, Fleet = yours — same rule as
  Materials/Items.)
- **Equipment aboard** — item entries located on a ship.

## Architectural ground

`holdings.location_uuid` deliberately carries no FK into the catalog
(002). A ship's uuid slots into that column unchanged: trades, crafts,
the audit log, and the Items views keep working; only name resolution
learns to consult the fleet. This is why fleet must precede any
ship-storage work — the registry provides the identity space.

## Functional requirements

### FR-1 Vehicle catalog data (sync)
- The data-sync pulls the full vehicles dataset (~295) from the SC Wiki
  API into the versioned snapshot, same immutability rules as items:
  identity (name, slug, manufacturer), classification (role, career,
  size, production status), core stats (crew, cargo, health, shield,
  speeds, mass), insurance figures (claim time, expedite time/cost),
  and an image.
- Ports (hardpoints) are captured too — name, type, size range,
  default equipped item — because the wiki's `equipped_item_uuid`
  matches our items catalog and the loadout stage will join on it.
  Stage 1 stores them; no UI consumes them yet.

### FR-2 Fleet registry
- New top-level page **Fleet**: the player's ships as cards — vehicle
  image, model + manufacturer, custom name (editable inline), key
  stats, insurance claim/expedite figures, and the equipment aboard.
- Add ship: pick a vehicle (flight-ready first), optional custom name.
  Duplicates allowed (two Cutlasses is a normal fleet).
- Remove ship: allowed anytime; if equipment is aboard, warn that the
  entries will point at a gone ship (they are NOT deleted — user data
  outlives registry edits; such entries render as "(unknown ship)").

### FR-3 Ships hold equipment, not cargo
- A ship is offered as a "where" **only in the Items context** (the
  add-item dialog; craft output stays at real fabricator locations).
  Materials dialogs, transits, and trade pickers do NOT offer ships —
  logistics stays loose by design: players overload ships with loose
  cargo, rent, borrow, steal; formalizing that is hassle, not help.
- Items views resolve ship locations by the ship's display name;
  the Fleet card lists its equipment aboard (name, quality, count).

### FR-4 Insurance nudge (vague by design)
- When the add-item dialog targets a ship, it shows a passive reminder
  that changing equipped components interacts with insurance (claims
  restore stock loadout), quoting the vehicle's claim/expedite figures.
- No tracking, no state, no per-component insurance bookkeeping.

## Out of scope (this feature)

- Loadout slots, equip/unequip semantics, hardpoint validation, stat
  rollups (the erkul-like stage — ports data is banked for it).
- Wiring transits/trade to fleet ships (explicitly rejected: renting,
  borrowing, and friends' ships make formalization a hassle).
- Materials/cargo aboard ships.
- Ship-move/equip flows between locations (iteration candidate).

## Resolved clarifications (2026-07-21)

1. Vehicle data: pull everything from the start — base + components
   (ports) + stats — not a minimal slice.
2. Ships store equipment (ship components) only; logistics stays loose.
3. Insurance: a vague reminder when a component changes hands toward a
   ship; no tracking.
4. Transits stay free-text; fleet is never required for hauling.
