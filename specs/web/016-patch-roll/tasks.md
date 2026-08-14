# Tasks 016 — Patch roll

Dependency-ordered; [P] = parallelizable with its neighbors.

## Foundation

- [x] T01 — `web/src/lib/patch.ts`: `patchOf`, `samePatch` +
      `web/tests/lib/patch.test.ts` (junk input degrades to verbatim).
- [x] T02 — `currentPatch` preference: `preferences.ts` +
      `settingsRecord.ts` round-trip/sanitize + test extension.
- [x] T03 — `useCurrentBuild(version)` hook; silent first-run backfill
      from the latest snapshot; switch every `recordedBuild=` call
      site (MaterialsPage, StashPage, TradeDialog, refinery, wishlist
      craft, CraftItemDialog) to it. Depends on T01–T02.

## The roll

- [x] T04 — migration `00039_patch_roll.sql`: `roll_patch()` fn
      (delete per flags → merge-move to home → optional wishlist
      progress reset → jsonb receipt). Apply to hosted immediately
      after review. Depends on nothing but informs T05.
- [x] T05 [P] — `web/src/lib/patchRoll.ts`: `planPatchRoll()` preview
      planner (mirror of the fn's counting) +
      `web/tests/lib/patchRoll.test.ts`.
- [x] T06 — feed plumbing: migration `00040_pu_versions.sql` (table +
      public read + sync-user write grant), workflow
      `pu-version.yml` (hourly curl→psql upsert, DATA_SYNC_ENABLED
      gate), `usePuVersions()` in `web/src/lib/api/patchFeed.ts`.
      [P] with T04–T05. Both migrations apply to hosted immediately.
- [x] T07 — `PatchRollDialog.tsx`: steps per plan (patch line, home
      pick, checklist with live preview counts, wishlist toggle,
      transit notice, receipt); on success set `currentPatch`, clear
      dismissal, invalidate queries. Depends on T03–T06.
- [x] T08 — patch-live banner (app-level, dismissal remembered as
      `dismissedPatchPrompt`) + Settings entry point. Depends on
      T06–T07.

## Trade log

- [x] T09 [P after T01] — `tradeBalances` perPatch +
      `filterTradeLog` location param + test extensions in
      `web/tests/lib/trade.test.ts`.
- [x] T10 — TradeLogView: patch separator rows replacing the perBuild
      chips; location autocomplete in the filter bar (`loc` URL
      param). Depends on T09.

## Stash & configurator

- [x] T11 [P after T03] — stash patch badges ("from 4.9" when stale)
      + patch filter dropdown.
- [x] T12 [P after T03] — CraftItemDialog optional patch override
      (suggestions + free text, default current patch).

## Wrap

- [x] T13 — full targeted test pass + `tsc -b`; changelog entry for
      the release that ships it.
