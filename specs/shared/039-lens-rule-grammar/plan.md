# 039 — plan

Spec: `spec.md` (CLARIFIED 2026-11-06). Everything is strictly
additive; every existing lens must evaluate byte-identically, which
the test plan treats as a first-class property, not a hope.

## Shape of the change

| Layer | Change | Size |
|---|---|---|
| supabase | one migration (00079): 4 columns in, `subject_uuid` out | small |
| engine (`lensExposure.ts`) | subject matching, `each` scope, `all-but` walk | ~60 lines |
| api (`lenses.ts`) | row↔spec mapping for the new fields | small |
| web UI | shared `SubjectPicker` + `QuantityControl`, wired into BOTH rule editors | the real work |
| desktop / daemon | none (daemon later imports the same engine +1 param) | — |

## 1. Migration `00079_lens_rule_grammar.sql`

On `lens_rules`:

- `add column subject_uuids uuid[]` — null/empty = everything (unless
  category). Backfill `set subject_uuids = array[subject_uuid] where
  subject_uuid is not null`, then `drop column subject_uuid`.
- `add column subject_category text
  check (subject_category in ('Ore', 'Mineral'))` — raw
  `materials.category` values; the editor labels them mineables /
  harvestables. Check: category and uuids are mutually exclusive.
- `add column all_but boolean not null default false` —
  check `(kind = 'include' or all_but = false)`.
- `add column quantity_scope text not null default 'total'
  check (quantity_scope in ('total', 'each'))`.

No new table → no new grants (00061 hygiene unaffected). RLS policies
untouched (row ownership unchanged). House rules: apply to audit →
hosted dev → prod immediately, with `_migrations` ledger rows at each
hand-applied stop.

**Org parity is free at this layer**: org lenses live in the same
`lenses`/`lens_rules` tables; the columns serve both.

## 2. Engine — `web/src/lib/lensExposure.ts`

`LensRuleSpec` gains: `subjectUuids: string[] | null`,
`subjectCategory: string | null`, `allBut?: boolean`,
`quantityScope?: 'total' | 'each'`.

`lensExposure()` gains one parameter: `categoryBySubject:
Map<string, string>` (canonical subject uuid → `materials.category`),
built by callers from the catalog they already load (same join
`aggregateCraftingMaterials` makes). Category rules resolve against
it at evaluation time — spec locked 5.

- **matches()**: uuids present → Set membership on `canon(subject)`;
  category present → `categoryBySubject.get(canon(row)) === category`;
  neither → everything (today).
- **`each` scope (reserve)**: rows are already sorted
  subject-first — the keep loop resets `want` at each canonical
  subject boundary instead of draining one counter.
- **`all-but` (include)**: at the rule's chain position, per scope
  group (total: the whole match; each: per canonical subject):
  withhold `min(matched left, N)` best-quality-first using the same
  mechanism as reserve (so the N is protected from every later
  rule — spec locked 1), then expose the remainder. Both step kinds
  carry the one ruleIndex; trace vocabulary unchanged
  (`withheld` + `exposed`).
- **Unit guard**: a `total`/`all-but` quantity over a
  unit-heterogeneous match does NOT throw — the rule no-ops with a
  trace marker (strive-to-work: a lens must never crash a share
  payload build). The editor prevents the state; the guard is for
  rows that drift into mixing later (e.g. a category gaining a
  piece-counted member in a future version).

Effective-unit derivation (gems count as pieces) is already inside
the engine since 0.9.0 — `each` and the guard both key off it.

## 3. API mapping — `web/src/lib/api/lenses.ts`

`LensRuleRow`, `toRuleSpecs()`, `NewLensRule` and the save path carry
the four fields. `toRuleSpecs` is the single row→spec seam, so the
daemon inherits the mapping for free when 037 lands.

## 4. UI — shared controls, two consumers

Today LensesPage (inline rule rows) and OrgLenses (`RuleEditor`) are
separate implementations. 039 does NOT unify them; it extracts just
the two new controls as shared components, consumed by both:

- **`SubjectPicker`** (`web/src/components/SubjectPicker/`):
  segmented — *everything* | *category* (mineables / harvestables) |
  *materials* (chips multi-select over the catalog picker that
  exists today). Single-select is the one-chip case; no special
  mode.
- **`QuantityControl`**: quantity box + (include only) mode toggle
  *up to / all but* + scope toggle *total / each*. Owns the
  mixed-unit rule (spec clarified 2): on a unit-heterogeneous
  subject selection, scope locks to `each` (or uncapped) with a
  hint; `total` re-enables when the selection is homogeneous. Unit
  word next to the box follows the effective unit (SCU / pcs /
  "each its own" on mixed).

Preview/trace panes need no changes (same step vocabulary); the
WTS dialog and share pages need none (computed exposure only, and
shares never hint at reserves — spec clarified 5).

## 5. Tests (engine-first, table-driven in `web/tests/lib/`)

1. **Byte-identity regression**: a corpus of pre-039 rule specs
   (defaults only) over fixture stock — exposure and trace deep-equal
   the pre-change snapshots.
2. all-but: basic; protected-from-later-expose ("all but 2" then
   "expose everything" — the 2 stay home); all-but × each; all-but
   with window.
3. reserve each: multi-material fill; the razor case (0.5 over
   0.3@970 + 0.3@907 → 0.5 withheld split, 0.1 free) pinned as a
   named regression.
4. subjects: multi-uuid set match (incl. item→commodity canon);
   category match; category + new-material-in-version resolution
   (map-driven, no version machinery needed in the test).
5. unit guard: mixed-unit total → no-op + trace marker; mixed-unit
   each → per-unit quantities.
6. UI smoke: QuantityControl scope-locking on mixed selection.

## 6. Order of work

1. Engine + tests (pure, no schema needed — specs are in-memory).
2. Migration, applied audit → dev → prod (+ ledger rows).
3. API mapping + save path.
4. SubjectPicker / QuantityControl, wired into LensesPage then
   OrgLenses.
5. Full-suite pass; changelog entry (minor release: grammar is
   user-visible).

## Risks / notes

- `subject_uuid` drop is the only destructive step; the backfill and
  drop ride one transaction, and `toRuleSpecs` flips in the same
  release — old clients still running against the new schema would
  fail to read rules, so this ships web-first-then-migrate is NOT
  possible: migrate and deploy together (standard for this repo's
  static-hosting + instant-promote flow).
- OrgLensShareSync / share payloads: unchanged shape (computed
  exposure), but the engine's new parameter threads through
  `OrgLenses`, `LensesPage`, `LensShareSync`, `OrgLensShareSync`,
  and `SharedLensPage` preview callers — mechanical, listed in
  tasks so none is missed.
- A category rule's exposure may change on a game-version bump with
  no lens edit (spec locked 5, desired). The share page's "as of"
  already covers the observable effect.
