/**
 * Integration tests for migration 00128 (072 UEX monitor): the rules a
 * watch is saved under (count and pace by tier, 7-day expiry), the
 * tier flag (raised once, never lowered), the matcher (every filter,
 * the cursor, the pace, the trims) and who may see what. Runs in its
 * own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_uex_monitor_test';
const ANN = '00000000-0000-4000-8000-0000000072a1';
const BOB = '00000000-0000-4000-8000-0000000072b2';
const IRON = 101;

let pool: ReturnType<typeof makePool>;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
  await pool.query('grant usage on schema auth to authenticated');
  await pool.query(`insert into users (id, handle) values ($1, 'mon-ann'), ($2, 'mon-bob')`, [ANN, BOB]);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from uex_watches');
  await pool.query('delete from uex_feed_listings');
  await pool.query('delete from user_tiers');
  await pool.query('delete from logbook_events');
});

type Q = (sql: string, params?: unknown[]) => Promise<any>;

async function as<T>(role: 'anon' | 'authenticated', uid: string | null, fn: (q: Q) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    if (uid) await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const out = await fn((sql, params) => client.query(sql, params));
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

let nextListing = 9000;
/** a listing lands in the feed, as the box writes it */
async function listing(over: Record<string, unknown> = {}): Promise<number> {
  const row = {
    listing_id: nextListing++, slug: 'wts-iron', title: 'WTS Iron 1000q', operation: 'sell',
    uex_item_id: IRON, id_star_system: 68, unit: 'scu', price: 4200, currency: 'aUEC',
    quality: 1000, location: 'Lorville', ...over,
  };
  const cols = Object.keys(row);
  await pool.query(
    `insert into uex_feed_listings (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(row),
  );
  return row.listing_id as number;
}

/** a watch saved by its owner through the API role */
const watch = (uid: string, over: Record<string, unknown> = {}): Promise<number> =>
  as('authenticated', uid, async (q) => {
    const row = { user_id: uid, uex_item_id: IRON, ...over };
    const cols = Object.keys(row);
    const r = await q(
      `insert into uex_watches (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      Object.values(row),
    );
    return Number(r.rows[0].id);
  });

/** the watch's last check is moved into the past, so it is due */
const age = (id: number, minutes: number) =>
  pool.query(`update uex_watch_state set checked_at = now() - make_interval(mins => $2) where watch_id = $1`, [id, minutes]);

const run = async (): Promise<number> => (await pool.query('select run_uex_watches() as n')).rows[0].n;
const hitsOf = async (id: number) =>
  (await pool.query('select listing_id, seen_at, title from uex_watch_hits where watch_id = $1 order by listing_id', [id])).rows;
const tier = (uid: string, t: number) =>
  pool.query(`insert into user_tiers (user_id, tier) values ($1, $2) on conflict (user_id) do update set tier = $2`, [uid, t]);

// ---- saving a watch ---------------------------------------------------

it('a watch lives 7 days; Renew is an update that cannot reach further', async () => {
  const id = await watch(ANN);
  const left = async () =>
    (await pool.query(`select extract(epoch from expires_at - now()) / 86400 as d from uex_watches where id = $1`, [id])).rows[0].d;
  expect(Number(await left())).toBeCloseTo(7, 1);
  // a client asks for a year
  await as('authenticated', ANN, (q) => q(`update uex_watches set expires_at = now() + interval '365 days' where id = $1`, [id]));
  expect(Number(await left())).toBeCloseTo(7, 1);
  // pausing is expiring now
  await as('authenticated', ANN, (q) => q(`update uex_watches set expires_at = now() where id = $1`, [id]));
  expect(Number(await left())).toBeLessThan(0.01);
  // and an insert cannot bring its own expiry
  const far = await watch(ANN, { expires_at: '2099-01-01' });
  expect(Number((await pool.query(`select extract(epoch from expires_at - now()) / 86400 as d from uex_watches where id = $1`, [far])).rows[0].d)).toBeCloseTo(7, 1);
});

