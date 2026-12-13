/**
 * Integration tests for migration 00107 (058): a trade can remember
 * the logbook event it was recorded from (its own only, one trade per
 * event, the link dies with the event); dismissals are the player's
 * own. Runs in its own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_pending_test';
const ANN = '00000000-0000-4000-8000-0000000058a1';
const BOB = '00000000-0000-4000-8000-0000000058b2';

let pool: ReturnType<typeof makePool>;
let annEvent: number;
let bobEvent: number;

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
  await pool.query(`insert into users (id, handle) values ($1, 'pend-ann'), ($2, 'pend-bob')`, [ANN, BOB]);
});

afterAll(async () => {
  await pool.end();
});

const event = async (user: string, key: string): Promise<number> =>
  (
    await pool.query(
      `insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
       values ($1, now(), 'commodity_trade', '{"direction":"sold"}', $2) returning id`,
      [user, key],
    )
  ).rows[0].id;

beforeEach(async () => {
  await pool.query('delete from trades');
  await pool.query('delete from logbook_events');
  annEvent = await event(ANN, 'ann-sale-0001');
  bobEvent = await event(BOB, 'bob-sale-0001');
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

const trade = (q: Q, user: string, eventId: number | null) =>
  q(
    `insert into trades (user_id, direction, facility, logbook_event_id)
     values ($1, 'sell', 'commodity', $2) returning id`,
    [user, eventId],
  );

it('a trade remembers its own event, once', async () => {
  await as('authenticated', ANN, async (q) => {
    const { rows } = await trade(q, ANN, annEvent);
    expect(rows).toHaveLength(1);
  });
  await expect(as('authenticated', ANN, (q) => trade(q, ANN, annEvent))).rejects.toThrow(/trades_by_logbook_event/);
  // any number of trades without one
  await as('authenticated', ANN, async (q) => {
    await trade(q, ANN, null);
    await trade(q, ANN, null);
  });
});

it("never someone else's event — on insert or on a later update", async () => {
  await expect(as('authenticated', ANN, (q) => trade(q, ANN, bobEvent))).rejects.toThrow(/not your logbook event/);
  const id = await as('authenticated', ANN, async (q) => (await trade(q, ANN, null)).rows[0].id);
  await expect(
    as('authenticated', ANN, (q) => q('update trades set logbook_event_id = $1 where id = $2', [bobEvent, id])),
  ).rejects.toThrow(/not your logbook event/);
});

it('the trade outlives its event: deleting the logbook only drops the link', async () => {
  const id = await as('authenticated', ANN, async (q) => (await trade(q, ANN, annEvent)).rows[0].id);
  await as('authenticated', ANN, (q) => q('select logbook_clear()'));
  const { rows } = await pool.query('select logbook_event_id from trades where id = $1', [id]);
  expect(rows).toEqual([{ logbook_event_id: null }]);
});

it('dismissals are the player\'s own, of their own events, and go with the event', async () => {
  await as('authenticated', ANN, (q) =>
    q('insert into pending_dismissals (user_id, event_id) values ($1, $2)', [ANN, annEvent]),
  );
  // not for another player, not of another player's event
  await expect(
    as('authenticated', ANN, (q) => q('insert into pending_dismissals (user_id, event_id) values ($1, $2)', [BOB, bobEvent])),
  ).rejects.toThrow(/row-level security/);
  await expect(
    as('authenticated', ANN, (q) => q('insert into pending_dismissals (user_id, event_id) values ($1, $2)', [ANN, bobEvent])),
  ).rejects.toThrow(/row-level security/);
  // Bob sees and deletes nothing of Ann's
  await as('authenticated', BOB, async (q) => {
    expect((await q('select * from pending_dismissals')).rows).toEqual([]);
    expect((await q('delete from pending_dismissals')).rowCount).toBe(0);
  });
  // Ann restores hers
  await as('authenticated', ANN, async (q) => {
    expect((await q('select event_id from pending_dismissals')).rows).toHaveLength(1);
    expect((await q('delete from pending_dismissals where event_id = $1', [annEvent])).rowCount).toBe(1);
    await q('insert into pending_dismissals (user_id, event_id) values ($1, $2)', [ANN, annEvent]);
  });
  await pool.query('delete from logbook_events where id = $1', [annEvent]);
  expect((await pool.query('select count(*)::int n from pending_dismissals')).rows[0].n).toBe(0);
});

it('anon gets nothing', async () => {
  await expect(as('anon', null, (q) => q('select * from pending_dismissals'))).rejects.toThrow(/permission denied/);
});

it('a trade keeps the other player\'s in-game name, capped like the handle (00108)', async () => {
  const id = await as('authenticated', ANN, async (q) => (await trade(q, ANN, annEvent)).rows[0].id);
  await as('authenticated', ANN, (q) => q(`update trades set peer_ign = 'SomeTrader' where id = $1`, [id]));
  expect((await pool.query('select peer_ign from trades where id = $1', [id])).rows[0].peer_ign).toBe('SomeTrader');
  await expect(
    as('authenticated', ANN, (q) => q('update trades set peer_ign = $1 where id = $2', ['x'.repeat(81), id])),
  ).rejects.toThrow(/trades_peer_ign_len/);
});
