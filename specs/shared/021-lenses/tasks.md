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
- [ ] **T10 — User smoke**: two lenses with overlapping includes
  each expose the full stock independently (no interaction); a
  reserve rule withholds from its own lens only, best-first within
  the floor; WTS text matches the preview; share link shows the
  snapshot anonymously, stop leaves the tombstone, re-share revives
  the same URL; wishlist reservations unchanged everywhere.
