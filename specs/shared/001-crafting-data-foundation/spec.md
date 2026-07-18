# Feature Specification: Crafting Data Foundation

**Feature folder**: `specs/shared/001-crafting-data-foundation`

**Created**: 2026-07-18

**Status**: Clarified 2026-07-18 — ready for planning

**Input**: First slice of the Bosun vision: "all crafting recipes, all
materials, all quality tiers synced into DB. We will need images too —
both for crafted goods and for mats." Foundation for the crafting
wishlist (003) and material inventory (002).

## User Scenarios & Testing

### User Story 1 - Look up a recipe (Priority: P1)

A player planning a craft finds any craftable item by name and sees its
complete recipe: every ingredient with quantity (SCU for resources, count
for items), quality/tier information, craft time, how the blueprint is
acquired (default / mission-unlocked), and images of the item and its
ingredients. The data reflects the current live game patch.

**Why this priority**: This is the atom of all crafting features — the
wishlist, the calculator, and inventory diffs are all compositions of
recipe lookups. If only this ships, Bosun is already a usable recipe
reference.

**Independent Test**: Search a known item (e.g. a weapon or component),
verify its recipe against the in-game fabricator screen.

**Acceptance Scenarios**:

1. **Given** the live-patch dataset is loaded, **When** the player
   searches part of an item's name (typos tolerated), **Then** the item
   appears with its full recipe, tiers, craft time, and images.
2. **Given** an item whose blueprint is mission-locked, **When** the
   player views it, **Then** the unlock source is shown.

---

### User Story 2 - Refresh data for a new patch (Priority: P2)

Data sync runs both on a schedule (detecting new source data
automatically) and on operator demand after a game patch. The sync ingests
blueprints, materials, tiers, and images from the configured sources,
stamps the dataset with the game patch version, and reports what changed
(added / removed / modified items). The app always displays which patch
its data represents.

**Why this priority**: SC patches quarterly-plus; stale crafting data is
worse than none. But a one-time manual load suffices to make Story 1
valuable, so this is P2.

**Independent Test**: Run sync twice — second run is idempotent (no
duplicates, no spurious changes); bump a source fixture and verify the
change report.

**Acceptance Scenarios**:

1. **Given** a synced dataset, **When** sync runs again with unchanged
   sources, **Then** the dataset is unchanged and the run reports zero
   differences.
2. **Given** any app screen showing crafting data, **Then** the game
   patch version of the dataset is discoverable by the player.

---

### User Story 3 - Browse materials with reverse lookup (Priority: P3)

A player browses the material catalog (raw ores, refined metals, gems,
components) with images, filters by kind, and for any material sees the
reverse view: which recipes consume it and in what quantities.

**Why this priority**: Powers "what is this rock worth to me?" decisions
and feeds the future ore-pipeline features; valuable but not required
for the wishlist MVP.

**Acceptance Scenarios**:

1. **Given** a material (e.g. Agricium), **When** the player opens it,
   **Then** all recipes that consume it are listed with per-recipe
   quantities and units.

---

### Edge Cases

- Source (wiki/API) lags behind a fresh game patch — dataset must keep
  serving the previous patch with its stamp; no partial mixed-patch state.
- Items renamed or removed between patches — change report surfaces them;
  prior versions keep their snapshot untouched (inventory/wishlist may
  still reference records from an older version).
- Upstream sources may publish only one channel at a time (the wiki
  tracks a current build) — the model supports multiple versions
  regardless; PTU ingestion depends on source availability and may
  arrive later without schema change.
- Missing images — a material/item without an image renders with a
  placeholder, never breaks a view.
- Ambiguous names (same name, different sizes/grades) — every record has
  a stable unique identifier independent of display name.
- Blueprint variants producing tiered outputs of the same item — treated
  as distinct recipes linked to one output item.

## Requirements

### Functional Requirements

- **FR-001**: System MUST maintain a catalog of all craftable items with
  recipe (ingredients + quantities), craft time, acquisition
  (default/mission), and output details.
- **FR-002**: System MUST maintain a catalog of all materials with kind
  (raw resource / refined / gem / component), and units consistent with
  in-game usage (SCU for resources, count for items).