it('something must narrow a watch: an item, or three letters', async () => {
  await expect(watch(ANN, { uex_item_id: null })).rejects.toThrow(/uex_watches_narrow/);
  await expect(watch(ANN, { uex_item_id: null, words: 'ab' })).rejects.toThrow(/uex_watches_narrow/);
  await expect(watch(ANN, { uex_item_id: null, words: 'iron' })).resolves.toBeGreaterThan(0);
  await expect(watch(ANN, { quality_min: 900, quality_max: 800 })).rejects.toThrow(/uex_watches_quality_order/);
  await expect(watch(ANN, { pace_min: 5 })).rejects.toThrow(/pace_min/);
});

it('the number of watches follows the tier: 3, 10, 20', async () => {
  for (let i = 0; i < 3; i++) await watch(ANN);
  await expect(watch(ANN)).rejects.toThrow(/watch limit reached: 3 watches at tier 1/);
  await tier(ANN, 2);
  for (let i = 0; i < 7; i++) await watch(ANN);
  await expect(watch(ANN)).rejects.toThrow(/10 watches at tier 2/);
  await tier(ANN, 3);
  for (let i = 0; i < 10; i++) await watch(ANN);
  await expect(watch(ANN)).rejects.toThrow(/20 watches at tier 3/);
  // another player's count is their own
  await expect(watch(BOB)).resolves.toBeGreaterThan(0);
});

it('the immediate pace is tier 3 only, on insert and on update', async () => {
  await expect(watch(ANN, { pace_min: 1 })).rejects.toThrow(/immediate pace needs tier 3/);
  const id = await watch(ANN, { pace_min: 15 });
  await expect(
    as('authenticated', ANN, (q) => q('update uex_watches set pace_min = 1 where id = $1', [id])),
  ).rejects.toThrow(/immediate pace needs tier 3/);
  await tier(ANN, 3);
  await expect(watch(ANN, { pace_min: 1 })).resolves.toBeGreaterThan(0);
});

// ---- the tier flag ----------------------------------------------------

it('a new account is tier 1, and the answer says why', async () => {
  const r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 1, holds: false, active_weeks: 0, desktop_weeks: 0 });
  expect((await pool.query('select count(*)::int n from user_tiers')).rows[0].n).toBe(0);
});

it('tier 3: the desktop app sent something on 2 days in each of the last 4 weeks', async () => {
  const send = (daysAgo: number, key: string) =>
    pool.query(
      `insert into logbook_events (user_id, occurred_at, received_at, kind, payload, event_key)
       values ($1, now(), now() - make_interval(days => $2), 'location', '{}', $3)`,
      [ANN, daysAgo, key],
    );
  // three weeks of two days each: not yet
  for (const [i, d] of [1, 2, 8, 9, 15, 16].entries()) await send(d, `evt-three-${i}`);
  let r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 1, desktop_weeks: 3 });
  // the fourth week has one day only: still not
  await send(22, 'evt-four-a');
  r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 1, desktop_weeks: 3 });
  await send(23, 'evt-four-b');
  r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 3, desktop_weeks: 4 });
});

it('an old log imported in one go is one desktop day, not many', async () => {
  // 30 events that HAPPENED over a month, all received today
  for (let i = 0; i < 30; i++) {
    await pool.query(
      `insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
       values ($1, now() - make_interval(days => $2), 'location', '{}', $3)`,
      [ANN, i, `evt-import-${i}`],
    );
  }
  const r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 1, desktop_weeks: 0 });
});

it('a tier is a flag: reached once, kept when the use is gone', async () => {
  await tier(ANN, 3);
  const r = await as('authenticated', ANN, (q) => q('select * from claim_tier()'));
  expect(r.rows[0]).toMatchObject({ tier: 3, desktop_weeks: 0 });
  expect((await pool.query('select tier from user_tiers where user_id = $1', [ANN])).rows[0].tier).toBe(3);
});

it('nobody writes a tier by hand, or reads another player\'s', async () => {
  await tier(ANN, 2);
  await expect(as('authenticated', ANN, (q) => q('update user_tiers set tier = 3'))).rejects.toThrow(/permission denied/);
  await expect(
    as('authenticated', BOB, (q) => q('insert into user_tiers (user_id, tier) values ($1, 3)', [BOB])),
  ).rejects.toThrow(/permission denied/);
  expect((await as('authenticated', BOB, (q) => q('select * from user_tiers'))).rows).toEqual([]);
  await expect(as('authenticated', ANN, (q) => q('select * from tier_claim($1)', [BOB]))).rejects.toThrow(/permission denied/);
});

