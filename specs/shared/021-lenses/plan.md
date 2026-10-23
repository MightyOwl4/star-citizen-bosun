# 021 — Lenses: plan

**Status**: draft 2026-10-23, from `spec.md` + the schema/allocation
sections of `docs/lenses-orgs-feasibility.md`. Web + one migration;
desktop untouched. The adopt-now guardrails (pool-extracted allocator,
`holdingsChanged()` seam, round2 writes) are already in place, so no
refactor precedes this — it is all additive.

## 1. Migration `00062_lenses.sql`

- **`lenses`** — id identity PK, `user_id`, `name`, `position`
  (display order only — drain order in 022 lives on
  `org_members.position`), `created_at`, `unique (id, user_id)`
  (composite FK target for 022's `org_members.lens_id`). No
  `parent_lens_id` yet — inheritance is the parked answer to
  lens-wide reserves, a one-column add when demand shows.
- **`lens_rules`** — id, `lens_id` FK cascade, `kind` check
  `include|exclude|reserve`, `subject_uuid` nullable (NULL = all),
  `quality_min`/`quality_max` 0–1000, `max_quantity > 0`, `unit`
  check `scu|count`, `position` (precedence within the lens).
- **RLS**: `lenses` pattern A (own rows); `lens_rules` pattern B
  (parent-exists — the `craft_preset_values` precedent).
- **`lens_share`** — `lens_id` PK FK cascade, `user_id`, `slug`
  unique (8–64 chars, client-minted ~72-bit base64url), `payload`
  jsonb nullable, `snapshot_at`, `game_version_id`, `revoked_at`,
  `created_at`. Born in the FINAL 027e shape (00051 snapshot +
  00052 tombstone lessons baked in from day one): the payload is a
  **frozen snapshot of what the lens exposed at share time**, the
  slug survives stop/revive, stopping drops only the payload.
- **`shared_lens(p_slug)`** — SECURITY DEFINER, anon-exec, the only
  anonymous door (no table enumeration via PostgREST); returns
  payload + owner handle (00016) + `snapshot_at` + pinned
  game_version, or a tombstone marker.
- **Hygiene**: explicit Data API grants (00061 rule);
  `rls-audit` whitelist edits in the same commit — AUTH_WRITE +3
  tables, SECDEF +1 function, each consciously reviewed.
- **Caps** (5 lenses / 30 rules) are client-enforced; a DB backstop
  has no cheap declarative form and waits for 022's `join_org`-style
  checks.
- Apply to hosted dev + prod immediately (standing rule).

## 2. Engine — `web/src/lib/lensExposure.ts` (pure, fixture-tested)

A lens is a pure outbound filter (spec, 2026-10-23): one
self-contained function, **no stage machinery, no cross-lens
state**. Smaller than the feasibility sketch.

- **`lensExposure(rules, freeStock)`** — free stock = holdings
  minus wishlist reservations (`reservedByHolding` from the
  untouched existing path; wishlist always first). Applies
  include/exclude in rule order, then this lens's `reserve` rules
  withhold best-quality-first within each rule's floor.
- **Output**: exposure rows (subject, quality, qty, unit —
  locations aggregated away) + the withheld amounts for the
  preview. No `leakedByHolding` in 021 — the exclusive drain is
  022's contribution pipeline (per org in `org_members.position`
  order, calling this same function on the remaining pool).
- Deterministic order + `round2` on every emitted quantity — 022's
  reconciler diff correctness will inherit this.
- **Fixtures**: two overlapping lenses expose the same stock
  independently (no interaction); exclude carving a hole in a broad
  include; quality windows at the edges; quantity caps in both
  units; reserve floor best-first within one lens; wishlist-first
  precedence; determinism (same input twice = identical output).

## 3. Hooks — `web/src/lib/api/lenses.ts` + `lensShare.ts`

- `queryKeys.lenses(userId)` factory replaces the reserved comment
  (the `['org', …]` prefix stays reserved).
- `useLenses()` — lenses + rules, `fetchAllPages`, ordered;
  mutations: create/rename/delete/reorder lens, rule CRUD +
  reorder; the 5/30 caps enforced in the mutations with plain
  error copy.
- `useLensExposure(lensId, versionId)` — free stock from
  `useHoldings` + `useWishlistReservations`, then `lensExposure` in
  a `useMemo`. **`useWishlistReservations` and its contract stay
  byte-identical** — the invariant "the allocator sees ALL
  holdings" holds because lenses filter its *output*, never its
  input.
- `lensShare.ts` mirrors `api/share.ts` one-for-one
  (`useLensShare`, `useShareLens` create-or-refresh,
  `useStopSharingLens`, `useSharedLens`); generalize only if a
  third share surface ever appears.

## 4. UI — Materials page + public page

- **Lens strip on MaterialsPage**: chips next to the filter row —
  picking a lens views the table *through* it (its exposure, with
  withheld amounts visible as locked lines, same visual grammar as
  reservations); a manage affordance opens the editor.
- **Lens editor dialog**: name; ordered rule rows (kind, subject
  via the existing `Autocomplete` over materials+items, quality
  window, cap + unit, reorder/remove); live **"what this lens
  exposes" preview** with totals; **WTS copy** (feed exposure rows to
  `buildWtsText` — it is already pure); **Share controls** in the
  027e UX (share / refresh snapshot / stop, copy link).
- **Lens priority** = chip order, reordered in the manage view.
- **Public page** route `/l/:slug` — `SharedLensPage` mirroring
  `SharedShipPage`: "what ⟨handle⟩ can spare", subject/quality/qty
  table with names resolved against the pinned catalog version,
  snapshot age line, tombstone and never-existed states.
- **Glossary**: formally claim **Lens** (spec 002 used the word
  casually for the inventory's primary view — the ubiquitous
  language now owns it).

## 5. Untouched

Trade (deferred by spec), desktop, all org tables,
`reservations.ts`, the wishlist allocator's behavior.

## Checkpoints

Docker `tsc -b` with `TSC_EXIT` echo; targeted vitest files
(`lensAllocation.test.ts`, existing `wishlistAllocation` suite must
stay green); `rls-audit` in tools/data-sync after the migration.

## Addendum — UI rework + kinds (2026-10-23, same day)

Per user feedback on the first build (spec §"UI rework + lens kinds"):
migration 00063 adds `lenses.kind` (materials-only buildable);
`materialsLensStock()` gates the engine's input to the crafting
shelf; `LensesPage` (route `/storage/lenses`, Storage tab after
History) replaces `LensDialog` as the management home, with the
empty-state primer, PageHelp, and a tinted TierTable preview
(TierTable grew optional per-cell `tint`/`hint`); MaterialsPage
keeps only the view-through chips + aperture icon on the grid title
row, CTA link when no lenses exist.
