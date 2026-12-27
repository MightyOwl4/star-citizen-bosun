# 073 — Crafting follows SCMDB: plan

Status: **signed off, building** (2026-12-27). Reads with `spec.md`.

## The shape in one paragraph

The Catalog stays one snapshot per wiki build, as today. Crafting
inside the newest snapshot is already replaced in place by
`sync:crafting`; that step grows from "decorate the wiki's blueprints
with SCMDB's slots" into "write SCMDB's crafting": its list of
blueprints, their slots and curves, and their reward pools. The
snapshot records which build its crafting describes. The web app and
the MCP keep reading one snapshot id; nothing they join changes
shape. The chip compares the builds of the parts with the live
game's version.

## Measured before planning (2026-12-27, SCMDB 5.0.0 against the 4.10.3 snapshot)

- 1,721 blueprints at SCMDB, 1,633 in the snapshot: 88 new, none
  gone.
- The product's id at SCMDB (`productEntityClass`) is the item's uuid
  in our `items`: 1,686 of 1,721 are already there. 35 new blueprints
  make an item the snapshot does not have; `crafting_items-<build>`
  describes each (name, type, size, grade, manufacturer, stats).
- Slot options resolve by name as today: one name of all does not
  resolve, **Pouchweed** (5 options) — a material new in 5.0.
- Every blueprint has exactly one tier. 117 blueprints have no stat
  curve on any slot (`modifiers: null`), 1,236 have no quality floor.
  The reader already takes a null `modifiers`.
- The link from a mission to a pool is one field:
  `contracts[].blueprintRewards[].blueprintPool` (931 uses). Pools
  are in `merged-<build>.json` → `blueprintPools`, each with `name`,
  `source`, `blueprints[].blueprintRecord`.

## Data sync (`tools/data-sync`)

### One interface, one implementation per source

The owner asked for a strategy pattern, with the wiki kept as a
fallback (2026-12-27).

```ts
interface CraftingSource {
  readonly name: 'scmdb' | 'wiki';
  /** null = this source cannot be read now; the next one is tried */
  read(channel: Channel): Promise<CraftingData | null>;
}
```

`CraftingData` is source-neutral and is the only thing the writer
sees: the build it describes, blueprints (uuid, key, product item
uuid and name, craft time, type, subtype, default flag and mission
count when the source knows them), slots with options and modifiers,
the properties vocabulary, the dismantle rules, product items the
source can describe, item stats, and reward pools (empty when the
source has none).

- `sources/scmdbCrafting.ts` — today's `scmdb.ts` reader, plus
  `merged-<build>.json` for the pools (same mirror-then-site order,
  the manifest gains the `merged` file).
- `sources/wikiCrafting.ts` — today's wiki path, moved behind the
  interface unchanged in behaviour: the wiki's blueprint list,
  ingredients, default flag and mission count. It has no slots,
  curves or pools; used alone, crafting is what it was before
  feature 004.
- Order: `CRAFTING_SOURCES`, default `scmdb,wiki`. The first source
  that answers wins. `wiki` alone is the emergency setting.
- The wiki's default flag and mission count are still read in a full
  wiki sync and kept on the blueprint as the second opinion the spec
  asks for, whatever source wrote the rest.

### Writing

- `extractCrafting` stops dropping blueprints the snapshot lacks: it
  adds them. A product item the snapshot lacks is added from the
  source's item description, marked `source = 'scmdb'`; a later wiki
  sync of that build overwrites it with the full item under the same
  uuid.
- `blueprint_ingredients` come from the slots for every blueprint the
  source gives slots for: the first option of each slot, the same
  material in two slots summed into one row — which is how the wiki
  lists them (checked against prod's 5.0.0 snapshot: equal for 1,702
  of 1,711). The only reader of ingredients today is the MCP; the web
  app reads slots.
- **The filter list** (`sources/craftingFilter.ts`): blueprints left
  out of Crafting, by uuid, each with its key and a reason. Applied
  to whatever a source returns, before anything is written, and to
  the wiki's own list in a full sync; a listed blueprint already in
  the snapshot is deleted with its ingredients, slots and returns.
  The product stays an ordinary item where the Catalog has it and is
  not added where it has not. Starts with the ten mission items of
  5.0.0.
- An option whose material is unknown is dropped and counted, as
  today, and the blueprint is marked incomplete so the page can say
  an ingredient is pending. No material is invented: a material's
  uuid is the game's own and SCMDB's file gives only its name. With
  the filter list in place 5.0.0 has no such option (Pouchweed was
  the only one, in five filtered blueprints).
