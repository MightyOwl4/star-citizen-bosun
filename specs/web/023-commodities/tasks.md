# 023 — Commodities: tasks

- [x] T01 materialFamily.ts extraction; aggregateCraftingMaterials
      adopts it (behavior-neutral; materials api tests green)
- [x] T02 commodities.ts: isCommodity + aggregateCommodities +
      splitLocationCells (depends T01)
- [x] T03 tests/lib/commodities.test.ts (depends T02)
- [x] T04 CommoditiesView + module.scss (depends T02)
- [x] T05 add flow — SIMPLIFIED during implementation: no separate
      dialog; BulkAddDialog gained a fixedMaterialQuality stamp prop
      (the fixedItemQuality twin), commodities pass SHOP_QUALITY
- [x] T06 CommoditiesPage + module.scss (depends T04, T05)
- [x] T07 wiring: StorageTabs tab, App.tsx route, Settings copy,
      changelog 0.4.8 (depends T06)
- [x] T08 tests/pages/CommoditiesView.test.tsx (depends T04)
- [ ] T09 tsc + targeted vitest GREEN (25 tests); user smoke pending
