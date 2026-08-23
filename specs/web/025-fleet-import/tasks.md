# 025 — Fleet import: tasks

- [x] T01 `VehicleRow.slug` + select; `lib/fleetImport.ts` (parse,
      `isFlyableHull`, ranked resolver, `labelSaysMore`, count-merge
      planner) + 9 tests.
- [x] T02 AddShipDialog: flyable hulls only (no concept rows, no
      reward variants), sorted by name.
- [x] T03 ImportFleetDialog (file read in-browser, preview add /
      present / not imported, sequential adds) + Fleet page "Import…"
      button. Dry run on the user's 2026-06-19 export against the live
      catalog: 16/19 matched, Liberator / Arrastra Nocturne / Galaxy
      reported as unknown, no noise titles.
- [x] T04 tsc + targeted vitest green; vite build green.
- [ ] T05 user smoke: import the real file through the dialog.
