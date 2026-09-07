/**
 * In-place catalog retrofit — `npm run sync:catalog-items [-- --channel LIVE]`.
 *
 * When CATALOG_ITEM_TYPES grows (035 added the FPS gear types), the
 * current complete version is missing every non-craftable item of the
 * new types until the next wiki build. This script pulls the catalog
 * listings for ALL catalog types, inserts the items the version lacks
 * (classified + image-measured, like a regular sync would), and
 * replaces their ports. Re-runnable; existing items are never touched.
 */
import { parseArgs } from 'node:util';
import { makePool, mergeCatalogItemsInPlace, type Channel } from '../src/db.ts';
import { fetchCatalogItems } from '../src/fetch.ts';
import {
  classifyItems,
  extractItemPorts,
  mergeCatalogItems,
  normalize,
  CATALOG_ITEM_TYPES,
} from '../src/normalize.ts';
import { loadKnownImageDims, measureImages } from '../src/images.ts';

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
    console.error(`[catalog-items] no complete ${channel} version — nothing to retrofit`);
    process.exit(1);
  }
  const versionId = Number(v.rows[0].id);

  console.log(`[catalog-items] pulling catalog listings (${CATALOG_ITEM_TYPES.length} types)…`);
  // page drift during a long listing pull can repeat a record, and
  // (item, ordinal) is the ports primary key — first occurrence wins
  const records = [
    ...new Map((await fetchCatalogItems(CATALOG_ITEM_TYPES)).map((r) => [r.uuid, r])).values(),
  ];
  const snapshot = normalize(String(v.rows[0].build), []);
  mergeCatalogItems(snapshot, records);
  snapshot.itemPorts = extractItemPorts(records);
  const unmapped = classifyItems(snapshot);
  if (unmapped.size) {
    const list = [...unmapped].map(([t, n]) => `${t}×${n}`).join(', ');
    console.log(`[catalog-items] taxonomy: unmapped item types kept as-is: ${list}`);
  }

  const known = await loadKnownImageDims(pool, channel);
  const measured = await measureImages(snapshot, known);
  console.log(
    `[catalog-items] ${records.length} records; image dims: ${measured.reused} reused, ` +
      `${measured.fetched} fetched` +
      (measured.failed > 0 ? `, ${measured.failed} failed (left null)` : ''),
  );

  const r = await mergeCatalogItemsInPlace(pool, versionId, snapshot);
  console.log(
    `[catalog-items] version ${versionId} (${channel} ${v.rows[0].build}): ` +
      `+${r.itemsAdded} items; item_ports ${r.portsBefore} → ${r.portsAfter}`,
  );
} finally {
  await pool.end();
}
