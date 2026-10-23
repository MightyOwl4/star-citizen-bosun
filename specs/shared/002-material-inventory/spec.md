# Feature Specification: Material Inventory Core

**Feature folder**: `specs/shared/002-material-inventory`

**Created**: 2026-07-18

**Status**: Draft — awaiting clarification

**Input**: Vision keystone #9: "the material inventory — most available
now are intended for the mining-trading loop, crafting is new. We need
both." The player's answer to "what do I have, and where?" — the ground
truth that the crafting wishlist (003) diffs against. Builds on 001:
locations vocabulary, material catalog (raw↔refined), items, versions.

## User Scenarios & Testing

### User Story 1 - Record and see what I have, where (Priority: P1)

A player records their holdings manually: "12.5 SCU Agricium (Metal) at
Port Tressler", "7 Hadanite at Lorville", "0.8 SCU Quantanium (Ore) in
my Mole". They browse holdings grouped by location or by material, see
totals across locations, and edit or remove entries as stock changes.

**Why this priority**: This IS the inventory. Everything else decorates
it.

**Acceptance Scenarios**:

1. **Given** an empty inventory, **When** the player adds a holding
   (material or countable item + quantity + location), **Then** it
   appears under that location and in the material's total.
2. **Given** holdings at several locations, **When** viewing by
   material, **Then** per-location breakdown and the grand total are
   shown with correct units (SCU vs count).
3. **Given** a holding, **When** the player edits its quantity or
   deletes it, **Then** views update immediately and consistently.

---

### User Story 2 - Serve the crafting loop (Priority: P2)

The inventory answers crafting questions: for any recipe, how much of
each ingredient do I have (across all locations or at a chosen
location), and how much is missing. Raw and refined forms are treated
knowledgeably: raw ore is visible as "refinable toward X" but does not
silently count as the refined material.

**Why this priority**: This is the "crafting is new" gap existing tools
don't cover, and the contract the wishlist (003) consumes.

**Acceptance Scenarios**:

1. **Given** holdings of Agricium (Metal) and a recipe needing 0.36 SCU
   Agricium, **When** the player views the recipe, **Then** have/need
   is shown from inventory.
2. **Given** only raw Agricium (Ore) in stock, **Then** the refined
   requirement shows as missing, with the raw holding surfaced as
   refinable toward it.

---

### User Story 3 - Serve the mining-trading loop (Priority: P3)

The classic loop stays first-class: raw ore holdings by location,
quantities in SCU, ready to become the ore-pipeline states
(mined → refining → stored → in transit) in a later feature without
remodeling.

**Acceptance Scenarios**:

1. **Given** raw-ore holdings, **When** filtering the inventory to raw
   resources, **Then** the mining view shows them per location with
   tiers.

---

### Edge Cases

- Material/item/location referenced by a holding disappears in a later
  game version — the holding must keep displaying (via the version the
  entry was recorded against), flagged as legacy.
- The same material at the same location entered twice — merged iff
  quality also matches (resolved 2026-07-18: merge key is the full
  material+location+quality triple).
- Quantity edited to zero — removed or kept as explicit zero?
- A location the player uses that the catalog lacks (player outposts?) —
  free-text fallback or strict catalog-only?

## Requirements

### Functional Requirements

- **FR-001**: Players MUST be able to create/edit/delete holdings:
  (material OR countable item) + quantity + location, with units
  enforced (SCU for materials, count for items).
- **FR-002**: Views MUST include: by-location, by-material (with
  per-location breakdown + totals), and kind filters (raw / refined /
  items). 
- **FR-003**: Inventory MUST expose a have/need lookup for recipe
  ingredients (contract consumed by 003), scoped to all locations or
  one location.
