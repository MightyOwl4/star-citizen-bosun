/**
 * UEX price sync (feature 008) — run by the 12h GH Actions cron and
 * by hand: `npm run sync:prices`. Fetch-everything-first, then one
 * transactional replace: any failure leaves the previous prices
 * intact. Without UEX_API_TOKEN it skips gracefully (exit 0) so the
 * workflow stays green until the token is registered.
 *
 * UEX only carries game uuids for equipment items — commodity rows
 * resolve to our catalog by name (against the latest complete game
 * version's materials), guided by UEX's raw/refined flags.
 */
import { makePool } from '../src/db.ts';
import {
  buildUuidResolver,
  fetchUex,
  mapCommodities,
  mapMarketAverages,
  mapTerminalPrices,
  resolveCommodityAverages,
  writePrices,
  type CatalogMaterial,
} from '../src/uex.ts';

const token = process.env.UEX_API_TOKEN;
if (!token) {
  console.warn('[prices] UEX_API_TOKEN not set — skipping sync');
  process.exit(0);
}

const [marketRaw, terminalsRaw, commoditiesRaw] = await Promise.all([
  fetchUex('marketplace_prices_averages_all', token),
  fetchUex('commodities_prices_all', token),
  fetchUex('commodities', token),
]);

const { averages, uuidById, linkByItemId, flagsById } = mapCommodities(commoditiesRaw);
const market = mapMarketAverages(marketRaw);

const pool = makePool();
try {
  const catalog = await pool.query<CatalogMaterial>(`
    select distinct on (uuid) uuid, name, kind from materials
    where game_version_id = (
      select id from game_versions where status = 'complete'
      order by id desc limit 1
    )
  `);
  const resolve = buildUuidResolver(catalog.rows, linkByItemId);
  const resolvedMarket = market.map((r) => ({ ...r, item_uuid: resolve(r) }));
  const resolvedAverages = resolveCommodityAverages(averages, catalog.rows, flagsById);
  const commodityUuidById = new Map(
    resolvedAverages
      .filter((a) => a.commodity_uuid)
      .map((a) => [a.uex_commodity_id, a.commodity_uuid!]),
  );
  for (const [id, uuid] of uuidById) commodityUuidById.set(id, uuid);
  const terminals = mapTerminalPrices(terminalsRaw, commodityUuidById);

  const counts = await writePrices(pool, resolvedMarket, terminals, resolvedAverages);
  const unresolved = resolvedMarket.filter((r) => r.item_uuid === null).length;
  console.log(
    `[prices] synced — market ${counts.market} (${unresolved} unresolved), ` +
      `terminals ${counts.terminals}, commodities ${counts.commodities}`,
  );
} finally {
  await pool.end();
}
