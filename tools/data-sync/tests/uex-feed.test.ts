/**
 * The UEX monitor's feed (072): the mapping of a listing, what is
 * kept, what counts as new, and one tick against a fake UEX and a real
 * database (migration 00128). Own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import { FEED_MIN_ROWS, knownListingIds, mapFeedListing, newFeedRows, noteFeedFailure, runFeedTick } from '../src/uex-feed.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_uex_feed_test';
const ANN = '00000000-0000-4000-8000-0000000072f1';

/** a row shaped like UEX's answer (probed 2026-12-25) */
const raw = (over: Record<string, unknown> = {}) => ({
  id: 5001, id_category: 36, id_item: 101, id_star_system: 68, operation: 'sell', type: 'item',
  slug: 'wts-iron-1000q-abc', title: 'WTS Iron 1000q', unit: 'scu', price: '4200', currency: 'aUEC',
  location: 'Lorville', quality: 1000, in_stock: 3, is_sold_out: 0, date_added: 1798200000,
  user_username: 'someone', ...over,
});

describe('mapFeedListing', () => {
  it('keeps what a hit shows, in the table\'s own types', () => {
    expect(mapFeedListing(raw())).toEqual({
      listing_id: 5001, slug: 'wts-iron-1000q-abc', title: 'WTS Iron 1000q', operation: 'sell',
      uex_item_id: 101, id_category: 36, id_star_system: 68, unit: 'scu', price: 4200, currency: 'aUEC',
      quality: 1000, location: 'Lorville', listed_at: new Date(1798200000 * 1000),
    });
  });

  it('goods wanted to sell or to buy only; nothing sold out', () => {
    expect(mapFeedListing(raw({ type: 'service' }))).toBeNull();
    expect(mapFeedListing(raw({ type: 'contract' }))).toBeNull();
    expect(mapFeedListing(raw({ operation: 'rent' }))).toBeNull();
    expect(mapFeedListing(raw({ operation: 'trade' }))).toBeNull();
    expect(mapFeedListing(raw({ is_sold_out: 1 }))).toBeNull();
    expect(mapFeedListing(raw({ operation: 'buy' }))?.operation).toBe('buy');
  });

  it('a row without an id, a slug or a title is not a listing', () => {
    expect(mapFeedListing(raw({ id: 0 }))).toBeNull();
    expect(mapFeedListing(raw({ slug: '' }))).toBeNull();
    expect(mapFeedListing(raw({ title: null }))).toBeNull();
    expect(mapFeedListing(null)).toBeNull();
    expect(mapFeedListing('listing')).toBeNull();
  });

  it('"no quality", "no price" and "no place" are null, never zero', () => {
    const r = mapFeedListing(raw({ quality: 0, price: '0', id_star_system: 0, id_item: 0, location: '', currency: null }))!;
    expect(r).toMatchObject({ quality: null, price: null, id_star_system: null, uex_item_id: null, location: null, currency: null });
    expect(mapFeedListing(raw({ quality: 1500 }))!.quality).toBeNull();
    expect(mapFeedListing(raw({ quality: '874' }))!.quality).toBe(874);
  });

  it('long free text is cut, not refused', () => {
    expect(mapFeedListing(raw({ title: 'x'.repeat(900) }))!.title).toHaveLength(300);
  });
});

describe('newFeedRows', () => {
  it('new is an id not seen before — also one that enters below the top', () => {
    const answer = [raw({ id: 5003 }), raw({ id: 5002 }), raw({ id: 4990 }), raw({ id: 5003 })];
    const rows = newFeedRows(answer, new Set([5002]));
    // oldest first, the repeat once, the known one not at all
    expect(rows.map((r) => r.listing_id)).toEqual([4990, 5003]);
  });
});

