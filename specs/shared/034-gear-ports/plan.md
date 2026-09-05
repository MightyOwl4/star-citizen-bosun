# 034 — plan

Two paths, both landing in `item_ports`:

1. **Sync-forward** (`tools/data-sync/src/cli.ts`): the enrich stage
   already fetches every non-catalog item's detail payload, which
   carries `ports` with no extra request. Run the existing
   `extractItemPorts` over those details and append to
   `snapshot.itemPorts`. Exclude uuids covered by the component-catalog
   pass — their list payloads contributed ports already and
   `(game_version_id, item_uuid, ordinal)` is the primary key.

2. **Backfill** (`scripts/backfill-item-ports.mts`, npm
   `sync:item-ports`): for the latest complete version of a channel,
   fetch details for its non-catalog-type items (throttled) and call
   `refreshItemPorts` (new, `src/db.ts`) — one transaction deleting
   and re-inserting rows only for the items actually fetched, so a
   failed fetch keeps its old rows. Mirrors the `sync:crafting`
   in-place pattern.

Web reads need nothing new: `item_ports` is already public-read and
paged. The FPS section consumes it later under its own spec.

Test: `tests/db.test.ts` — seed + partial second pass against the
fixture version (real PG, like the other db tests).
