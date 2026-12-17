import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import { loadMarketState, writeMarketDay } from '../src/market-db.ts';
import { runMarketDay, type FetchedListing, type SnapshotRow } from '../src/market.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_market_test';
let pool: ReturnType<typeof makePool>;

const IRON = 'aaaaaaaa-0000-4000-8000-000000000001';
const ITEM = 5918;

const listing = (id: number, over: Partial<FetchedListing> = {}): FetchedListing => ({
  id_listing: id, uex_item_id: ITEM, commodity_uuid: IRON, id_category: 36,
  user_username: `seller${id}`, operation: 'sell', unit: 'scu', title: 'Iron 907Q',
  description: null, quality: 907, price: 4_000_000, price_old: null, is_sold_out: false,
  availability: null, date_added: '2026-08-20T10:00:00.000Z',
  date_expiration: '2026-10-20T10:00:00.000Z', ...over,
});
const snap = (id: number, listingId: number, seen_on: string, price: number): SnapshotRow => ({
  uex_history_id: id, id_listing: listingId, uex_item_id: ITEM, commodity_uuid: IRON,
  operation: 'sell', unit: 'scu', currency: 'UEC', quality: 907, price, game_version: '4.9',
  star_system_code: 'ST', seen_on,
});

describe('market day round-trip', () => {
  beforeAll(async () => {
    const adminUrl = process.env.DATABASE_URL;
    if (!adminUrl) throw new Error('DATABASE_URL is not set');
    const admin = makePool(adminUrl);
    await admin.query(`drop database if exists ${TEST_DB} with (force)`);
    await admin.query(`create database ${TEST_DB}`);
    await admin.end();
    pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
    await applyMigrations(pool, MIGRATIONS);
    await pool.query("insert into pu_versions (version, seen_at) values ('4.9', '2026-07-20T00:00:00Z')");
  });
  afterAll(async () => { await pool.end(); });

  it('writes a day, then the next day reads the state back and re-classifies', async () => {
    const day1 = '2026-08-22';
    const state1 = await loadMarketState(pool, [ITEM], day1);
    expect(state1.puVersions).toEqual([{ version: '4.9', seen_at: '2026-07-20T00:00:00.000Z' }]);
    const snaps1 = [snap(1, 1, day1, 4_000_000), snap(2, 2, day1, 4_400_000), snap(3, 3, day1, 4_200_000)];
    const out1 = runMarketDay({
      today: day1, fetchedListings: [listing(1), listing(2), listing(3)],
      priorListings: [], priorObservations: [], snapshots: snaps1, puVersions: state1.puVersions,
      materialNameByUuid: new Map([[IRON, 'Iron']]), bracketAverage: new Map(), overrides: { allow: [], deny: [] },
    });
    const c1 = await writeMarketDay(pool, day1, { snapshots: snaps1, ...out1 });
    expect(c1).toMatchObject({ snapshots: 3, listings: 3, observations: 3, sellers: 3, estimates: 1 });

    // day 2: listing 1 cuts its price, listing 2 sells out, listing 3 vanishes
    const day2 = '2026-08-23';
    const state2 = await loadMarketState(pool, [ITEM], day2);
    expect(state2.priorListings.map((l) => [l.id_listing, l.first_seen])).toEqual([[1, day1], [2, day1], [3, day1]]);
    expect(state2.priorObservations).toHaveLength(3);
    expect(state2.snapshots).toHaveLength(3);
    const snaps2 = [snap(4, 1, day2, 3_500_000)];
    const out2 = runMarketDay({
      today: day2,
      fetchedListings: [listing(1, { price: 3_500_000 }), listing(2, { is_sold_out: true })],
      priorListings: state2.priorListings, priorObservations: state2.priorObservations,
      snapshots: [...state2.snapshots, ...snaps2], puVersions: state2.puVersions,
      materialNameByUuid: state2.materialNameByUuid, bracketAverage: state2.bracketAverage,
      overrides: { allow: [], deny: [] },
    });
    await writeMarketDay(pool, day2, { snapshots: snaps2, ...out2 }, { commodityUuids: [IRON], since: day1 });

    const rows = await pool.query(
      `select id_listing::int as id_listing, reliability, reason, sold_out_on::text as sold_out_on, last_seen::text as last_seen
         from market_listings order by id_listing`,
    );
    expect(rows.rows).toEqual([
      { id_listing: 1, reliability: 'reliable', reason: 'price_cut', sold_out_on: null, last_seen: day2 },
      { id_listing: 2, reliability: 'unreliable', reason: 'sold_out', sold_out_on: day2, last_seen: day2 },
      { id_listing: 3, reliability: 'reliable', reason: 'quick_sale', sold_out_on: null, last_seen: day1 },
    ]);
    const n = await pool.query('select count(*)::int as n from market_listing_snapshots');
    expect(n.rows[0].n).toBe(4); // append-only, no duplicates
    const est = await pool.query(
      'select quality, price_per_scu::float as p, blend_window, unreliable, reason from market_price_estimates',
    );
    expect(est.rows).toHaveLength(1);
    expect(est.rows[0]).toMatchObject({ quality: 907, blend_window: 'week' });
    // 064: an SCU good says so, and unit_price mirrors the old column
    const unit = await pool.query(
      'select unit, unit_price::float as u, price_per_scu::float as p from market_price_estimates',
    );
    expect(unit.rows[0].unit).toBe('scu');
    expect(unit.rows[0].u).toBe(unit.rows[0].p);
    const listed = await pool.query(
      `select native_unit, unit_price::float as u, price_per_scu::float as p
         from market_listings where id_listing = 1`,
    );
    expect(listed.rows[0]).toEqual({ native_unit: 'scu', u: 3_500_000, p: 3_500_000 });
    const stats = await pool.query('select seen_on::text as d, n_reliable from market_daily_stats order by seen_on');
    expect(stats.rows.map((r) => r.d)).toEqual([day1, day2]);
    // the recompute window replaces: a day with no kept points vanishes
    await writeMarketDay(pool, day2, { snapshots: [], listings: [], observations: [], sellers: [], dailyStats: [], estimates: [] },
      { commodityUuids: [IRON], since: day2 });
    const after = await pool.query('select seen_on::text as d from market_daily_stats order by seen_on');
    expect(after.rows.map((r) => r.d)).toEqual([day1]);
  });

  it('064: native units and tier bids are replaced each run; a piece good round-trips', async () => {
    const GEM = 'bbbbbbbb-0000-4000-8000-000000000002';
    const GEM_ITEM = 7001;
    const day = '2026-08-24';
    const gems = [11, 12, 13].map((id, i) => listing(id, { uex_item_id: GEM_ITEM, commodity_uuid: GEM,
      id_category: 87, unit: 'unit', title: 'Dolivine 901Q', quality: 901, price: 75_000 + i * 5_000 }));
    const bid = listing(14, { uex_item_id: GEM_ITEM, commodity_uuid: GEM, id_category: 87, unit: 'unit',
      operation: 'buy', title: 'WTB Dolivine 800q-899q', quality: 800, price: 30_000 });
    const snaps: SnapshotRow[] = gems.map((g, i) => ({ ...snap(100 + i, g.id_listing, day, g.price),
      uex_item_id: GEM_ITEM, commodity_uuid: GEM, unit: 'unit', quality: 901 }));
    const state = await loadMarketState(pool, [GEM_ITEM], day);
    expect(state.materials).toEqual([]); // no catalog in this test DB
    const out = runMarketDay({
      today: day, fetchedListings: [...gems, bid], priorListings: state.priorListings,
      priorObservations: state.priorObservations, snapshots: snaps, puVersions: state.puVersions,
      materialNameByUuid: new Map([[GEM, 'Dolivine (Mineral)']]), bracketAverage: new Map(),
      overrides: { allow: [], deny: [] }, nativeUnits: new Map([[GEM, 'piece']]),
    });
    await writeMarketDay(pool, day, {
      snapshots: snaps, ...out,
      nativeUnits: [{ commodity_uuid: GEM, unit: 'piece', rule: 'gem' }],
    });
    const est = await pool.query(
      `select unit, unit_price::float as u from market_price_estimates where commodity_uuid = $1`, [GEM]);
    expect(est.rows).toEqual([{ unit: 'piece', u: 80_000 }]);
    const stats = await pool.query('select unit from market_daily_stats where commodity_uuid = $1', [GEM]);
    expect(stats.rows).toEqual([{ unit: 'piece' }]);
    const bids = await pool.query('select id_listing::int as id, tier, unit, price::float as price from market_tier_bids');
    expect(bids.rows).toEqual([{ id: 14, tier: 4, unit: 'piece', price: 30_000 }]);
    const nu = await pool.query('select unit, rule from market_native_units');
    expect(nu.rows).toEqual([{ unit: 'piece', rule: 'gem' }]);
    // the next day reads the piece columns back
    const next = await loadMarketState(pool, [GEM_ITEM], '2026-08-25');
    expect(next.priorListings.find((l) => l.id_listing === 11)).toMatchObject({ native_unit: 'piece', unit_price: 75_000, price_per_scu: null });
    expect(next.dailyStats.find((d) => d.commodity_uuid === GEM)?.unit).toBe('piece');
    // anon reads the published tables
    await pool.query('set role anon');
    const anon = await pool.query('select count(*)::int as n from market_tier_bids');
    await pool.query('reset role');
    expect(anon.rows[0].n).toBe(1);
  });
});