// ---- the matcher ------------------------------------------------------

it('a new watch finds only what arrives after it was made', async () => {
  await listing({ title: 'WTS Iron, there before the watch' });
  const id = await watch(ANN);
  expect(await hitsOf(id)).toEqual([]);
  // due or not, what was there before is never found
  await age(id, 31);
  expect(await run()).toBe(0);

  const fresh = await listing({ title: 'WTS Iron fresh' });
  // not due yet: its pace is 30 minutes
  await age(id, 5);
  expect(await run()).toBe(0);
  await age(id, 31);
  expect(await run()).toBe(1);
  const hits = await hitsOf(id);
  expect(hits.map((h: any) => Number(h.listing_id))).toEqual([fresh]);
  expect(hits[0].seen_at).toBeNull();
  // the cursor moved: the same listing is not found again
  await age(id, 31);
  expect(await run()).toBe(0);
});

it('every filter narrows: item, category, operation, quality, price, system, words', async () => {
  const cases: Array<[Record<string, unknown>, Record<string, unknown>, boolean]> = [
    [{}, {}, true],
    [{}, { uex_item_id: 202 }, false],
    [{}, { operation: 'buy' }, false],
    [{ operation: 'buy' }, { operation: 'buy' }, true],
    [{ quality_min: 950 }, { quality: 949 }, false],
    [{ quality_min: 950 }, { quality: 950 }, true],
    [{ quality_min: 950 }, { quality: null }, false],
    [{ quality_max: 500 }, { quality: 501 }, false],
    [{ price_max: 4000 }, { price: 4200 }, false],
    [{ price_max: 4200 }, { price: 4200 }, true],
    [{ price_max: 4200 }, { price: null }, false],
    [{ id_star_system: 64 }, { id_star_system: 68 }, false],
    [{ id_star_system: 68 }, { id_star_system: 68 }, true],
    [{ id_category: 36 }, { id_category: 36 }, true],
    [{ id_category: 36 }, { id_category: 3 }, false],
    // a listing without a category never answers a category
    [{ id_category: 36 }, {}, false],
    [{ uex_item_id: null, words: 'iron', id_category: 3 }, { uex_item_id: 999, title: 'Iron Will helmet', id_category: 3 }, true],
    [{ uex_item_id: null, words: 'iron 1000q' }, { uex_item_id: 999, title: 'WTS IRON ore 1000Q fresh' }, true],
    [{ uex_item_id: null, words: 'iron 1000q' }, { title: 'WTS Iron 990q' }, false],
    // a word is plain text: % and _ are themselves
    [{ uex_item_id: null, words: '100%' }, { title: 'WTS Iron 1000q' }, false],
    [{ uex_item_id: null, words: '100%' }, { title: 'Iron 100% pure' }, true],
    [{ uex_item_id: null, words: 'i_on' }, { title: 'WTS Iron' }, false],
  ];
  for (const [w, l, hit] of cases) {
    await pool.query('delete from uex_watches');
    const id = await watch(ANN, w);
    await listing(l);
    await age(id, 61);
    expect(await run(), `${JSON.stringify(w)} vs ${JSON.stringify(l)}`).toBe(hit ? 1 : 0);
  }
});

it('a watch is checked at its own pace; an immediate one every minute', async () => {
  await tier(ANN, 3);
  const fast = await watch(ANN, { pace_min: 1 });
  const slow = await watch(ANN, { pace_min: 60 });
  await listing();
  await age(fast, 1);
  await age(slow, 59);
  expect(await run()).toBe(1);
  expect(await hitsOf(slow)).toEqual([]);
  await age(slow, 60);
  expect(await run()).toBe(1);
});

