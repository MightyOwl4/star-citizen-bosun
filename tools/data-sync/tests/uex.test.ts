import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import {
  buildUuidResolver,
  mapCommodities,
  mapMarketAverages,
  mapTerminalPrices,
  normalizeCommodityName,
  resolveCommodityAverages,
  writePrices,
} from '../src/uex.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_uex_test';
let pool: ReturnType<typeof makePool>;

const STILERON = 'aaaaaaaa-0000-4000-8000-000000000001';
const STILERON_RAW = 'aaaaaaaa-0000-4000-8000-000000000002';
const WEAPON = 'cccccccc-0000-4000-8000-000000000001';

const catalog = [
  { uuid: STILERON, name: 'Stileron (Metal)', kind: 'refined' },
  { uuid: STILERON_RAW, name: 'Stileron (Ore) (UnrefinedOres)', kind: 'raw_resource' },
];

const marketFixture = [
  // equipment item: carries its own game uuid, prices as STRINGS
  // exactly as UEX serves them
  { id_item: 3, item_uuid: WEAPON, item_name: 'Omnisky IX Cannon',
    quality_tier: 0, operation: 'sell', currency: 'UEC', unit: 'unit',
    listings_count: 1, price_avg: '50000', price_avg_week: '50000',
    price_avg_month: '50000', game_version: '4.9' },
  // commodity: NO uuid (the live reality) — resolves by name via the
  // commodity link
  { id_item: 10, item_uuid: null, item_name: 'Stileron', quality_tier: 2,
    operation: 'sell', currency: 'UEC', unit: 'SCU', listings_count: 14,
    price_avg: '800000', price_avg_week: '810000', price_avg_month: '790000',
    game_version: '4.9' },
  // duplicate key with weaker evidence — must lose
  { id_item: 10, item_uuid: null, item_name: 'Stileron', quality_tier: 2,
    operation: 'sell', currency: 'USD', unit: 'SCU', listings_count: 1,
    price_avg: '5' },
  // out-of-range tier — dropped
  { id_item: 10, item_uuid: null, quality_tier: 9, operation: 'buy',
    listings_count: 2, price_avg: '100' },
  // unparseable garbage — skipped, not fatal
  { nonsense: true },
];

const commoditiesFixture = [
  { id: 5, uuid: null, id_item: 10, name: 'Stileron', is_raw: 0,
    price_buy: 0, price_sell: '120000' },
  { id: 7, uuid: null, id_item: 11, name: 'Stileron (Ore)', is_raw: 1,
    price_buy: null, price_sell: '9000' },
  { id: 6, uuid: null, id_item: null, name: 'Mystery', price_buy: null, price_sell: null },
];

const terminalsFixture = [
  { id: 900, id_commodity: 5, id_terminal: 70, commodity_name: 'Stileron',
    terminal_name: 'Ruin Station', quality: null, price_buy: 0,
    price_sell: '120000', scu_sell_stock: 400 },
  { id: 901, id_commodity: 5, id_terminal: 71, commodity_name: 'Stileron',
    terminal_name: 'Area 18', quality: 500, price_buy: 0,
    price_sell: '150000', scu_sell_stock: 20 },
  { id: 902, id_commodity: 999, id_terminal: 70, commodity_name: 'Unknown',
    terminal_name: 'Ruin Station', price_buy: 1, price_sell: 2 },
];

describe('normalizeCommodityName', () => {
  it('strips classifying suffixes', () => {
    expect(normalizeCommodityName('Stileron (Metal)')).toBe('stileron');
    expect(normalizeCommodityName('Stileron (Ore) (UnrefinedOres)')).toBe('stileron');
    expect(normalizeCommodityName('Stileron')).toBe('stileron');
  });
});

