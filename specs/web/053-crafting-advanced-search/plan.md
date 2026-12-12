# 053 — plan

Web only. No migration, no new query: every table the feature reads
(`blueprint_slots`, `blueprint_slot_options`, `blueprint_slot_modifiers`,
`crafting_properties`, holdings, lenses) is already loaded by the
Crafting library or the lens code.

## Shape

```
CraftingPage
 ├─ FilterBar            (+ "Advanced" button, + disabled material select)
 ├─ CraftAdvancedSearch  (new — the roll-down form)
 ├─ CraftUseSummary      (new — the per-material line with drill-downs)
 └─ table                (matched cells highlighted, coverage mark, rank sort)
```

All logic is pure and lives in one new module; the components only
render it.

## `web/src/lib/craftUses.ts` (new, pure)

- `Use` — `{ bpUuid, slotOrdinal, subjectUuid, kind, quantity,
  minQuality, props: string[], rank: StatTier }`. One per slot OPTION
  (not per slot): the material facet already looks at every option.
  `props` are the slot's distinct `property_key`s (the data carries two
  modifier rows per slot — the quality bands — so they are de-duplicated).
  `rank` is the best `tierOf(itemType, key)` across `props`; a slot with
  no modifiers is tertiary with no props.
- `buildUses(blueprints, items, options, modifiers)` → `Map<bpUuid, Use[]>`.
- `UseQuery` — `{ subjects: Set<string> | null, rank: 'any' | 'primary' |
  'secondary', include: Set<string>, exclude: Set<string> }`.
- `matchUses(uses, query)` → the uses that pass. Rules from the spec:
  subject in the set; rank filter on the use's rank; include = the use
  moves at least one included prop; exclude = drop the use when every
  prop it moves is excluded (so "not Integrity" hides Integrity-only
  uses but keeps a slot that moves Integrity and something else).
  Exclude is applied after include.
- `summarize(matchedBySubject, propName)` → per subject: recipe count,
  then `{ propKey, rank, recipes }[]` ordered by rank then count. Rank
  in the summary is the best rank the property has across the counted
  recipes (Integrity is secondary on a shield, tertiary on a cooler).
- `coverage(slotsOfBp, usesOfBp, stock)` → `{ covered, total, crafts }`.
  `stock` is `Map<subjectUuid, Array<{ quality, quantity }>>`. A slot is
  covered when some option has stock ≥ its quantity at quality ≥ its
  `minQuality`. `crafts` (only when covered === total): pick per slot
  the option with the most eligible stock, sum the demand per subject
  across the slots that picked it, `min floor(stock / demand)`. An upper
  estimate by design — the row says "up to".

## Stock sources — `web/src/lib/api/craftStock.ts` (new)

`useCraftStock(source, versionId)` → the `stock` map above, or `null`
for Picked.

- **My Materials** — `materialsLensStock(freeStock(holdings, reserved,
  boxes), materials, itemCommodity)`: the exact composition
  `useLensExposure` starts from, so reservations and box locks are
  respected by the one function that already answers that (043).
- **A lens** — `useLensExposure(toRuleSpecs(...), versionId).exposed`.
  Lens list from `useLenses()`, filtered with `lensesOfKind(…,
  'materials')`.
- Gem items are mapped to their commodity uuid (`itemCommodity`) the way
  the lens code does, so a held gem matches the recipe's subject.

## URL state

Added to the existing search params (all optional, absent = default):

| param | meaning |
|---|---|
| `adv=1` | form open |
| `src` | `pick` (default) · `mine` · `lens:<id>` |
| `m` | picked subject uuids, comma-separated (max 5, the lens cap) |
| `rank` | `primary` · `secondary` |
| `prop` / `xprop` | included / excluded property keys, comma-separated |
| `cov=1` | fully covered only |

`useUrlTableState` gains a small `setParam(key, value)` so list params
reuse its replace-and-reset-page behaviour. `clearAll` already drops
everything; it will keep `adv` so clearing does not fold the form.
Closing the form removes the advanced params; if exactly one material
was picked it is handed back to the simple `mat` facet.

## Components

- **FilterBar** — two small additions: an optional `extra` node rendered
  before Clear (the Advanced button, lit when the form is open), and an
  optional `disabledReason` per select (the material select while the
  form is open: disabled, tooltip "set in advanced search").
- **CraftAdvancedSearch** (`components/CraftAdvancedSearch/`) — source
  (`Segmented`: Picked / My Materials / Lens + a lens select), the
  material picker, rank (`Segmented`), property chips with a
  three-state click (off → include → exclude), the Fully covered
  toggle. The picker reuses `SubjectPicker` with its category buttons
  switched off (`quickCategories={[]}`); candidates are every subject
  that appears in a slot option. Property chips are offered from the
  uses of the rows that pass the STANDARD filters, so they follow
  type/subtype.
- **CraftUseSummary** (`components/CraftUseSummary/`) — one line per
  subject, counts as buttons that set `prop`; a subject name is a button
  that narrows to that subject (stock sources). Folds after five
  subjects.

## CraftingPage changes

- `rows` gain `uses` (from `buildUses`) and keep `ingredients` per slot.
- When the form is active: `matched = matchUses(row.uses, query)`; the
  row is visible when `matched` is non-empty (and covered, if `cov`).
  The ingredient cell of a matched slot shows the MATCHED option (it may
  not be the slot's first option) and gets the highlight class.
- Sort: best matched rank, then name.
- Coverage mark in the name cell next to the readout, stock sources
  only.
- The `mat` facet is skipped in `facetMatches` while the form is open.

## Tests (`web/tests`)

- `lib/craftUses.test.ts` — a Borase-shaped fixture (shell / case /
  impeller / frame): match by subject, rank filter, include, exclude
  semantics on a multi-prop slot, summary counts and ordering, coverage
  with min quality, craft count with one material in two slots.
- `components/CraftAdvancedSearch.test.tsx` — three-state chips, source
  switch disables the picker, signed-out sources disabled.
- `components/CraftUseSummary.test.tsx` — counts render, click sets the
  filter.

## Risks

- **Row count with a stock source.** A full shelf matches most of the
  library; the summary could run long. Hence the fold and the
  most-recipes-first order.
- **Craft count honesty.** Alternative options make the exact answer an
  assignment problem; the estimate is labelled "up to" and the
  workbench stays the place for an exact craft.