- **FR-003**: System MUST represent quality/tier information. Resolved
  and verified against the full 4.9.0 dataset (2026-07-18): blueprint
  outputs carry `grade` **1–4** (the crafting quality ladder), items
  carry `rarity` (Common/Uncommon/Rare/Epic; on ~71% of items),
  materials carry `tier` — a real source field that is currently null
  upstream for all materials (column kept, dormant). Material `kind`
  derives from `is_mineable`: mineable → raw_resource, otherwise
  refined. Fabricator quality math is 002/003 territory.
- **FR-004**: System MUST store an image for every item and material
  where available, with graceful placeholder when not.
- **FR-005**: Every dataset MUST be stamped with the game patch it
  represents; all reads expose the stamp.
- **FR-006**: Sync MUST be idempotent and MUST produce a human-readable
  change report (added/removed/changed).
- **FR-007**: System MUST record provenance per record (source, fetch
  time).
- **FR-008**: Search MUST tolerate partial names and minor typos.
- **FR-009**: System MUST support reverse lookup: material → consuming
  recipes with quantities.
- **FR-010**: Images are sourced from Star Citizen Wiki media
  (clarified 2026-07-18), with the wiki's license honored via an
  attribution notice in the app; placeholder when the wiki has none.
- **FR-011**: Sync MUST be runnable on operator demand AND on a schedule
  (clarified 2026-07-18); a scheduled run that detects changes surfaces
  its change report to the operator.
- **FR-012** (added 2026-07-18): Every synced record MUST belong to
  exactly one dataset version (game channel + build, e.g. LIVE 4.9.0 /
  PTU 5.0.0); multiple versions coexist in the store, and syncing a new
  version MUST NOT modify or remove prior versions' data.
- **FR-013** (added 2026-07-18): The app MUST offer a global version
  selector; all crafting views reflect the selected version. Default:
  the latest LIVE version.
- **FR-015** (added 2026-07-18, user request): Materials MUST cover the
  **full commodity catalog including raw forms** — every ore exists both
  raw (mineable, sellable unrefined at terminals) and refined (what
  blueprints consume), linked via `refines_to`. Source shape: the list
  endpoint serves ~206 base commodities; ore variants are discovered by
  following `raw_versions` on refined details; raw records carry the
  populated `tier` (e.g. "uncommon") and link back via `refined_version`.
- **FR-014** (added 2026-07-18, user request): The sync MUST also ingest
  the **locations catalog** (systems → planets/moons → stations, cities,
  spaceports, outposts) with name, classification, designation, system,
  parent hierarchy, and image — versioned like all other records. This
  is the location vocabulary the material inventory (002) will key on.
  (~1,968 locations in the 4.9.0 source.)

### Key Entities

- **Material**: unique id, display name, kind, tier data, unit, image.
- **CraftableItem**: unique id, display name, category, image.
- **Recipe/Blueprint**: output item + quantity/tier, craft time,
  acquisition, ingredient list.
- **Ingredient**: recipe ↔ material/item link with quantity and unit.
- **GameVersion**: channel (LIVE / PTU / …) + build string, sync
  provenance, status; every Material/Item/Recipe record is keyed to
  exactly one GameVersion (multi-version coexistence, FR-012).

## Success Criteria

- **SC-001**: ≥95% of items craftable in the live patch are present with
  complete recipes (spot-check against in-game fabricator).
- **SC-002**: Recipe lookup from search to full display in under 2s.
- **SC-003**: A full sync for a new patch completes in under 10 minutes
  of operator time end-to-end.
- **SC-004**: Second sync run against unchanged sources reports zero
  differences (idempotency proven).
- **SC-005**: Every material visible in the catalog has an image or an
  intentional placeholder — zero broken image slots.

## Assumptions

- Hybrid sourcing, APIs first (project decision 2026-07-18): SC Wiki API
  `/api/blueprints` as primary recipe source; game-file extraction only
  for gaps.
- English item names only for MVP; localization out of scope.
- Single operator (the project owner) runs syncs during MVP; no
  multi-tenant sync permissions yet.
- Ship/component *performance stats* (for the ship/FPS configurators)
  are out of scope here — separate future spec; this covers crafting-
  relevant data only. (Confirmed 2026-07-18.)
- The dataset lives in Supabase from day one (confirmed 2026-07-18);
  the web app reads it like all other data.
- Web app reads this data; desktop app will consume the same dataset
  later via sync — no desktop work in this feature.
