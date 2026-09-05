# 034 — tasks

- [x] T01 Spec docs (this folder).
- [x] T02 cli.ts: append gear ports from enrich details (catalog uuids
      excluded).
- [x] T03 `refreshItemPorts` in db.ts + `scripts/backfill-item-ports.mts`
      + npm `sync:item-ports`.
- [x] T04 db.test.ts: backfill replaces per-item, unfetched items keep
      rows, untyped ports dropped.
- [x] T05 typecheck + tools suite green; backfill run against prod
      LIVE v19 (item_ports 812 → 6,845); dive done — findings in the
      2026-09-05 session report (torso mount ladder 4/6/8 mags by
      class, legs carry the uniform holster+knife+gadget+4-consumable
      kit, arms carry nothing, undersuits port whole armor pieces).
