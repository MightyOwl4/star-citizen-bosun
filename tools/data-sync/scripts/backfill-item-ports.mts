/**
 * In-place gear-port backfill — `npm run sync:item-ports [-- --channel LIVE]`.
 *
 * item_ports used to hold ship-component ports only (the 027 catalog
 * pass); regular syncs now bank every enriched item's ports too (034:
 * armor mounts, weapon rails, backpack slots). This script retrofits
 * the CURRENT complete version without waiting for the next wiki
 * build: it fetches detail payloads for the version's non-catalog
 * items (throttled — minutes, not seconds) and replaces their
 * item_ports rows per item. Re-runnable; failed fetches keep their
 * old rows.
 */
import { parseArgs } from 'node:util';
import { makePool, refreshItemPorts, type Channel } from '../src/db.ts';
import { fetchDetails, fetchItemDetail } from '../src/fetch.ts';
import { CATALOG_ITEM_TYPES } from '../src/normalize.ts';

const { values: args } = parseArgs({
  options: { channel: { type: 'string', default: 'LIVE' } },
});
const channel = args.channel as Channel;

const pool = makePool();
try {
  const v = await pool.query(
    `select id, build from game_versions
      where channel = $1 and status = 'complete' order by id desc limit 1`,
    [channel],
  );
  if (!v.rows[0]) {
    console.error(`[item-ports] no complete ${channel} version — nothing to backfill`);
    process.exit(1);
  }
  const versionId = Number(v.rows[0].id);
  // catalog types are skipped: their list payloads carried ports at
  // sync time, so their rows are already right
  const items = await pool.query(
    `select uuid from items
      where game_version_id = $1 and (type is null or type <> all($2::text[]))
      order by uuid`,
    [versionId, [...CATALOG_ITEM_TYPES]],
  );
  console.log(
    `[item-ports] version ${versionId} (${channel} ${v.rows[0].build}): ` +
      `fetching ${items.rowCount} item details (throttled)…`,
  );
  const details = await fetchDetails(
    items.rows.map((r: { uuid: string }) => r.uuid),
    fetchItemDetail,
  );
  const r = await refreshItemPorts(pool, versionId, details);
  console.log(
    `[item-ports] ${details.size} details fetched; item_ports ${r.before} → ${r.after}`,
  );
} finally {
  await pool.end();
}
