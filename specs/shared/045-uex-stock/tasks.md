# 045 — Tasks

- [x] T1 migration 00086: `uex_accounts`, `uex_feeds`, RLS, grants
      (column-scoped SELECT / UPDATE), feed cap trigger; applied to
      hosted dev (prod: owner runs `npm run migrate`); rls-audit lists
- [x] T2 edge function `uex` (check, push, dry run, caps, AES-GCM at
      rest); deployed to dev with `UEX_API_TOKEN` + `UEX_KEY_SECRET`;
      owner-key smoke (dry run)
- [x] T3 `lib/uex.ts` pure helpers (measure, rounding pref) +
      `tests/lib/uex.test.ts`; `uexStockRounding` preference
- [x] T4 `lib/api/uex.ts` hooks + public listing lookups; prod CSP
      connect-src
- [x] T5 Settings: Integrations row + `IntegrationUexPage` + test
- [x] T6 `UexFeedsDialog` on the Lenses page + test
- [x] T7 `UexFeedSync` + test (one child per fed lens on the existing
      `useLensExposure`; the planned `useExposureInputs()` lift was
      not needed); mounted in App under the session gate
- [ ] T8 relay on prod with `UEX_PRODUCTION=1` + its own
      `UEX_KEY_SECRET`; hand test on one real
      listing; feedback note for UEX drafted
- [x] T9 changelog 0.16.0 "Stock on UEX" + docs copy; memory update

- [x] T10 v2: `uexLensId` / `uexLocationOnly` preferences, settings
      controls; migration 00087 (`auto`, `listing_location`,
      `location_note`); matcher + place split in `lib/uex.ts` (tests);
      `UexFeedSync` runs the matcher on the UEX lens and splits by
      place; dialog badges auto ties, names the place, lists the
      unmatched listings

- [x] T11 v3: "Show listings" (session-kept check, corner marks on the
      tier cells via `TierCell.corner`) and "Update stock" (forced
      round through the relay's `force`, signature memo in the query
      cache) in the Trade tab bar; the wanted computation lifted into
      `app/useUexWanted.ts` + pure `feedWantedList` for the three readers

Status 2026-11-19: built on dev (v3 included); relay deployed to both projects
(prod with `UEX_PRODUCTION=1`); awaiting the owner's dry-run hand
test on dev, the prod migration, and the real-listing test (T8).
