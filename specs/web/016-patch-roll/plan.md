# Plan 016 — Patch roll

**Spec:** ./spec.md · **Created:** 2026-08-12

Verified groundwork (2026-08-12): `api.uexcorp.space/2.0/game_versions`
answers with `Access-Control-Allow-Origin: *` — the static web client
can poll it directly, no proxy. Trades and holdings already carry
`recorded_build`; the trade log already computes per-build balances
(`tradeBalances().perBuild`); crafted holdings already stamp the build
at craft time via `craft_item()`. This feature is mostly *surfacing*
and one new atomic DB function.

## Patch identity

New pure helper `web/src/lib/patch.ts`:

- `patchOf(build: string): string` — the short version prefix:
  `"4.9.0-LIVE.12232306"` → `"4.9"`, `"4.10"` → `"4.10"`. First two
  numeric components; anything unparsable returns the input verbatim
  (strive-to-work: a weird stamp still groups with itself).
- `samePatch(a, b)` — `patchOf(a) === patchOf(b)`.

Patch identity is the SHORT version; full build strings belong to a
patch by prefix. Mixed stamps ("4.10" typed by the wizard on patch
day, "4.10.0-LIVE.…" once the snapshot syncs) group correctly.

## Current patch — setting + stamping

- `Preferences` gains `currentPatch: string` (default `''` = unset);
  rides the existing 014 pipeline (`settingsRecord.ts` round-trip,
  localStorage for anonymous, user_settings when signed in).
- New hook `useCurrentBuild(version)`: returns `version.build` when
  `samePatch(version.build, currentPatch)` or currentPatch is unset;
  otherwise returns `currentPatch` itself (snapshot lags the game —
  stamp the short version until sync catches up).
- Every `recordedBuild={version.build}` call site (MaterialsPage ×2,
  StashPage, trade dialogs, refinery, wishlist craft) switches to the
  hook's value.
- First-run backfill: when the setting is unset, initialize silently
  to `patchOf(latest snapshot build)` — existing users must NOT get a
  patch prompt out of nowhere.

## Feed (server-side poll — user call 2026-08-13)

The web client talks to nothing but Supabase (+ Sentry/auth); a
browser call to UEX would hand visitor IPs to a third party. The poll
therefore runs in GitHub Actions and lands in our DB, like every other
UEX integration:

- Migration `00040_pu_versions.sql`: table
  `pu_versions (channel text primary key check (channel in
  ('live','ptu')), version text not null, changed_at timestamptz,
  fetched_at timestamptz)` — public read (game-data RLS pattern);
  write grant only to the sync user (least-privilege rule).
- Workflow `.github/workflows/pu-version.yml`, **hourly** (`cron:
  'M * * * *'`, offset minute like the siblings), gated on
  `vars.DATA_SYNC_ENABLED`. No npm: plain `curl` of
  `api.uexcorp.space/2.0/game_versions` (public, no token) piped into
  a `psql` upsert — the runner ships psql, the job runs in seconds,
  so hourly costs ~5 Actions-minutes/day (the full pipeline with
  `npm ci` would burn ~720 min/month at that cadence). `changed_at`
  updates only when the version actually flips — the banner can say
  how fresh the rollout is.
- Web: `usePuVersions()` in `web/src/lib/api/patchFeed.ts` reads the
  table. Silent failure/staleness — the feed is advisory, the wizard
  never depends on it.
- Prompt condition: feed `live` set, `currentPatch` set, and
  `patchOf(live) !== patchOf(currentPatch)` → app-level banner
  ("4.10 is live — roll the patch?") opening the wizard. Dismissable
  per patch (dismissal remembered as a `dismissedPatchPrompt` setting
  value = the offered patch).
- Manual entry point: Settings page + the banner; the wizard prefills
  the new patch from the feed but the field is free text.

## The roll — migration 00039 `roll_patch()`

One atomic SECURITY INVOKER plpgsql function (the `craft_item`
pattern), applied to hosted immediately per house rule:

```
roll_patch(
  p_home_location uuid,
  p_delete_materials boolean,   -- default reality: true
  p_delete_gems boolean,        -- default reality: false
  p_gem_item_uuids uuid[],      -- client-computed, see below
  p_reset_wishlist boolean
) returns jsonb                 -- summary counts for the wizard's receipt
```

