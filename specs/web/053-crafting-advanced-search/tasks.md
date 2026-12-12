# 053 — tasks

In dependency order. Each T ends with its targeted tests green and
`tsc -b` clean.

- [x] **T1** `lib/craftUses.ts`: `Use`, `buildUses`, `matchUses`,
  `summarize` + `tests/lib/craftUses.test.ts` (matching, rank, include /
  exclude, summary).
- [x] **T2** `coverage` in the same module + its tests (min quality,
  shared material, "up to" count).
- [x] **T3** `useUrlTableState`: `setParam`, `clearAll` keeps `adv`.
- [x] **T4** `FilterBar`: `extra` slot and per-select `disabledReason`.
- [x] **T5** `CraftAdvancedSearch` with the Picked source only (picker,
  rank, property chips) + component test.
- [x] **T6** `CraftUseSummary` + component test.
- [x] **T7** `CraftingPage`: wire T1–T6 — uses on rows, matched cell
  highlight, rank sort, `mat` hand-over on open / close.
- [x] **T8** `lib/api/craftStock.ts`: My Materials and lens sources;
  signed-out gating in the form.
- [x] **T9** Coverage mark, Fully covered toggle, "up to ~N" on rows.
- [x] **T10** PageHelp paragraph on the Crafting page; check the page in
  the browser at 1500 px (Borase: 83 recipes, 10 Coolant Rating).
- [ ] **D1** Changelog entry (with the release that carries it).
