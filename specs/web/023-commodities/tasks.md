# 023 — Commodities: tasks

- [ ] T01 materialFamily.ts extraction; aggregateCraftingMaterials
      adopts it (behavior-neutral; materials api tests green)
- [ ] T02 commodities.ts: isCommodity + aggregateCommodities +
      splitLocationCells (depends T01)
- [ ] T03 tests/lib/commodities.test.ts (depends T02)
- [ ] T04 CommoditiesView + module.scss (depends T02)
- [ ] T05 AddCommoditiesDialog + module.scss (depends T02)
- [ ] T06 CommoditiesPage + module.scss (depends T04, T05)
- [ ] T07 wiring: StorageTabs tab, App.tsx route, Settings copy,
      changelog 0.4.8 (depends T06)
- [ ] T08 tests/pages/CommoditiesView.test.tsx (depends T04)
- [ ] T09 full verification pass (tsc + targeted vitest) + user smoke