- **Group predicates**: materials = `material_uuid is not null`; gems
  = `item_uuid = any(p_gem_item_uuids)`; items = the rest. The gem
  list comes from the client (items whose record carries
  `commodity_uuid` — the catalog is versioned and client-cached; the
  function stays catalog-agnostic).
- **Delete phase**: remove holdings per flags. The `holding_changes`
  audit trigger logs every row — the roll is inspectable.
- **Move phase** (set-based, two steps to respect the merge index):
  1. for survivors elsewhere whose (subject, quality) already exists
     at home: add quantities into the home row, delete the source
     rows (slot-quality mixes: the home row's mix wins — 00035
     semantics are "as last written", and post-merge the mix is
     approximate either way);
  2. plain `update … set location_uuid = p_home_location` for the
     rest.
  `recorded_build` is untouched — provenance for the stale badges.
- **Wishlist reset** (when flagged): `crafted_count = 0`,
  `last_crafted_at = null` on all the user's entries — progress
  reopens, plans and presets untouched.
- Returns `{deleted_materials, deleted_gems, moved, merged,
  wishlist_reset}` counts.

Client-side pure helper `planPatchRoll(holdings, gemUuids, flags)` in
`web/src/lib/patchRoll.ts` computes the same counts for the wizard's
**preview** step (heavily testable; the fn result is the receipt that
confirms it).

## Wizard UI

`PatchRollDialog.tsx` (pages/), reachable from the banner and
Settings:

1. patch line: current → new (free text, feed-prefilled);
2. home location autocomplete (storage locations, the craft-dialog
   pattern);
3. survivor checklist: materials [delete ✓], gems [keep ✓ — with the
   re-roll warning: "spot-check gem qualities in game after the
   roll"], items [keep, fixed]; counts from `planPatchRoll` preview
   live-update per toggle;
4. wishlist progress reset [off by default];
5. active-transit notice: the wizard does NOT touch transits — if any
   are `in_transit`, show "N transits in progress — resolve them in
   Logistics" (non-blocking);
6. confirm → `roll_patch()` → receipt (counts) → set `currentPatch`,
   clear `dismissedPatchPrompt`, invalidate holdings/wishlist queries.

## Trade log polish

- `tradeBalances` gains `perPatch` (keyed by `patchOf`); the
  `perBuild` chips row is replaced by **separator rows in the list**:
  where `patchOf(recorded_build)` changes between consecutive
  filtered trades, render a demarcation row — patch name + that
  patch's subtotal over the filtered slice.
- `filterTradeLog` gains `location: string | null`; filter bar gains a
  location autocomplete (URL param `loc`, same pattern as `res`),
  offering only locations present in the ledger.

## Stash patch labels

- Stash cards show `patchOf(recorded_build)` as a subtle badge when it
  differs from the current patch ("from 4.9").
- Stash filter/group by patch: a patch dropdown in the stash filter
  bar (options = patches present in holdings).
- `CraftItemDialog` (configurator) gains the optional patch override:
  datalist-style input — known patches (game_versions + currentPatch)
  as suggestions, free text allowed, default = current patch. The
  value flows into the existing `recordedBuild` argument. The
  wishlist craft dialog just inherits `useCurrentBuild` (no override —
  wishlist crafting is always "now").

## Tests (web/tests/, per convention)

- `lib/patch.test.ts` — patchOf/samePatch incl. junk input.
- `lib/patchRoll.test.ts` — planPatchRoll: group split, merge counts,
  gem toggle, empty stock.
- `lib/trade.test.ts` — extend: perPatch balances, location filter.
- `lib/settingsRecord.test.ts` — extend: currentPatch round-trip +
  sanitize.
- Migrations exercised via the existing migration-apply test path.
- The workflow's upsert SQL is trivial by design (two-row table); the
  data-sync test suite is not involved.

## Order of work

1. `patch.ts` + tests (everything keys on it);
2. currentPatch setting + `useCurrentBuild` + call-site switch;
3. migration 00039 + `patchRoll.ts` planner + tests → hosted apply;
4. wizard dialog + banner + feed hook;
5. trade log demarcation + location filter;
6. stash badges/filter + configurator override;
7. changelog entry.

Steps 5 and 6 are independent of 3–4 and can land in any order after
1–2.
