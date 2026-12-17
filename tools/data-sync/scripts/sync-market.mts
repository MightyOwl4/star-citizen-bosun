/**
 * UEX market listings sync (feature 024) — daily, after UEX's 00:09
 * UTC listing snapshot: `npm run sync:market`. Per catalog material
 * with a UEX item id, fetch yesterday's history rows and the latest
 * listings, merge into our own forever-kept history, classify, blend,
 * and publish the estimates. Fail-soft per item (a bad item logs and
 * the sweep continues); without UEX_API_TOKEN it skips (exit 0).
 *
 * Throttled under UEX's 120/min quota. The first run on an empty
 * snapshot table backfills UEX's whole ~30-day window.
 *
 * 064 flags:
 *   --dry-run            compute, print the before/after, write nothing
 *   --recompute-history  restate EVERY stored day of the piece goods
 *                        (not the 45-day window) — once: their days
 *                        were kept per SCU. An SCU good keeps its
 *                        stored days: each was judged with the
 *                        listings and prices of its own time, and a
 *                        restatement today would judge an old orphan
 *                        against today's prices
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePool } from '../src/db.ts';
import { addDays, mapHistoryRows, mapListingRows, runMarketDay, type SellerOverrides } from '../src/market.ts';
import { SNAPSHOT_WINDOW_DAYS, loadMarketState, writeMarketDay } from '../src/market-db.ts';
import { marketDiff, type PublishedEstimate } from '../src/market-diff.ts';
import { nativeUnits } from '../src/native-unit.ts';
import {
  buildUuidResolver,
  fetchUex,
  mapCommodities,
  type CatalogMaterial,
} from '../src/uex.ts';

const token = process.env.UEX_API_TOKEN;
if (!token) {
  console.warn('[market] UEX_API_TOKEN not set — skipping sync');
  process.exit(0);
}

const CALL_GAP_MS = 650; // ≈ 92 calls/min
const BACKFILL_DAYS = 35;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const today = (process.env.MARKET_TODAY ?? new Date().toISOString()).slice(0, 10);
const overrides: SellerOverrides = JSON.parse(
  readFileSync(fileURLToPath(new URL('../market-sellers.json', import.meta.url)), 'utf8'),
);

const curatedPieces: string[] = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../shared/vocab/commodity-units.json', import.meta.url)),
    'utf8',
  ),
).pieces;
const dryRun = process.argv.includes('--dry-run');
const recomputeHistory = process.argv.includes('--recompute-history');

const pool = makePool();
try {
  const commoditiesRaw = await fetchUex('commodities', token);
  const { linkByItemId } = mapCommodities(commoditiesRaw);
  const catalog = await pool.query<CatalogMaterial>(`
    select distinct on (uuid) uuid, name, kind from materials
    where game_version_id = (
      select id from game_versions where status = 'complete'
      order by id desc limit 1
    )
  `);
  const resolve = buildUuidResolver(catalog.rows, linkByItemId);
  const uuidByItem = new Map<number, string>();
  for (const [itemId] of linkByItemId) {
    const uuid = resolve({
      item_uuid: null, item_name: null, uex_item_id: itemId, quality_tier: 0,
      operation: 'sell', listings_count: 0, price_avg: null, price_avg_week: null,
      price_avg_month: null, currency: null, unit: null, game_version: null,
    });
    if (uuid) uuidByItem.set(itemId, uuid);
  }
  const itemIds = [...uuidByItem.keys()].filter((id) => id > 0).sort((a, b) => a - b);

  const empty = await pool.query<{ n: number }>(
    'select count(*)::int as n from market_listing_snapshots',
  );
  const since = empty.rows[0].n === 0 ? addDays(today, -BACKFILL_DAYS) : addDays(today, -1);
  console.log(`[market] ${itemIds.length} materials, history since ${since}`);

  const snapshots = [];
  const fetchedListings = [];
  let failed = 0;
  for (const itemId of itemIds) {
    try {
      const hist = await fetchUex(
        `marketplace_prices_history?id_item=${itemId}&date_start=${since}`,
        token,
      );
      snapshots.push(...mapHistoryRows(hist, uuidByItem));
      await sleep(CALL_GAP_MS);
      const listings = await fetchUex(`marketplace_listings?id_item=${itemId}`, token);
      fetchedListings.push(...mapListingRows(listings, uuidByItem));
    } catch (e) {
      failed += 1;
      console.warn(`[market] item ${itemId} failed: ${(e as Error).message}`);
    }
    await sleep(CALL_GAP_MS);
  }

  const state = await loadMarketState(pool, itemIds, today);
  const units = nativeUnits(state.materials, curatedPieces);
  const pieceUuids = [...units].filter(([, u]) => u.unit === 'piece').map(([uuid]) => uuid);
  const isPiece = new Set(pieceUuids);
  // a restatement must not lean on the days it is about to replace
  const priorStats = recomputeHistory
    ? state.dailyStats.filter((d) => !isPiece.has(d.commodity_uuid))
    : state.dailyStats;
  if (recomputeHistory) {
    const whole = await loadMarketState(pool, itemIds, today, { allSnapshots: true });
    const windowed = new Set(state.snapshots.map((s) => s.uex_history_id));
    state.snapshots.push(
      ...whole.snapshots.filter(
        (s) => s.commodity_uuid !== null && isPiece.has(s.commodity_uuid) && !windowed.has(s.uex_history_id),
      ),
    );
  }
  const storedIds = new Set(state.snapshots.map((s) => s.uex_history_id));
  const allSnapshots = [...state.snapshots, ...snapshots.filter((s) => !storedIds.has(s.uex_history_id))];
  const out = runMarketDay({
    today,
    fetchedListings,
    priorListings: state.priorListings,
    priorObservations: state.priorObservations,
    snapshots: allSnapshots,
    puVersions: state.puVersions,
    materialNameByUuid: state.materialNameByUuid,
    bracketAverage: state.bracketAverage,
    overrides,
    dailyStats: priorStats,
    lifetimeListings: state.lifetimeListings,
    nativeUnits: new Map([...units].map(([uuid, u]) => [uuid, u.unit])),
  });
  if (dryRun) {
    const before = await pool.query<PublishedEstimate>(
      `select commodity_uuid, quality, operation, unit,
              coalesce(unit_price, price_per_scu)::float as unit_price, unreliable
         from market_price_estimates`,
    );
    const priorFlagged = await pool.query<{ n: number }>(
      'select count(*)::int as n from market_sellers where coalesce(flagged_manual, flagged_auto)',
    );
    console.log(
      marketDiff({
        before: before.rows,
        after: out.estimates,
        listings: out.listings,
        sellersFlaggedBefore: priorFlagged.rows[0].n,
        sellersFlaggedAfter: out.sellers.filter((s) => s.flagged_manual ?? s.flagged_auto).length,
        sellers: out.sellers.length,
        tierBids: out.tierBids.length,
        nameByUuid: state.materialNameByUuid,
        units,
      }),
    );
    console.log(`[market] ${today} — DRY RUN, nothing written` + (failed ? `; ${failed} items failed` : ''));
    await pool.end();
    process.exit(0);
  }
  const counts = await writeMarketDay(
    pool,
    today,
    { snapshots, ...out, nativeUnits: [...units.values()] },
    [
      { commodityUuids: [...new Set(uuidByItem.values())], since: addDays(today, -SNAPSHOT_WINDOW_DAYS) },
      ...(recomputeHistory ? [{ commodityUuids: pieceUuids, since: '1970-01-01' }] : []),
    ],
  );
  const flagged = out.sellers.filter((s) => s.flagged_manual ?? s.flagged_auto).length;
  console.log(
    `[market] ${today} — snapshots ${counts.snapshots}, listings ${counts.listings} ` +
      `(${counts.observations} observed today), sellers ${counts.sellers} (${flagged} storefront), ` +
      `daily stats ${counts.dailyStats}, estimates ${counts.estimates} ` +
      `(${out.estimates.filter((e) => e.unit === 'piece').length} per piece), ` +
      `tier bids ${out.tierBids.length}` +
      (recomputeHistory ? ' — PIECE GOODS\' HISTORY RECOMPUTED' : '') +
      (failed ? `; ${failed} items failed` : ''),
  );
} finally {
  await pool.end();
}
