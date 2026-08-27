# 030 — Inventory edit & delete · empty ports: tasks

- [x] T01 Migration 00056: nullable `fleet_loadout.item_uuid` (= empty),
      `empty_ports_of_holding` trigger, `set_holding()` RPC. Prod + dev.
- [x] T02 `useSetHolding`; `EditHoldingsDialog` (one line per holding,
      dirty → Save, bin + confirm, Save all; "on <ship>").
- [x] T03 Pencil next to the pin on the three views opens it; the
      by-location dialogs stay read-only; commodity rows carry `entries`.
- [x] T04 Fleet: unequip → empty row; equip dialog "Stock" restore;
      nullable item across loadout/share/ship pages; invariants skip empty.
- [x] T05 Tests (loadout empty row, HoldingEditor, commodities fixture),
      rls-audit SECDEF, changelog 0.6.6.
- [ ] T06 Smoke in the app: edit a material's quality → merge; delete an
      equipped unit → port empty; unequip → empty; Stock → restored.
