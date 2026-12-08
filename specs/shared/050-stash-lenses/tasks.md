# 050 — tasks

## Part A — stash lenses
- [x] A1 migration 00097: item categories on `lens_rules`
- [x] A2 `lib/stashLens.ts` + tests (stock, mounted, categories, lines)
- [x] A3 engine: category prefix match + test (materials unchanged)
- [x] A4 `api/lenses.ts`: kind on create, per-kind cap,
      `useLensExposure(kind)`, `useStashLensInputs`
- [x] A5 kind filters on every lens consumer (the hazard)
- [x] A6 LensesPage: shelf in the list, two create buttons, item
      subjects + categories in the editor
- [x] A7 `StashLensPreview` + decision chain
- [x] A8 StashPage view-through; stash WTS text
- [x] A9 page tests

## Part B — sharing
- [x] B1 payload: `kind`, row `stats`; `rowsPayload` / `samePayload`
- [x] B2 `LensShareSync` by kind; share dialog without boxes switch
- [x] B3 SharedLensPage stash layout, permalink, Copy
- [x] B4 tests

## Part C — UEX
- [x] C1 preference `uexStashLensId` + Integrations page
- [x] C2 `UexFeedSync` / `useUexWanted` for a stash lens
- [x] C3 `UexFeedsDialog` on a stash lens; hand tie allowed across
      items, with a note
- [x] C4 tests

## Part D — organisations
- [x] D1 migration 00098 + SQL tests
- [x] D2 `api/orgs.ts`: stash attach/detach, contributions with
      shelf + stats
- [x] D3 `OrgContributionSync`: the stash drain; diff with stats
- [x] D4 org Stash section
- [x] D5 attach UI per shelf
- [x] D6 org stash lenses + org share sync
- [x] D7 tests

## Wrap
- [x] W1 help texts (Lenses primer, PageHelp), changelog entry
- [x] W1b kit mark in the preview + `Stored kits` rule subject (row tag `item:@kits`, no migration)
- [ ] W2 owner smoke on dev (two accounts for part D)