describe('runFeedTick', () => {
  let pool: ReturnType<typeof makePool>;
  let answer: unknown[] = [];
  let status = 200;
  let calls: Array<{ url: string; auth: string | null }> = [];
  const fakeUex = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization') });
    return new Response(JSON.stringify({ status: 'ok', data: answer }), { status });
  }) as typeof fetch;
  /** padding: UEX always answers hundreds of rows; these are never kept */
  const filler = () => Array.from({ length: FEED_MIN_ROWS }, (_, i) => raw({ id: 100 + i, type: 'service' }));

  beforeAll(async () => {
    const adminUrl = process.env.DATABASE_URL;
    if (!adminUrl) throw new Error('DATABASE_URL is not set');
    const admin = makePool(adminUrl);
    await admin.query(`drop database if exists ${TEST_DB} with (force)`);
    await admin.query(`create database ${TEST_DB}`);
    await admin.end();
    pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
    await applyMigrations(pool, MIGRATIONS);
    await pool.query(`insert into users (id, handle) values ($1, 'feed-ann')`, [ANN]);
  });
  afterAll(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query('delete from uex_watches');
    await pool.query('delete from uex_feed_listings');
    await pool.query(`update uex_feed_state set read_at = null, ok = true, new_rows = 0, note = null`);
    status = 200;
    calls = [];
  });

  it('writes what is new once, notes the read, and runs the watches', async () => {
    const w = await pool.query(`insert into uex_watches (user_id, uex_item_id) values ($1, 101) returning id`, [ANN]);
    await pool.query(`update uex_watch_state set checked_at = now() - interval '31 minutes' where watch_id = $1`, [w.rows[0].id]);

    const known = await knownListingIds(pool);
    answer = [raw({ id: 5002, title: 'WTS Iron second' }), raw({ id: 5001 }), ...filler()];
    expect(await runFeedTick(pool, known, 'app-token', fakeUex)).toEqual({ read: FEED_MIN_ROWS + 2, fresh: 2, hits: 2 });
    expect(calls).toEqual([{ url: expect.stringMatching(/\/marketplace_listings$/), auth: 'Bearer app-token' }]);
    // seq follows the order the listings were made
    expect((await pool.query('select listing_id from uex_feed_listings order by seq')).rows.map((r) => Number(r.listing_id))).toEqual([5001, 5002]);
    const state = (await pool.query('select ok, new_rows, read_at from uex_feed_state')).rows[0];
    expect(state).toMatchObject({ ok: true, new_rows: 2 });
    expect(state.read_at).not.toBeNull();

    // the same answer again: nothing new, nothing written
    expect(await runFeedTick(pool, known, 'app-token', fakeUex)).toMatchObject({ fresh: 0, hits: 0 });
    expect((await pool.query('select count(*)::int n from uex_feed_listings')).rows[0].n).toBe(2);
  });

  it('a restart remembers through the table, not through memory', async () => {
    answer = [raw({ id: 5001 }), ...filler()];
    await runFeedTick(pool, new Set(), undefined, fakeUex);
    // a fresh process: empty memory, seeded from the table
    const known = await knownListingIds(pool);
    expect([...known]).toEqual([5001]);
    answer = [raw({ id: 5002 }), raw({ id: 5001 }), ...filler()];
    expect((await runFeedTick(pool, known, undefined, fakeUex)).fresh).toBe(1);
    // and with no memory at all the table's own rule holds
    expect((await runFeedTick(pool, new Set(), undefined, fakeUex)).fresh).toBe(0);
    expect(calls.every((c) => c.auth === null)).toBe(true);
  });

  it('an odd answer is a failure, and writes nothing', async () => {
    answer = [raw({ id: 5001 })]; // UEX never answers one row to an unfiltered read
    await expect(runFeedTick(pool, new Set(), 't', fakeUex)).rejects.toThrow(/only 1 rows/);
    status = 503;
    await expect(runFeedTick(pool, new Set(), 't', fakeUex)).rejects.toThrow(/-> 503/);
    expect((await pool.query('select count(*)::int n from uex_feed_listings')).rows[0].n).toBe(0);
    await noteFeedFailure(pool, new Error('GET marketplace_listings -> 503'));
    expect((await pool.query('select ok, note from uex_feed_state')).rows[0]).toEqual({
      ok: false, note: 'Error: GET marketplace_listings -> 503',
    });
  });
});