describe('mapping + resolution', () => {
  it('keeps commodity rows without uuids; coerces string prices; dedupes by evidence', () => {
    const rows = mapMarketAverages(marketFixture);
    expect(rows).toHaveLength(2);
    const stileron = rows.find((r) => r.uex_item_id === 10)!;
    expect(stileron.item_uuid).toBeNull();
    expect(stileron.listings_count).toBe(14);
    expect(stileron.price_avg).toBe(800000);
  });

  it('resolves commodities via the item link with raw/refined awareness', () => {
    const { linkByItemId } = mapCommodities(commoditiesFixture);
    const resolve = buildUuidResolver(catalog, linkByItemId);
    const rows = mapMarketAverages(marketFixture);
    const resolved = rows.map((r) => ({ ...r, item_uuid: resolve(r) }));
    // equipment keeps its own uuid
    expect(resolved.find((r) => r.uex_item_id === 3)!.item_uuid).toBe(WEAPON);
    // refined commodity → refined material
    expect(resolved.find((r) => r.uex_item_id === 10)!.item_uuid).toBe(STILERON);
    // a raw-flagged link resolves to the raw form
    const rawRow = resolve({
      item_uuid: null, item_name: null, uex_item_id: 11, quality_tier: 1,
      operation: 'sell', listings_count: 1, price_avg: 1, price_avg_week: null,
      price_avg_month: null, currency: null, unit: null, game_version: null,
    });
    expect(rawRow).toBe(STILERON_RAW);
  });

  it('the name decides raw vs refined before kind (Iron (Metal) is kind raw_resource in the wiki)', () => {
    const IRON = 'dddddddd-0000-4000-8000-000000000001';
    const IRON_ORE = 'dddddddd-0000-4000-8000-000000000002';
    const ironCatalog = [
      { uuid: IRON_ORE, name: 'Iron (Ore) (UnrefinedOres)', kind: 'raw_resource' },
      { uuid: IRON, name: 'Iron (Metal)', kind: 'raw_resource' },
    ];
    const { linkByItemId } = mapCommodities([
      { id: 44, uuid: null, id_item: 5918, name: 'Iron', is_raw: 0, price_buy: null, price_sell: null },
      { id: 45, uuid: null, id_item: 5919, name: 'Iron (Ore)', is_raw: 1, price_buy: null, price_sell: null },
    ]);
    const resolve = buildUuidResolver(ironCatalog, linkByItemId);
    const row = (id: number) => ({
      item_uuid: null, item_name: null, uex_item_id: id, quality_tier: 1, operation: 'sell' as const,
      listings_count: 1, price_avg: 1, price_avg_week: null, price_avg_month: null, currency: null,
      unit: null, game_version: null,
    });
    expect(resolve(row(5918))).toBe(IRON);
    expect(resolve(row(5919))).toBe(IRON_ORE);
  });

  it('fills commodity averages by name; unknown names stay null', () => {
    const { averages, flagsById } = mapCommodities(commoditiesFixture);
    const resolved = resolveCommodityAverages(averages, catalog, flagsById);
    expect(resolved.find((a) => a.uex_commodity_id === 5)!.commodity_uuid).toBe(STILERON);
    expect(resolved.find((a) => a.uex_commodity_id === 7)!.commodity_uuid).toBe(STILERON_RAW);
    expect(resolved.find((a) => a.uex_commodity_id === 6)!.commodity_uuid).toBeNull();
  });

  it('terminals resolve via the commodity uuid map', () => {
    const rows = mapTerminalPrices(terminalsFixture, new Map([[5, STILERON]]));
    expect(rows).toHaveLength(3);
    expect(rows[0].commodity_uuid).toBe(STILERON);
    expect(rows[0].price_sell).toBe(120000);
    expect(rows[1].quality).toBe(500);
    expect(rows[2].commodity_uuid).toBeNull();
  });
});

describe('writePrices', () => {
  beforeAll(async () => {
    const adminUrl = process.env.DATABASE_URL;
    if (!adminUrl) throw new Error('DATABASE_URL is not set');
    const admin = makePool(adminUrl);
    await admin.query(`drop database if exists ${TEST_DB} with (force)`);
    await admin.query(`create database ${TEST_DB}`);
    await admin.end();
    pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
    await applyMigrations(pool, MIGRATIONS);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('replaces all three tables transactionally', async () => {
    const { averages, linkByItemId, flagsById } = mapCommodities(commoditiesFixture);
    const resolve = buildUuidResolver(catalog, linkByItemId);
    const market = mapMarketAverages(marketFixture).map((r) => ({
      ...r,
      item_uuid: resolve(r),
    }));
    const resolvedAverages = resolveCommodityAverages(averages, catalog, flagsById);
    const terminals = mapTerminalPrices(terminalsFixture, new Map([[5, STILERON]]));

    const counts = await writePrices(pool, market, terminals, resolvedAverages);
    expect(counts).toEqual({ market: 2, terminals: 3, commodities: 3 });

    // second run replaces, not accumulates
    await writePrices(pool, market, terminals, resolvedAverages);
    const n = await pool.query('select count(*)::int as n from terminal_commodity_prices');
    expect(n.rows[0].n).toBe(3);

    const m = await pool.query(
      'select price_avg::float as p from market_price_averages where item_uuid = $1',
      [STILERON],
    );
    expect(m.rows[0].p).toBe(800000);
  });
});