- Reward pools are written per blueprint, and each blueprint gets its
  state: `now` (a contract points at one of its pools), `earlier`
  (pools, none pointed at), `none`. The wiki's flag lifts `none` to
  `now` when it says default or counts a mission.
- `crafting_meta` records the build the crafting describes, the
  source that wrote it and when.
- One transaction, as today; a source that cannot be read leaves
  crafting as it is.
- Dismantle returns for a new blueprint stay empty until the wiki has
  it (the wiki is their only source; a known gap, see the memory note
  on dismantle gaps).

### When it runs

- Nothing ran `sync:crafting` on a schedule before this (found while
  building): only the full sync wrote crafting, and it is a no-op
  until the wiki has a new build. So the harbor watch now runs
  `sync:crafting --if-newer` after every sync tick, and the scheduled
  workflow does the same as the safety net. `--if-newer` asks SCMDB's
  manifest which build its files describe and stops there when the
  Catalog's crafting already describes it — one small request on an
  ordinary day. A re-dump within a build is not picked up by the
  schedule; `sync:crafting` by hand does that.
- A full wiki sync of a new build ends with the same crafting step,
  so the two never disagree about who writes crafting.

## Database (one migration)

- `blueprints.source_state text not null default 'none'
  check (source_state in ('now','earlier','none'))`, and
  `blueprints.incomplete boolean not null default false`.
- `blueprint_reward_pools (game_version_id, blueprint_uuid,
  pool_name, pool_source, current boolean)`, public read like the
  other Catalog tables, explicit grants, written by the sync role
  only.
- `crafting_meta` gains `crafting_build text`, `crafting_source
  text`, `refreshed_at timestamptz`.
- The sync role's grants on the new table and columns.
- Applied to dev and prod when written (the standing rule).

## Web

- **Crafting list** (`CraftingPage`): the switch **Hide blueprints
  with no known source**, on by default, kept in the URL like the
  other filters, with the hidden count; the advanced search honours
  it; a blueprint flagged owned is never hidden. With the switch off,
  the owned button of a `none` blueprint is a subdued red ✕ (a theme
  token, checked in all four themes).
- **Blueprint page** (`CraftingDetailPage`): the three states in
  words in place of "unlocked via N missions"; the kind of source for
  `earlier` from `pool_source` through a small table of names (event,
  Wikelo); an "ingredient waiting for the wiki" line when
  incomplete; a product not yet described by the wiki shows what
  SCMDB gave.
- **Version chip** (`VersionSelector`): the newest row of
  `pu_versions` as the label; the bar from three parts — crafting
  (`crafting_meta.crafting_build`), items and ships, mining (both the
  snapshot's build); the drill-down list. Builds are compared by
  their short version (`5.0.0`), not the full build string.
- **Thanks page**: SCMDB moves up as the primary source of crafting
  data; the wiki's line is reworded to what it still gives.
- Wishlist, craft dialogs, presets: no change expected; verified by
  their existing tests against a snapshot that has SCMDB-only
  blueprints.

## Catalog MCP

- `get_blueprint` returns `source`: the state, what gives the
  blueprint, and what to tell the player. (No MCP tool lists
  blueprints, so nothing needs leaving out.)
- `my_blueprints` guidance: no known source is not something to earn.
- The crafting answers stamp `crafting_build`; `crafting_data_version`
  stays.
- Owner-run `wrangler deploy` after the release.

## Docs and notes

- Reference: the Crafting screen (the switch, the ✕, the three
  states) and the header's version chip.
- `web/src/changelog.ts` and the release notes name the change of
  source.
- `ARCHITECTURE.md` / `CLAUDE.md`: the data-sync paragraph says
  crafting is SCMDB's, the wiki the fallback.

## Risks

- **A wrong `none`.** A blueprint that is obtainable in a way no pool
  shows would be hidden by default. Softened by: the wiki's second
  opinion, the owner's mark, the count next to the switch, and the
  wipe having been 4.8.
- **SCMDB changes its files.** The schemas are validated; a file that
  does not parse is a source that cannot be read, and crafting stays.
- **Two builds in one snapshot.** A 5.0 blueprint beside 4.10.3 item
  stats. Accepted by the owner; the chip says it.
- **The wiki arrives with a different list.** The crafting step runs
  last in a full sync, so SCMDB's list still wins.

## Not in this plan

Mission names and chains; mining from SCMDB; prices as a part of the
bar.