- **FR-004**: Raw and refined forms MUST NOT be conflated; the raw form
  is surfaced as refinable toward its refined counterpart
  (via 001's refines_to link).
- **FR-005** (clarified 2026-07-18): Holdings are **strict
  catalog-only** — materials, items, and locations must reference
  synced 001 records. Catalog gaps are sync bugs, not data-entry
  workarounds.
- **FR-006**: Holdings MUST survive game patches (reference records of
  the version they were recorded against; display flags legacy entries).
- **FR-007** (clarified 2026-07-18): Inventory data is per-user: a
  minimal `users` table exists now (id + display handle only), one user
  seeded, and the app mocks that user as the authenticated session.
  Real authentication is a separate future feature and will be
  **OAuth-only — Google, Discord, possibly RSI (no public OAuth; likely
  handle-verification instead); direct email registration is explicitly
  rejected.** Until then, RLS on user tables is permissive dev-mode and
  is flagged for lockdown in the auth feature.
- **FR-008** (clarified 2026-07-18): Holding granularity is
  **(material-or-item, location, quality)** — no containers for now
  (addable later without remodeling), but **quality is a first-class
  dimension**: the same material at the same location in two qualities
  is two holdings. Merging on entry happens per exact
  (material, location, quality) triple. Quality feeds the crafting
  calculator's snap mode (single quality) and free mode (blending 2+
  qualities). Representation (clarified + source-verified 2026-07-18):
  in-game quality is 0–1000, quantized into 8 brackets (0-399, 400-599,
  600-699, 700-799, 800-899, 900-949, 950-998, 999-1000), with **one
  constant value per ore per bracket** (e.g. Agricium: 346, 588, 667,
  796, 852, 943, 971, 1000 — verified in SC Wiki API
  quality_quantized_values). **Holdings store the actual quality value
  (0–1000)** — gems (item-kind ingredients, e.g. Feynmalime q965/q1000)
  are quantized on the same scale; the per-material constants (synced:
  material_quality_tiers) are what the entry UI offers. Further game
  facts (clarified 2026-07-18): the fabricator accepts mixed-quality
  inputs and outputs a weighted-average quality (e.g. 20×q1000 +
  36×q965 Feynmalime → q977 output) — such blended values exist only on
  crafted outputs, never in material inventory; **no in-game process
  changes a held material's quality** (CIG explicitly against quality
  upgrading), so holdings only ever change quantity. Quality data later
  also powers refine-or-not decisions (secondary function).
- **FR-009** (clarified 2026-07-18): Current-state rows PLUS an
  append-only change log written on every create/edit/delete — the
  audit/undo basis now, and the event stream the desktop app will sync
  into later.

- **FR-010** (added 2026-07-18, user feedback): Item holdings carry a
  **quality composition** — an m:n link to constituent materials (mats
  only), each with an independent 0–1000 quality unrestricted by tier
  constants. Rationale: items are crafted from ~3 commodities, each
  governing different properties; 700-500-500 ≠ 500-700-500 despite
  equal averages (generic loot/shop items are all-500). Presented as
  "undercover" advanced detail, not primary UI; display quality = mean
  of composition when present. Source corroboration: item payloads
  model gems as resource containers with weighted default_composition.
- **FR-011** (added 2026-07-18, user feedback; reworded 2026-10-23 —
  "Lens" is 021's claimed term now): The inventory's primary view is
  a **Crafting Materials view**: ship & hand mineables (from
  synced has_ship_mineables / has_fps_mineables flags; gem items join
  via the item↔commodity link) as rows, per-tier quantities with each
  tier's quality value, aggregated across ALL locations; per-location
  breakdown only on expansion. Mind-flow: "do I have THAT?" → "where?".

### Background notes (2026-07-18, gameplay reality)

- Ore inside mining-ship bags is inaccessible until refined — it does
  not exist for inventory purposes (desktop capture may track it later
  as pipeline state, never as a holding).
- Refineries exist only at some locations, with small bonuses/penalties
  (see uexcorp.space/mining/refineries); miners consolidate at few
  stations. Transport is a solved problem for the player — hence
  aggregate-first UI. Refinery data belongs to a future
  refine/pipeline feature.

### Key Entities

- **Holding**: owner, material-or-item ref (uuid + recorded version),
  location ref, quantity, unit, timestamps.
- (pending clarifications: Container, HoldingChange/event)

## Success Criteria

- **SC-001**: Recording a holding takes under 15 seconds (search →
  quantity → location → saved).
- **SC-002**: A recipe's have/need resolves correctly against holdings
  in 100% of unit-tested scenarios (SCU vs count, raw vs refined).
- **SC-003**: Views stay consistent after any edit without manual
  refresh.
- **SC-004**: A game-patch sync never breaks the display of existing
  holdings.

## Assumptions

- Web-first, manual entry (vision: web = full manual product); desktop
  capture/OCR feeds this later through the same data shape.
- Data lives in hosted Supabase alongside the 001 catalog; RLS isolates
  user data (exact auth model pending clarification).
- Prices/values (UEX) are out of scope here — later feature.
- Ore-pipeline states (refining timers, in-transit) are out of scope —
  this models "stored"; the schema must not preclude adding states.
