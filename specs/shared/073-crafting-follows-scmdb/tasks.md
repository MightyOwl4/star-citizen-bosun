# 073 — Crafting follows SCMDB: tasks

In order; each ends with its own tests green. `[ ]` open, `[x]` done.

## Sync

- [x] T1 `CraftingData` and the `CraftingSource` interface; today's
  wiki crafting path moved behind `sources/wikiCrafting.ts` with no
  change in what it writes (existing tests unchanged and green).
- [x] T2 `sources/scmdbCrafting.ts`: today's reader behind the
  interface, plus `merged-<build>.json` → reward pools and the
  contract → pool link (`blueprintRewards[].blueprintPool`). Fixture
  cut from the real 5.0.0 files: a pool a contract uses, the
  Xenothreat pool no contract uses, a blueprint in no pool, the Stoic
  suppressor (no curves, no floors), a Pouchweed option, a filtered
  mission item.
- [x] T2a The filter list (`sources/craftingFilter.ts`, the ten
  mission items): applied to every source's answer and to the wiki's
  list in a full sync; a listed blueprint already written is removed.
- [x] T3 Source order (`CRAFTING_SOURCES`, default `scmdb,wiki`):
  first that answers wins; none answers → crafting untouched.
- [x] T4 `extractCrafting` adds blueprints and product items the
  snapshot lacks; ingredients from slots for those; unknown material
  → option dropped, blueprint `incomplete`. First: list which readers
  use `blueprint_ingredients` and which use slots.
- [x] T5 State per blueprint (`now` / `earlier` / `none`) with the
  wiki's second opinion; pools written.
- [x] T6 `refreshCrafting` and the full sync both end in the same
  crafting step; `crafting_meta` records build, source, time. The
  run's report prints added blueprints, added items, incomplete ones
  and the three counts.

- [x] T6a Schedule: `sync:crafting --if-newer` after each sync tick on
  the harbor box and as a step of the scheduled workflow. The box
  needs its checkout updated (the owner's commands, HARBOR.md).

## Database

- [x] T7 Migration: `source_state`, `incomplete`,
  `blueprint_reward_pools`, the `crafting_meta` columns, grants.
  Applied to dev and prod; anon EXECUTE list checked unchanged.

## First run

- [x] T8 `sync:crafting` against dev, then prod (the owner's go for
  the run itself: it is a `sync:*` command). Check:
  FR-66 `earlier`, 1,711 blueprints (1,721 less the ten filtered),
  no dropped option. Rehearsed read-only on 2026-12-27 (the real
  5.0.0 files applied in memory to prod's snapshot, nothing written):
  1,711 blueprints, 10 filtered, given now 803 (757 by a current
  pool, 46 only by the wiki's flags), earlier 50, no known source
  858; FR-66 and FR-76 `earlier`; no dropped option; ingredients
  equal to the wiki's for 1,702 blueprints and differing for 9
  (Slaver armour arms, 0.046 against 0.04 SCU). **This run comes
  before the web release**: until it has run, every blueprint the
  wiki counts no mission for reads as no known source.

## Web

- [x] T9 Types and queries for the new columns and the pools.
- [x] T10 Crafting list: the switch (default on, in the URL, hidden
  count), advanced search honours it, owned always shown, the red ✕.
- [x] T11 Blueprint page: the three states in words, source kinds,
  the incomplete line, a product the wiki has not described.
- [x] T12 Version chip: live version, the bar, the drill-down.
- [x] T13 Thanks page: SCMDB as the primary crafting source.

## MCP

- [x] T14 `source` (state, what gives it, what to tell the player) on
  `get_blueprint`; `my_blueprints` tells an earnable blueprint from
  one given earlier or with no known source; the guide topics; the
  `crafting_build` stamp. The MCP has no tool that lists blueprints,
  so there is nothing to leave `none` out of. Deploy is the owner's,
  after T8.

## Docs and release

- [x] T15 Reference pages (Crafting screen, build and channel with
  the version chip), the data-sync paragraph in `CLAUDE.md`
  (`ARCHITECTURE.md` does not go into the sources). `changelog.ts`
  and the release notes are written with the release.
- [ ] T16 Owner's look on the site: the list with the switch on and
  off, the FR-66 page, the chip at one third.
