# 021 — Lenses: tasks (dependency order)

- [x] **T01 — Migration 00062_lenses.sql**: `lenses`, `lens_rules`,
  `lens_share`, `shared_lens(p_slug)` RPC; RLS A/B policies; explicit
  grants (00061 hygiene). Apply to hosted dev + prod on landing.
- [x] **T02 — rls-audit**: whitelist AUTH_WRITE +3 / SECDEF +1 in
  `tools/data-sync/tests/rls-audit.test.ts` (same commit as T01);
  run the audit in Docker.
- [x] **T03 — Engine**: `web/src/lib/lensExposure.ts` — one pure
  per-lens filter over free stock (include/exclude in rule order,
  own reserves best-first); outputs exposure rows + withheld. No
  cross-lens state. Fixtures in `web/tests/lib/lensExposure.test.ts`;
  `wishlistAllocation` suite stays green untouched.
- [x] **T04 — Hooks**: `queryKeys.lenses(userId)` factory;
  `web/src/lib/api/lenses.ts` (reads + CRUD + reorder, caps 5/30);
  `useLensExposure(versionId)` composition.
- [x] **T05 — Share hooks**: `web/src/lib/api/lensShare.ts`
  mirroring `share.ts` (share / refresh / stop / anon read).
- [x] **T06 — Lens strip on MaterialsPage**: chips, view-through
  mode (exposure as the table, withheld as locked lines), manage
  affordance.
- [x] **T07 — Lens editor dialog**: name + ordered rules (subject
  Autocomplete, quality window, cap/unit, reorder) + live leak
  preview with totals + WTS copy via `buildWtsText`.
- [x] **T08 — Public surface**: share controls in the editor (027e
  UX); route `/l/:slug`; `SharedLensPage` with snapshot table,
  catalog-pinned names, age line, tombstone/not-found.
- [x] **T09 — Language**: claim **Lens** in the glossary; retitle
  spec 002's casual use if it collides.
- [x] **T11 — Migration 00063_lens_kinds.sql** (UI-rework round,
  2026-10-23): `lenses.kind` in materials/commodities/items,
  default materials — shelf segregation baked into the model, only
  materials lenses buildable. Applied to hosted dev + prod.
- [x] **T12 — Materials-shelf gate**: `materialsLensStock()` in the
  engine lib — a materials lens sees crafting families + bridged
  gem items only, minus q0 shop-refined stock (023b gate);
  `useLensExposure` scopes with it; editor subject autocomplete
  offers materials only. Fixtures added (18 total).
- [x] **T13 — Storage → Lenses tab**: `/storage/lenses` route +
  `LensesPage` (manager/editor out of the dialog; dialog deleted);
  empty-state primer notice + PageHelp with the same primer and
  the tint legend.
- [x] **T14 — Tinted tier-grid preview**: TierTable grows optional
  per-cell `tint`/`hint`; preview = free materials stock per tier,
  green fully exposed / red hidden / amber partial, Total column =
  exposed sum; off-grid (quality-less) exposure footnoted.
- [x] **T15 — Materials slimmed**: lens strip off the filter bar;
  view-through chips + aperture icon on the grid title row's right
  (under the free-stock toggle); no lenses → CTA link to the tab.
- [x] **T16 — Chain semantics (00064)**: engine revised from
  first-match-decides to an accumulating chain (expose lets out /
  hide pulls back / new `cap` kind ceilings the output; keeps still
  first; `is_final` = break). Migration applied hosted dev + prod;
  fixtures rewritten (q907 deadbolt case included).
- [x] **T17 — Decision chain in the preview**: engine emits a
  per-row trace; clicking a stocked preview cell opens that cell's
  chain dialog (every rule's touch, in the editor's vocabulary);
  verdict mark now 20px, centered, leading the cell.
- [x] **T18 — Share links v2 (00065, 2026-10-24)**: `lens_shares`
  replaces `lens_share` — up to 10 named links per lens (live /
  snapshot / one-off), hard-delete revocation, `shared_lens()` now
  volatile (burns one-offs atomically, owner opens never burn);
  `LensShareSync` reconciler keeps live payloads fresh from the
  owner's session; Shares side section + dialog on the Lenses tab;
  public page shows name/description, live vs snapshot, the burn
  warning. Applied hosted dev + prod.
- [x] **T10 — User smoke** (now incl. shares: live link follows a
  holding edit; snapshot stays frozen until refreshed; one-off
  burns for a logged-out read but not for your own; delete kills
  the URL). Smoked iteratively through the 2026-10-23/24 sessions;
  user verdict "0.8 worthy" 2026-10-24 — shipped as 0.8.0: two
  lenses with
  overlapping includes each expose the full stock independently (no
  interaction); a reserve rule withholds from its own lens only,
  best-first within the floor; preview tints match expectations
  (green/red/amber); crafted items and commodities stay out of
  lens previews and rules; WTS text matches the preview; share link
  shows the snapshot anonymously, stop leaves the tombstone,
  re-share revives the same URL; wishlist reservations unchanged
  everywhere.
