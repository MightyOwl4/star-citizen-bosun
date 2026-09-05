# 034 — tasks

- [x] T01 Spec docs (this folder).
- [x] T02 cli.ts: append gear ports from enrich details (catalog uuids
      excluded).
- [x] T03 `refreshItemPorts` in db.ts + `scripts/backfill-item-ports.mts`
      + npm `sync:item-ports`.
- [x] T04 db.test.ts: backfill replaces per-item, unfetched items keep
      rows, untyped ports dropped.
- [ ] T05 typecheck + tools suite green; run the backfill against prod
      LIVE; dive on the landed data (coverage by gear type) for the FPS
      section prep.
