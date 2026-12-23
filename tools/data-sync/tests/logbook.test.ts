/**
 * Integration tests for migration 00104 (056): the logbook — writes
 * only through logbook_append, state moves forward only, a player
 * reads and clears only their own, history is pruned at 90 days.
 * Runs in its own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import { pruneLogbook } from '../src/logbook-prune.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_logbook_test';
const ANN = '00000000-0000-4000-8000-0000000056a1';
const BOB = '00000000-0000-4000-8000-0000000056b2';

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
  await pool.query(`insert into users (id, handle) values ($1, 'log-ann'), ($2, 'log-bob')`, [ANN, BOB]);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from logbook_events');
  await pool.query('delete from logbook_state');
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

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ev = (key: string, kind: string, at: string, payload: object = {}) => ({ key, kind, at, payload });
const append = async (uid: string, events: object[]) =>
  (await as('authenticated', uid, (q) => q(`select logbook_append($1::jsonb) as n`, [JSON.stringify(events)]))).rows[0].n as number;
const stateOf = async (uid: string) =>
  (await as('authenticated', uid, (q) => q(`select * from logbook_state`))).rows[0];

it('takes a batch, and a resend adds nothing', async () => {
  const batch = [
    ev('evt-00000001', 'location', ago(30), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('evt-00000002', 'purchase', ago(20), { shop: 'SCShop_X', item: 'Mining_Gadget', quantity: 3, price: 57375 }),
  ];
  expect(await append(ANN, batch)).toBe(2);
  expect(await append(ANN, batch)).toBe(0);
  const rows = (await as('authenticated', ANN, (q) => q(`select kind from logbook_events order by occurred_at`))).rows;
  expect(rows.map((r: any) => r.kind)).toEqual(['location', 'purchase']);
});

it('keeps the current location, balance and ship as state', async () => {
  await append(ANN, [
    ev('evt-00000001', 'location', ago(30), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('evt-00000002', 'balance', ago(29), { balance: 10062299 }),
    ev('evt-00000003', 'ship_boarded', ago(28), { ship: 'RSI Zeus Mk II ES' }),
  ]);
  const s = await stateOf(ANN);
  expect(s.location_code).toBe('RR_P6_LEO');
  expect(s.location_left_at).toBeNull();
  expect(Number(s.balance)).toBe(10062299);
  expect(s.ship_name).toBe('RSI Zeus Mk II ES');
  expect(s.ship_owner).toBeNull();
});

it('state moves forward only: an older event does not overwrite a newer one', async () => {
  await append(ANN, [
    ev('evt-00000010', 'location', ago(10), { code: 'Stanton1_Lorville', phase: 'arrived' }),
    ev('evt-00000011', 'balance', ago(10), { balance: 500 }),
  ]);
  // an import of an older session arrives afterwards
  await append(ANN, [
    ev('evt-00000001', 'location', ago(600), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('evt-00000002', 'balance', ago(600), { balance: 9 }),
    ev('evt-00000003', 'location', ago(590), { phase: 'left' }),
  ]);
  const s = await stateOf(ANN);
  expect(s.location_code).toBe('Stanton1_Lorville');
  expect(s.location_left_at).toBeNull();
  expect(Number(s.balance)).toBe(500);
});

it('leaving marks the location as left; leaving a ship clears it; another owner is kept', async () => {
  await append(ANN, [
    ev('evt-00000001', 'location', ago(30), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('evt-00000002', 'ship_boarded', ago(29), { ship: 'Argo MOLE', owner: 'SomeFriend' }),
  ]);
  expect((await stateOf(ANN)).ship_owner).toBe('SomeFriend');
  await append(ANN, [
    ev('evt-00000003', 'location', ago(20), { phase: 'left' }),
    ev('evt-00000004', 'ship_left', ago(5), { ship: 'Argo MOLE', owner: 'SomeFriend' }),
  ]);
  const s = await stateOf(ANN);
  expect(s.location_code).toBe('RR_P6_LEO');
  expect(s.location_left_at).not.toBeNull();
  expect(s.ship_name).toBeNull();
  expect(s.ship_owner).toBeNull();
});

it('refuses a kind off the list, a future event, one older than 90 days, an oversized batch or payload', async () => {
  await expect(append(ANN, [ev('evt-00000001', 'party_joined', ago(1))])).rejects.toThrow();
  await expect(append(ANN, [ev('evt-00000001', 'balance', new Date(Date.now() + 3_600_000).toISOString(), { balance: 1 })])).rejects.toThrow(/malformed/);
  await expect(append(ANN, [ev('evt-00000001', 'balance', ago(91 * 24 * 60), { balance: 1 })])).rejects.toThrow(/malformed/);
  const many = Array.from({ length: 501 }, (_, i) => ev(`evt-${String(i).padStart(8, '0')}`, 'cargo_left', ago(1), { tiles: 1 }));
  await expect(append(ANN, many)).rejects.toThrow(/at most/);
  await expect(append(ANN, [ev('evt-00000001', 'item_moved', ago(1), { blob: 'x'.repeat(20000) })])).rejects.toThrow();
  expect((await pool.query('select count(*)::int as n from logbook_events')).rows[0].n).toBe(0);
});

it('a balance that is not a plain number is stored as an event but never becomes state', async () => {
  await append(ANN, [ev('evt-00000001', 'balance', ago(1), { balance: 'lots' })]);
  expect((await stateOf(ANN)).balance).toBeNull();
});

it('a player reads only their own logbook, and cannot write the tables directly', async () => {
  await append(ANN, [ev('evt-00000001', 'transfer', ago(5), { direction: 'received', amount: 24000000, counterparty: 'Someone' })]);
  await append(BOB, [ev('evt-00000001', 'balance', ago(5), { balance: 7 })]);
  const annSees = (await as('authenticated', ANN, (q) => q(`select kind from logbook_events`))).rows;
  expect(annSees.map((r: any) => r.kind)).toEqual(['transfer']);
  expect((await as('authenticated', BOB, (q) => q(`select count(*)::int as n from logbook_state`))).rows[0].n).toBe(1);
  await expect(
    as('authenticated', ANN, (q) => q(`insert into logbook_events (user_id, occurred_at, kind, event_key) values ($1, now(), 'balance', 'planted-1')`, [ANN])),
  ).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', ANN, (q) => q(`update logbook_state set balance = 1`))).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', ANN, (q) => q(`delete from logbook_events`))).rejects.toThrow(/permission denied/);
});

it('clear removes the caller’s history and state and nobody else’s', async () => {
  await append(ANN, [ev('evt-00000001', 'balance', ago(5), { balance: 1 })]);
  await append(BOB, [ev('evt-00000001', 'balance', ago(5), { balance: 2 })]);
  await as('authenticated', ANN, (q) => q(`select logbook_clear()`));
  expect((await pool.query(`select user_id from logbook_events`)).rows.map((r: any) => r.user_id)).toEqual([BOB]);
  expect((await pool.query(`select user_id from logbook_state`)).rows.map((r: any) => r.user_id)).toEqual([BOB]);
});

it('anon can do nothing with it', async () => {
  await expect(as('anon', null, (q) => q(`select logbook_append('[]'::jsonb)`))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q(`select logbook_clear()`))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q(`select logbook_prune(10)`))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q(`select * from logbook_events`))).rejects.toThrow(/permission denied/);
  // the place names are game data
  expect((await as('anon', null, (q) => q(`select name from game_place_codes where code = 'RR_P6_LEO'`))).rows[0].name).toBe('Ruin Station');
});

it('no signed-in player can prune; the prune takes only what is older than 90 days, in batches', async () => {
  await expect(as('authenticated', ANN, (q) => q(`select logbook_prune(10)`))).rejects.toThrow(/permission denied/);
  await append(ANN, [ev('evt-00000001', 'balance', ago(5), { balance: 1 })]);
  // aged rows cannot come through the door (it refuses them): plant as owner
  await pool.query(
    `insert into logbook_events (user_id, occurred_at, kind, event_key)
     select $1, now() - interval '100 days' - (g || ' minutes')::interval, 'cargo_left', 'old-' || lpad(g::text, 6, '0')
     from generate_series(1, 25) g`,
    [ANN],
  );
  expect((await pool.query(`select logbook_prune(10) as n`)).rows[0].n).toBe(10);
  expect((await pool.query(`select logbook_prune(10) as n`)).rows[0].n).toBe(10);
  expect((await pool.query(`select logbook_prune(10) as n`)).rows[0].n).toBe(5);
  expect((await pool.query(`select logbook_prune(10) as n`)).rows[0].n).toBe(0);
  expect((await pool.query(`select count(*)::int as n from logbook_events`)).rows[0].n).toBe(1);
  expect((await stateOf(ANN)).balance).not.toBeNull();
});

it('deleting the account takes the logbook with it', async () => {
  const GONE = '00000000-0000-4000-8000-0000000056c3';
  await pool.query(`insert into users (id, handle) values ($1, 'log-gone')`, [GONE]);
  await append(GONE, [ev('evt-00000001', 'balance', ago(5), { balance: 1 })]);
  await pool.query(`delete from users where id = $1`, [GONE]);
  expect((await pool.query(`select count(*)::int as n from logbook_events where user_id = $1`, [GONE])).rows[0].n).toBe(0);
  expect((await pool.query(`select count(*)::int as n from logbook_state where user_id = $1`, [GONE])).rows[0].n).toBe(0);
});

it('the box loop prunes in batches until nothing is left, and stops at its ceiling', async () => {
  const plant = (n: number) =>
    pool.query(
      `insert into logbook_events (user_id, occurred_at, kind, event_key)
       select $1, now() - interval '100 days' - (g || ' minutes')::interval, 'cargo_left', 'box-' || lpad(g::text, 6, '0')
       from generate_series(1, $2::int) g`,
      [ANN, n],
    );
  await append(ANN, [ev('evt-00000001', 'balance', ago(5), { balance: 1 })]);
  await plant(25);
  expect(await pruneLogbook(pool, 10)).toEqual({ deleted: 25, batches: 4, capped: false });
  expect(await pruneLogbook(pool, 10)).toEqual({ deleted: 0, batches: 1, capped: false });
  await plant(25);
  expect(await pruneLogbook(pool, 10, 2)).toEqual({ deleted: 20, batches: 2, capped: true });
  expect((await pool.query(`select count(*)::int as n from logbook_events where kind = 'balance'`)).rows[0].n).toBe(1);
});

it('the sync role can prune and can read nothing', async () => {
  await pool.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = 'bosun_sync_t') then create role bosun_sync_t bypassrls; end if; end $$`);
  await pool.query(`grant usage on schema public to bosun_sync_t; grant execute on function logbook_prune (integer) to bosun_sync_t`);
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('set local role bosun_sync_t');
    expect((await client.query('select logbook_prune(10) as n')).rows[0].n).toBe(0);
    await client.query('savepoint s');
    await expect(client.query('select * from logbook_events')).rejects.toThrow(/permission denied/);
    await client.query('rollback to s');
    await expect(client.query('select * from logbook_state')).rejects.toThrow(/permission denied/);
  } finally {
    await client.query('rollback');
    client.release();
  }
});

// ---- 00105 (057): place sightings --------------------------------------

const HERE = '00000000-0000-4000-8000-00000057a001';
const THERE = '00000000-0000-4000-8000-00000057a002';
const seen = async (uid: string, code: string, location: string) =>
  (await as('authenticated', uid, (q) => q(`select logbook_place_seen($1, $2::uuid) as n`, [code, location]))).rows[0].n as number;
const sightings = async (uid: string) =>
  (await as('authenticated', uid, (q) =>
    q(`select code, location_uuid, hits from logbook_place_sightings order by code, hits desc`))).rows;

async function seedPlaces() {
  await pool.query('delete from logbook_place_sightings');
  await pool.query(`delete from game_versions where build = 'place-test'`);
  const v = (await pool.query(
    `insert into game_versions (channel, build, status) values ('LIVE', 'place-test', 'complete') returning id`,
  )).rows[0].id;
  await pool.query(
    `insert into locations (game_version_id, uuid, name, slug, source, fetched_at)
     values ($1, $2, 'Here Outpost', 'here-outpost', 'test', now()), ($1, $3, 'There Outpost', 'there-outpost', 'test', now())`,
    [v, HERE, THERE],
  );
}

it('a sighting counts hits per code and location, for its player only', async () => {
  await seedPlaces();
  expect(await seen(ANN, 'Stanton4_Shubin_SM0_10', HERE)).toBe(1);
  expect(await seen(ANN, 'Stanton4_Shubin_SM0_10', HERE)).toBe(2);
  expect(await seen(ANN, 'Stanton4_Shubin_SM0_10', THERE)).toBe(1);
  expect(await seen(BOB, 'Stanton4_Shubin_SM0_10', THERE)).toBe(1);
  expect(await sightings(ANN)).toEqual([
    { code: 'Stanton4_Shubin_SM0_10', location_uuid: HERE, hits: 2 },
    { code: 'Stanton4_Shubin_SM0_10', location_uuid: THERE, hits: 1 },
  ]);
  expect(await sightings(BOB)).toHaveLength(1);
});

it('a code the curated list ties is not counted; bad input and strangers are refused', async () => {
  await seedPlaces();
  expect(await seen(ANN, 'RR_HUR_LEO', HERE)).toBe(0);
  expect(await sightings(ANN)).toEqual([]);
  await expect(seen(ANN, '#308639451', HERE)).rejects.toThrow(/not a place code/);
  await expect(seen(ANN, 'Some_Code', '00000000-0000-4000-8000-0000000000ff')).rejects.toThrow(/unknown location/);
  await expect(
    as('anon', null, (q) => q(`select logbook_place_seen('Some_Code', $1::uuid)`, [HERE])),
  ).rejects.toThrow(/permission denied/);
  await expect(
    as('authenticated', ANN, (q) =>
      q(`insert into logbook_place_sightings (user_id, code, location_uuid) values ($1, 'Some_Code', $2)`, [ANN, HERE])),
  ).rejects.toThrow(/permission denied/);
});

it('deleting the logbook forgets the sightings; the curated list ties the stations', async () => {
  await seedPlaces();
  await seen(ANN, 'Some_Code', HERE);
  await seen(BOB, 'Some_Code', HERE);
  await as('authenticated', ANN, (q) => q(`select logbook_clear()`));
  expect(await sightings(ANN)).toEqual([]);
  expect(await sightings(BOB)).toHaveLength(1);
  const tied = (await pool.query(
    `select code, location_slug from game_place_codes where code in ('RR_CRU_L1', 'RR_MIC_LEO', 'Stanton1_Lorville') order by code`,
  )).rows;
  expect(tied).toEqual([
    { code: 'RR_CRU_L1', location_slug: 'cru-l1-ambitious-dream-station' },
    { code: 'RR_MIC_LEO', location_slug: 'port-tressler' },
    { code: 'Stanton1_Lorville', location_slug: 'lorville' },
  ]);
});

it('00109: an ore sale is kept; the name released apps still send is stored as it', async () => {
  await append(ANN, [
    ev('evt-00000001', 'ore_sale', ago(5), { shop: 'SCShop_Refinery' }),
    ev('evt-00000002', 'refinery_order', ago(4), { shop: 'SCShop_Refinery' }),
  ]);
  const rows = (await pool.query(`select kind from logbook_events order by occurred_at`)).rows;
  expect(rows.map((r: any) => r.kind)).toEqual(['ore_sale', 'ore_sale']);
  // a resend under the old name is still a no-op
  await append(ANN, [ev('evt-00000002', 'refinery_order', ago(4), { shop: 'SCShop_Refinery' })]);
  expect((await pool.query(`select count(*)::int as n from logbook_events`)).rows[0].n).toBe(2);
});

it('00110: the summaries count the caller’s own ships, places and daily balance', async () => {
  const day = (daysAgo: number, hour: number) => {
    const d = new Date(Date.now() - daysAgo * 86_400_000);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  await append(ANN, [
    ev('ins-00000001', 'ship_boarded', ago(50), { ship: 'Argo MOLE' }),
    ev('ins-00000002', 'ship_boarded', ago(40), { ship: 'Argo MOLE' }),
    ev('ins-00000003', 'ship_boarded', ago(30), { ship: 'Anvil Liberator', owner: 'Someone' }),
    ev('ins-00000004', 'ship_left', ago(29), { ship: 'Anvil Liberator', owner: 'Someone' }),
    ev('ins-00000005', 'location', ago(28), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('ins-00000006', 'location', ago(27), { code: 'RR_P6_LEO', phase: 'left' }),
    ev('ins-00000007', 'location', ago(26), { code: 'RR_P6_LEO', phase: 'arrived' }),
    ev('ins-00000008', 'location', ago(25), { code: 'Stanton1_Lorville', phase: 'arrived' }),
    ev('ins-00000009', 'balance', day(2, 1), { balance: 500 }),
    ev('ins-00000010', 'balance', day(2, 2), { balance: 900 }),
    ev('ins-00000011', 'balance', day(2, 3), { balance: 700 }),
    ev('ins-00000012', 'balance', day(1, 1), { balance: 100 }),
    ev('ins-00000013', 'balance', day(1, 2), { balance: 'lots' }),
    // 00126: three days back — inside "everything", outside a 2-day period
    ev('ins-00000014', 'ship_boarded', ago(3 * 1440), { ship: 'Argo MOLE' }),
    ev('ins-00000015', 'location', ago(3 * 1440), { code: 'Stanton1_Lorville', phase: 'arrived' }),
  ]);
  await append(BOB, [
    ev('ins-b0000001', 'ship_boarded', ago(10), { ship: 'Drake Corsair' }),
    ev('ins-b0000002', 'location', ago(9), { code: 'Nyx_Levski', phase: 'arrived' }),
    ev('ins-b0000003', 'balance', ago(8), { balance: 42 }),
  ]);

  const ships = (await as('authenticated', ANN, (q) => q(`select * from logbook_ship_counts()`))).rows;
  expect(ships.map((r: any) => [r.ship, Number(r.boardings), Number(r.borrowed)])).toEqual([
    ['Argo MOLE', 3, 0],
    ['Anvil Liberator', 1, 1],
  ]);
  const places = (await as('authenticated', ANN, (q) => q(`select * from logbook_place_counts()`))).rows;
  expect(places.map((r: any) => [r.code, Number(r.arrivals)])).toEqual([
    ['RR_P6_LEO', 2],
    ['Stanton1_Lorville', 2],
  ]);
  // 00126: a period in days leaves out what is older
  const recentShips = (await as('authenticated', ANN, (q) => q(`select * from logbook_ship_counts(2)`))).rows;
  expect(recentShips.map((r: any) => [r.ship, Number(r.boardings)])).toEqual([
    ['Argo MOLE', 2],
    ['Anvil Liberator', 1],
  ]);
  const recentPlaces = (await as('authenticated', ANN, (q) => q(`select * from logbook_place_counts(2)`))).rows;
  expect(recentPlaces.map((r: any) => [r.code, Number(r.arrivals)])).toEqual([
    ['RR_P6_LEO', 2],
    ['Stanton1_Lorville', 1],
  ]);
  const days = (await as('authenticated', ANN, (q) => q(`select * from logbook_balance_daily()`))).rows;
  expect(days.map((r: any) => [Number(r.opening), Number(r.low), Number(r.high), Number(r.closing), r.readings])).toEqual([
    [500, 500, 900, 700, 3],
    [100, 100, 100, 100, 1],
  ]);

  const bob = (await as('authenticated', BOB, (q) => q(`select * from logbook_ship_counts()`))).rows;
  expect(bob.map((r: any) => r.ship)).toEqual(['Drake Corsair']);
  for (const fn of ['logbook_ship_counts', 'logbook_place_counts', 'logbook_balance_daily']) {
    await expect(as('anon', null, (q) => q(`select * from ${fn}()`))).rejects.toThrow(/permission denied/);
  }
});

it('00111: sessions end at their end event or are cut by the next start; a session and its balance fall on the day it started in the player’s zone', async () => {
  // a fixed frame inside the 90 days: three days ago, by the UTC clock
  const base = new Date(Date.now() - 3 * 86_400_000);
  const at = (hour: number, minute = 0, dayShift = 0) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + dayShift);
    d.setUTCHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const utcDay = (dayShift = 0) => at(0, 0, dayShift).slice(0, 10);
  await append(ANN, [
    // before any session: belongs to its own date
    ev('ses-00000000', 'balance', at(10, 0, -1), { balance: 50 }),
    // session A: 20:00 → 01:30 next day (UTC), ended cleanly
    ev('ses-00000001', 'session', at(20), { phase: 'started' }),
    ev('ses-00000002', 'balance', at(21), { balance: 100 }),
    ev('ses-00000003', 'balance', at(1, 0, 1), { balance: 300 }),
    ev('ses-00000004', 'session', at(1, 30, 1), { phase: 'ended', clean: true }),
    // session B: crashed — no end; its last event is at 03:20
    ev('ses-00000005', 'session', at(3, 0, 1), { phase: 'started' }),
    ev('ses-00000006', 'location', at(3, 20, 1), { code: 'RR_P6_LEO', phase: 'arrived' }),
    // session C starts and cuts B
    ev('ses-00000007', 'session', at(12, 0, 1), { phase: 'started' }),
    ev('ses-00000008', 'balance', at(12, 30, 1), { balance: 250 }),
  ]);
  await append(BOB, [ev('ses-b0000001', 'session', at(5), { phase: 'started' })]);

  const sessions = (await as('authenticated', ANN, (q) => q(`select * from logbook_sessions()`))).rows;
  expect(sessions.map((s: any) => [s.started_at.toISOString(), s.ended_at.toISOString(), s.closed])).toEqual([
    [at(20), at(1, 30, 1), true],
    [at(3, 0, 1), at(3, 20, 1), false],
    [at(12, 0, 1), at(12, 30, 1), false],
  ]);

  // no zone saved: UTC days. A's 01:00 reading belongs to A's start day.
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let days = (await as('authenticated', ANN, (q) => q(`select * from logbook_balance_daily()`))).rows;
  expect(days.map((r: any) => [iso(r.day), Number(r.opening), Number(r.closing), r.readings])).toEqual([
    [utcDay(-1), 50, 50, 1],
    [utcDay(0), 100, 300, 2],
    [utcDay(1), 250, 250, 1],
  ]);
  let play = (await as('authenticated', ANN, (q) => q(`select * from logbook_playtime_daily()`))).rows;
  expect(play.map((r: any) => [iso(r.day), r.sessions, Number(r.seconds), Number(r.longest)])).toEqual([
    [utcDay(0), 1, 5.5 * 3600, 5.5 * 3600],
    [utcDay(1), 2, 20 * 60 + 30 * 60, 30 * 60],
  ]);

  // a zone 12 hours ahead: A (20:00 UTC) starts on the NEXT local day
  await as('authenticated', ANN, (q) =>
    q(`insert into user_settings (user_id, key, value) values ($1, 'timezone', 'Pacific/Auckland')`, [ANN]));
  expect((await as('authenticated', ANN, (q) => q(`select logbook_tz() as tz`))).rows[0].tz).toBe('Pacific/Auckland');
  play = (await as('authenticated', ANN, (q) => q(`select * from logbook_playtime_daily()`))).rows;
  expect(play.map((r: any) => [iso(r.day), r.sessions])).toEqual([
    [utcDay(1), 2],
    [utcDay(2), 1],
  ]);
  days = (await as('authenticated', ANN, (q) => q(`select * from logbook_balance_daily()`))).rows;
  expect(days.map((r: any) => [iso(r.day), r.readings])).toEqual([
    [utcDay(-1), 1],
    [utcDay(1), 2],
    [utcDay(2), 1],
  ]);

  // a zone Postgres does not know is UTC; nobody reads another's; anon is refused
  await as('authenticated', ANN, (q) => q(`update user_settings set value = 'Mars/Olympus' where key = 'timezone'`));
  expect((await as('authenticated', ANN, (q) => q(`select logbook_tz() as tz`))).rows[0].tz).toBe('UTC');
  expect((await as('authenticated', BOB, (q) => q(`select * from logbook_sessions()`))).rows).toHaveLength(1);
  for (const fn of ['logbook_sessions', 'logbook_playtime_daily', 'logbook_tz']) {
    await expect(as('anon', null, (q) => q(`select * from ${fn}()`))).rejects.toThrow(/permission denied/);
  }
  await pool.query(`delete from user_settings where user_id = $1`, [ANN]);
});

it('00113: the days before the first reading are estimated by undoing the logbook’s aUEC movements, never below zero', async () => {
  const base = new Date(Date.now() - 3 * 86_400_000);
  const at = (hour: number, minute = 0, dayShift = 0) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + dayShift);
    d.setUTCHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const utcDay = (dayShift = 0) => at(0, 0, dayShift).slice(0, 10);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const estimate = async (who: string) =>
    (await as('authenticated', who, (q) => q(`select * from logbook_balance_estimate_daily()`))).rows.map((r: any) => [
      iso(r.day), Number(r.opening), Number(r.low), Number(r.high), Number(r.closing), r.movements,
    ]);

  // no reading yet: no anchor, nothing estimated
  // an older app named the purchase's total `price`
  await append(ANN, [ev('est-00000001', 'purchase', at(10, 0, -2), { item: 'x', price: 100, quantity: 2 })]);
  expect(await estimate(ANN)).toEqual([]);

  await append(ANN, [
    ev('est-00000002', 'commodity_trade', at(11, 0, -2), { direction: 'sold', total: 500 }),
    // one session over midnight: both transfers fall on its start day
    ev('est-00000003', 'session', at(22, 0, -1), { phase: 'started' }),
    ev('est-00000004', 'transfer', at(23, 0, -1), { direction: 'sent', amount: 200 }),
    ev('est-00000005', 'transfer', at(0, 30), { direction: 'received', amount: 50 }),
    ev('est-00000006', 'session', at(1), { phase: 'ended', clean: true }),
    // no amount: skipped
    ev('est-00000007', 'purchase', at(12), { item: 'y' }),
    ev('est-00000008', 'balance', at(13), { balance: 1000 }),
    // after the first reading: readings speak from here on
    ev('est-00000009', 'purchase', at(14), { item: 'z', total: 300 }),
    ev('est-00000010', 'balance', at(14, 1), { balance: 700 }),
  ]);
  expect(await estimate(ANN)).toEqual([
    [utcDay(-2), 750, 650, 1150, 1150, 2],
    [utcDay(-1), 1150, 950, 1150, 1000, 2],
  ]);

  // more was earned than the anchor holds: held at zero, not negative
  await append(BOB, [
    ev('est-b0000001', 'commodity_trade', at(10, 0, -1), { direction: 'sold', total: 500 }),
    ev('est-b0000002', 'balance', at(10), { balance: 100 }),
  ]);
  expect(await estimate(BOB)).toEqual([[utcDay(-1), 0, 0, 100, 100, 1]]);
  await expect(as('anon', null, (q) => q(`select * from logbook_balance_estimate_daily()`))).rejects.toThrow(/permission denied/);
});

it('00116: finer candles — the balance by the hour of the player’s clock, opened at the previous point, the estimate in front', async () => {
  const base = new Date(Date.now() - 3 * 86_400_000);
  const at = (hour: number, minute = 0, dayShift = 0) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + dayShift);
    d.setUTCHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  // pg hands a `timestamp` back as a local Date: read its wall clock
  const stamp = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`;
  const wall = (hour: number, dayShift = 0) => `${at(hour, 0, dayShift).slice(0, 10)} ${String(hour).padStart(2, '0')}:00`;
  const buckets = async (who: string, hours: number, days = 7) =>
    (await as('authenticated', who, (q) => q(`select * from logbook_balance_buckets($1, $2)`, [hours, days]))).rows.map((r: any) => [
      stamp(r.bucket), Number(r.opening), Number(r.low), Number(r.high), Number(r.closing), r.readings, r.estimated,
    ]);

  await append(ANN, [
    ev('bkt-00000001', 'commodity_trade', at(11, 0, -1), { direction: 'sold', total: 500 }),
    ev('bkt-00000002', 'transfer', at(11, 30, -1), { direction: 'sent', amount: 200 }),
    ev('bkt-00000003', 'balance', at(13, 5), { balance: 1000 }),
    ev('bkt-00000004', 'balance', at(13, 40), { balance: 1400 }),
    ev('bkt-00000005', 'balance', at(14, 10), { balance: 700 }),
    ev('bkt-00000006', 'balance', at(19, 0), { balance: 900 }),
    ev('bkt-00000007', 'balance', at(9, 0, 2), { balance: 950 }),
  ]);
  expect(await buckets(ANN, 1)).toEqual([
    // the estimate: 700 → 1200 → 1000, an hour of its own
    [wall(11, -1), 700, 700, 1200, 1000, 2, true],
    [wall(13), 1000, 1000, 1400, 1400, 2, false],
    // opens where 13:40 left it, not at its own first reading
    [wall(14), 1400, 700, 1400, 700, 1, false],
    [wall(19), 700, 700, 900, 900, 1, false],
    [wall(9, 2), 900, 900, 950, 950, 1, false],
  ]);
  // six-hour buckets start at midnight: 13:00–14:59 share 12:00, 19:00 is 18:00
  expect((await buckets(ANN, 6)).slice(1, 3)).toEqual([
    [wall(12), 1000, 700, 1400, 700, 3, false],
    [wall(18), 700, 700, 900, 900, 1, false],
  ]);
  // only the days asked for (and one of margin)
  expect((await buckets(ANN, 1, 1)).map((b: unknown[]) => b[0])).toEqual([wall(9, 2)]);
  // a bucket that does not divide the day is nothing; nobody reads another's; anon is refused
  expect(await buckets(ANN, 5)).toEqual([]);
  expect(await buckets(BOB, 1)).toEqual([]);
  await expect(as('anon', null, (q) => q(`select * from logbook_balance_buckets(1, 7)`))).rejects.toThrow(/permission denied/);
});

it('00114: playtime is the time in the universe; sessions from before the app marked it count whole', async () => {
  const base = new Date(Date.now() - 5 * 86_400_000);
  const at = (hour: number, minute = 0, dayShift = 0) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + dayShift);
    d.setUTCHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const utcDay = (dayShift = 0) => at(0, 0, dayShift).slice(0, 10);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const play = async () =>
    (await as('authenticated', ANN, (q) => q(`select * from logbook_playtime_daily()`))).rows.map((r: any) => [
      iso(r.day), r.sessions, Number(r.seconds), Number(r.longest),
    ]);

  // an older app: start and end only — the whole session counts
  await append(ANN, [
    ev('uni-00000001', 'session', at(10), { phase: 'started' }),
    ev('uni-00000002', 'session', at(12), { phase: 'ended', clean: true }),
  ]);
  expect(await play()).toEqual([[utcDay(0), 1, 7200, 7200]]);

  await append(ANN, [
    // day 1, session A: 3 h running; in the universe 10:10–11:00 and 12:30–13:00 (till the close)
    ev('uni-00000010', 'session', at(10, 0, 1), { phase: 'started' }),
    ev('uni-00000011', 'session', at(10, 10, 1), { phase: 'joined' }),
    ev('uni-00000012', 'session', at(11, 0, 1), { phase: 'left' }),
    ev('uni-00000013', 'session', at(12, 30, 1), { phase: 'joined' }),
    ev('uni-00000014', 'session', at(13, 0, 1), { phase: 'ended', clean: true }),
    // session B: the menu only — no playtime, not a session played
    ev('uni-00000020', 'session', at(15, 0, 1), { phase: 'started' }),
    ev('uni-00000021', 'session', at(18, 0, 1), { phase: 'ended', clean: true }),
    // day 2, session C: crashed in the universe; its last event is at 09:45
    ev('uni-00000030', 'session', at(9, 0, 2), { phase: 'started' }),
    ev('uni-00000031', 'session', at(9, 5, 2), { phase: 'joined' }),
    ev('uni-00000032', 'location', at(9, 45, 2), { code: 'RR_P6_LEO', phase: 'arrived' }),
  ]);
  expect(await play()).toEqual([
    // before the first entry event: still whole
    [utcDay(0), 1, 7200, 7200],
    [utcDay(1), 1, 80 * 60, 80 * 60],
    [utcDay(2), 1, 40 * 60, 40 * 60],
  ]);
});
