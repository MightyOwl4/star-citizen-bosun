# 033 — tasks

- [x] T01 Spec docs (this folder) + supersede note on 017.
- [x] T02 `materialKindOf` + `tradableItems` extraction + tests.
- [x] T03 TradeDialog sell side: kind switch, name filter, pinned
      takes (both sources).
- [x] T04 TradeDialog buy side: kind-driven pools, item lines at
      fixed q500, commodity lines at q0.
- [x] T05 Chooser screen (`initialMode: null`), `TradeLauncher`,
      Trade button on the three shelves; TradePage pass-through.
- [x] T06 `tests/pages/TradeDialog.test.tsx` + helper test extensions.
- [ ] T07 tsc + targeted suites green; changelog 0.6.9; user smoke:
      shelf Trade → chooser → sell a stash item (kind switch + pin);
      buy an item (q500 fixed, prefill) and see it in Stash, the
      trade log and History; commodity buy lands q0; material flow
      unchanged.
