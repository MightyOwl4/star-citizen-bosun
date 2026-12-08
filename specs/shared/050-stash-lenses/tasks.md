# 050 — tasks

## Part A — stash lenses
- [ ] A1 migration 00097: item categories on `lens_rules`
- [ ] A2 `lib/stashLens.ts` + tests (stock, mounted, categories, lines)
- [ ] A3 engine: category prefix match + test (materials unchanged)
- [ ] A4 `api/lenses.ts`: kind on create, per-kind cap,
      `useLensExposure(kind)`, `useStashLensInputs`
- [ ] A5 kind filters on every lens consumer (the hazard)
- [ ] A6 LensesPage: shelf in the list, two create buttons, item
      subjects + categories in the editor
- [ ] A7 `StashLensPreview` + decision chain
- [ ] A8 StashPage view-through; stash WTS text
- [ ] A9 page tests

## Part B — sharing
- [ ] B1 payload: `kind`, row `stats`; `rowsPayload` / `samePayload`
- [ ] B2 `LensShareSync` by kind; share dialog without boxes switch
- [ ] B3 SharedLensPage stash layout, permalink, Copy
- [ ] B4 tests

## Part C — UEX
- [ ] C1 preference `uexStashLensId` + Integrations page
- [ ] C2 `UexFeedSync` / `useUexWanted` for a stash lens
- [ ] C3 `UexFeedsDialog` on a stash lens; hand tie allowed across
      items, with a note
- [ ] C4 tests

## Part D — organisations
- [ ] D1 migration 00098 + SQL tests
- [ ] D2 `api/orgs.ts`: stash attach/detach, contributions with
      shelf + stats
- [ ] D3 `OrgContributionSync`: the stash drain; diff with stats
- [ ] D4 org Stash section
- [ ] D5 attach UI per shelf
- [ ] D6 org stash lenses + org share sync
- [ ] D7 tests

## Wrap
- [ ] W1 help texts (Lenses primer, PageHelp), changelog entry
- [ ] W2 owner smoke on dev (two accounts for part D)
