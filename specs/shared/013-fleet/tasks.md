# Feature 013 — Fleet stage 1 · tasks

Dependency-ordered.

- [x] T1 Migrations: `00029_vehicles.sql` (vehicles + vehicle_ports,
      public-read game data), `00030_fleet.sql` (fleet, own-rows RLS);
      rls-audit AUTH_WRITE += fleet.
- [x] T2 tools: `vehicleSchema` (+ page schema) in source.ts;
      `fetchAllVehicles` with mixed-build guard in fetch.ts.
- [x] T3 tools: `normalizeVehicles` (en_EN labels, µSCU→SCU, image,
      curated stats, ports) + fixture test.
- [x] T4 tools: db.ts inserts + vehicle fingerprints/diff; cli.ts wiring
      (both enrich paths); tools suite green.
- [x] T5 tools: dev-sandbox sync run — verify vehicles/ports rows land.
- [x] T6 web: `useVehicles` (crafting api) + `lib/api/fleet.ts` CRUD.
- [x] T7 web: FleetPage + AddShipDialog + nav/route + ship icon.
- [x] T8 web: AddItemDialog "your ships" group + insurance reminder;
      ItemsPage ship-name resolution.
- [x] T9 Full web + tools suites green; typecheck + build.
