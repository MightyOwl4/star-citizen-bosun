# 032 — tasks

- [x] T01 Spec docs (this folder).
- [x] T02 `lib/holdingKind.ts` + `components/Segmented` +
      `tests/lib/holdingKind.test.ts`.
- [x] T03 Transfer box: kind switch, name filter, pinned loaded rows;
      `tests/pages/NewTransitDialog.test.tsx`.
- [x] T04 Transfer buttons on Materials / Stash / Commodities
      (TabStrip action slot widened; missing queries added).
- [x] T05 History data layer: material rows in `useHoldingHistory`,
      kind + unit-aware rows in `lib/history.ts`; extend
      `tests/lib/history.test.ts`.
- [x] T06 HistoryView kind switch + `kind` URL param + copy; extend
      `tests/pages/HistoryView.test.tsx`.
- [ ] T07 tsc + targeted suites green; changelog entry at wrap-up;
      user smoke: busy-location transfer (switch kinds, search, load
      then filter out — pinned, submit), Transfer from Commodities
      preselects commodities, History shows a refinery yield with an
      SCU delta and filters by kind.
