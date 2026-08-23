# 027 — Fleet loadout: tasks

- [x] T01 Sync: `fetchCatalogItems` + `mergeCatalogItems` for the v1 port
      types; enrich skips them; fixture + normalize test. Forced LIVE
      re-sync on hosted 2026-08-23 (93 catalog items added).
- [x] T02 Migration 00045: `fleet_loadout` (own rows via ship) +
      `move_holding` RPC; rls-audit AUTH_WRITE += fleet_loadout.
- [x] T03 Web data: `VehiclePortRow`/`VehicleStatRow` + hooks, loadout
      hooks (`useLoadout`, `useEquipPort`, `useUnequipPort`), query keys.
- [x] T04 Pure libs: `lib/loadout.ts` (port fit, view, candidates,
      aboard), `lib/locationNames.ts` (+ tests).
- [x] T05 `ShipPage` + `EquipDialog` + `UnequipDialog`; route; Fleet
      cards navigate; Stash location breakdown names ships; smoke test.
- [ ] T06 Apply 00045 to hosted; user smoke on the Prospector (equip a
      crafted shield from Stash → "aboard" on Stash → delete blocked →
      unequip to a location → delete).