it('a lapsed watch finds nothing, and renewed it starts from then', async () => {
  const id = await watch(ANN);
  await pool.query(`update uex_watches set expires_at = now() - interval '1 minute' where id = $1`, [id]);
  // the trigger clamps, it does not revive: still lapsed
  await listing({ title: 'WTS Iron, while it was off' });
  await age(id, 61);
  expect(await run()).toBe(0);
  await as('authenticated', ANN, (q) => q(`update uex_watches set expires_at = now() + interval '7 days' where id = $1`, [id]));
  // what arrived while it was off is not reported
  await age(id, 61);
  expect(await run()).toBe(0);
  const fresh = await listing({ title: 'WTS Iron fresh' });
  await age(id, 61);
  expect(await run()).toBe(1);
  expect((await hitsOf(id)).map((h: any) => Number(h.listing_id))).toEqual([fresh]);
});

it('renewing a watch that is running does not skip what is waiting', async () => {
  const id = await watch(ANN);
  await listing();
  await as('authenticated', ANN, (q) => q(`update uex_watches set expires_at = now() + interval '7 days' where id = $1`, [id]));
  await age(id, 31);
  expect(await run()).toBe(1);
});

it('hits and feed rows older than 48 hours go; a watch keeps its newest 200', async () => {
  const id = await watch(ANN);
  for (let i = 0; i < 205; i++) await listing({ title: `WTS Iron lot ${i}` });
  await age(id, 31);
  expect(await run()).toBe(205);
  expect((await pool.query('select count(*)::int n from uex_watch_hits where watch_id = $1', [id])).rows[0].n).toBe(200);

  await pool.query(`update uex_watch_hits set found_at = now() - interval '49 hours' where id in (select id from uex_watch_hits order by id limit 50)`);
  await pool.query(`update uex_feed_listings set seen_at = now() - interval '49 hours' where seq in (select seq from uex_feed_listings order by seq limit 5)`);
  await run();
  expect((await pool.query('select count(*)::int n from uex_watch_hits')).rows[0].n).toBe(150);
  expect((await pool.query('select count(*)::int n from uex_feed_listings')).rows[0].n).toBe(200);
});

// ---- who sees what ----------------------------------------------------

it('watches and hits are their owner\'s; the feed is nobody\'s to read', async () => {
  const id = await watch(ANN);
  await listing();
  await age(id, 31);
  await run();
  expect((await as('authenticated', BOB, (q) => q('select * from uex_watches'))).rows).toEqual([]);
  expect((await as('authenticated', BOB, (q) => q('select * from uex_watch_hits'))).rows).toEqual([]);
  expect((await as('authenticated', BOB, (q) => q('select * from uex_watch_state'))).rows).toEqual([]);
  expect((await as('authenticated', ANN, (q) => q('select * from uex_watch_state'))).rows).toHaveLength(1);
  await expect(as('authenticated', BOB, (q) => q('insert into uex_watches (user_id, uex_item_id) values ($1, 1)', [ANN]))).rejects.toThrow(/row-level security/);
  await expect(as('authenticated', ANN, (q) => q('select * from uex_feed_listings'))).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', ANN, (q) => q('select run_uex_watches()'))).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', ANN, (q) => q('update uex_watch_state set cursor_seq = 0'))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q('select * from uex_watches'))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q('select * from uex_feed_state'))).rejects.toThrow(/permission denied/);
  expect((await as('authenticated', ANN, (q) => q('select ok from uex_feed_state'))).rows).toEqual([{ ok: true }]);
});

it('a hit can be marked seen by its owner, and nothing else about it changed', async () => {
  const id = await watch(ANN);
  await listing();
  await age(id, 31);
  await run();
  await expect(as('authenticated', ANN, (q) => q(`update uex_watch_hits set title = 'mine'`))).rejects.toThrow(/permission denied/);
  expect((await as('authenticated', BOB, (q) => q('update uex_watch_hits set seen_at = now()'))).rowCount).toBe(0);
  expect((await as('authenticated', ANN, (q) => q('update uex_watch_hits set seen_at = now() where seen_at is null'))).rowCount).toBe(1);
});

it('a removed watch takes its hits and its place in the feed with it', async () => {
  const id = await watch(ANN);
  await listing();
  await age(id, 31);
  await run();
  await as('authenticated', ANN, (q) => q('delete from uex_watches where id = $1', [id]));
  expect((await pool.query('select count(*)::int n from uex_watch_hits')).rows[0].n).toBe(0);
  expect((await pool.query('select count(*)::int n from uex_watch_state')).rows[0].n).toBe(0);
});
