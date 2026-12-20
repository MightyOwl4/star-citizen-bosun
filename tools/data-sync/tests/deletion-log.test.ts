/**
 * Migration 00120 — the deletion log (066 T42; COMMITMENT.md, "Your
 * data", point 6): every deletion a restored backup would undo is
 * written down in the deletion's own transaction, by account number
 * only, and a restore replays it.
 * Runs in its own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_deletion_log_test';
const U = (n: number) => `00000000-0000-4000-8000-0000000120${String(n).padStart(2, '0')}`;
const [ANN, BOB, CAROL, DAVE] = [1, 2, 3, 4].map(U);

let pool: ReturnType<typeof makePool>;

type Q = (sql: string, params?: unknown[]) => Promise<any>;
async function as<T>(role: string, uid: string | null, fn: (q: Q) => Promise<T>): Promise<T> {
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
const me = <T,>(uid: string, fn: (q: Q) => Promise<T>) => as('authenticated', uid, fn);
const log = async () =>
  (await pool.query(`select kind, user_id, subject from deletion_log order by id`)).rows as {
    kind: string;
    user_id: string;
    subject: string | null;
  }[];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await pool.query(sql, params)).rows[0].n);

/** A player with a ship and its share link, a lens and its share link, and two logbook events. */
async function player(id: string, handle: string) {
  await pool.query(`insert into users (id, handle) values ($1, $2)`, [id, handle]);
  await pool.query(`insert into auth.users (id, created_at) values ($1, now() - interval '30 days')`, [id]);
  const ship = (
    await pool.query(
      `insert into fleet (user_id, vehicle_uuid, recorded_build) values ($1, gen_random_uuid(), 'test') returning id`,
      [id],
    )
  ).rows[0].id;
  await pool.query(`insert into fleet_share (ship_id, user_id, slug, payload, snapshot_at, vehicle_uuid) values ($1, $2, $3, '{}', now(), gen_random_uuid())`, [
    ship,
    id,
    `ship-${handle}-0001`,
  ]);
  const lens = (
    await pool.query(`insert into lenses (user_id, name, kind) values ($1, 'stock', 'materials') returning id`, [id])
  ).rows[0].id;
  await pool.query(
    `insert into lens_shares (lens_id, user_id, name, slug, payload) values ($1, $2, 'link', $3, '[]')`,
    [lens, id, `lens-${handle}-0001`],
  );
  await pool.query(
    `insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
     values ($1, now(), 'balance', '{"balance": 1}', 'k-0000001'), ($1, now(), 'balance', '{"balance": 2}', 'k-0000002')`,
    [id],
  );
}

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
  await pool.query(
    `create table auth.users (id uuid primary key, created_at timestamptz not null default now(),
       raw_user_meta_data jsonb not null default '{}', raw_app_meta_data jsonb not null default '{}')`,
  );
  for (const [id, handle] of [
    [ANN, 'ann'],
    [BOB, 'bob'],
    [CAROL, 'carol'],
    [DAVE, 'dave'],
  ]) {
    await player(id, handle);
  }
});

afterAll(async () => {
  await pool.end();
});

it('the log holds an account number, a kind, a time and a slug — nothing else', async () => {
  const cols = await pool.query(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'deletion_log' order by ordinal_position`,
  );
  expect(cols.rows.map((r) => r.column_name)).toEqual(['id', 'at', 'kind', 'user_id', 'subject']);
});

it('no API role reads the log, writes it, or replays it', async () => {
  for (const [role, uid] of [
    ['anon', null],
    ['authenticated', ANN],
  ] as const) {
    await expect(as(role, uid, (q) => q(`select * from deletion_log`))).rejects.toThrow(/permission denied/);
    await expect(
      as(role, uid, (q) => q(`insert into deletion_log (kind, user_id) values ('account', $1)`, [BOB])),
    ).rejects.toThrow(/permission denied/);
    await expect(as(role, uid, (q) => q(`delete from deletion_log`))).rejects.toThrow(/permission denied/);
    await expect(
      as(role, uid, (q) => q(`select deletion_log_note('account', $1)`, [BOB])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(role, uid, (q) => q(`select * from deletion_log_replay('[]'::jsonb, now())`)),
    ).rejects.toThrow(/permission denied/);
  }
});

it('deleting the logbook is written down; the 90-day prune is not', async () => {
  await me(BOB, (q) => q(`select logbook_clear()`));
  expect(await count(`select count(*) n from logbook_events where user_id = $1`, [BOB])).toBe(0);
  expect(await log()).toEqual([{ kind: 'logbook', user_id: BOB, subject: null }]);
  // old events going by themselves are no deletion anybody asked for
  await pool.query(`update logbook_events set occurred_at = now() - interval '200 days' where user_id = $1`, [CAROL]);
  await pool.query(`select logbook_prune(90)`);
  expect(await count(`select count(*) n from logbook_events where user_id = $1`, [CAROL])).toBe(0);
  expect((await log()).length).toBe(1);
});

it('a share link taken down is written down, whoever took it down', async () => {
  await pool.query(`delete from deletion_log`);
  // by its owner
  await me(BOB, (q) => q(`delete from lens_shares where slug = 'lens-bob-0001'`));
  await me(BOB, (q) => q(`update fleet_share set payload = null, revoked_at = now() where slug = 'ship-bob-0001'`));
  // by the admin console, which runs these two statements (admin/server)
  await pool.query(`delete from lens_shares where user_id = $1`, [CAROL]);
  await pool.query(
    `update fleet_share set payload = null, revoked_at = now() where user_id = $1 and revoked_at is null`,
    [CAROL],
  );
  expect(await log()).toEqual([
    { kind: 'lens_share', user_id: BOB, subject: 'lens-bob-0001' },
    { kind: 'ship_share', user_id: BOB, subject: 'ship-bob-0001' },
    { kind: 'lens_share', user_id: CAROL, subject: 'lens-carol-0001' },
    { kind: 'ship_share', user_id: CAROL, subject: 'ship-carol-0001' },
  ]);
  // revoking what is revoked already is no new deletion
  await pool.query(`update fleet_share set revoked_at = now() where user_id = $1`, [CAROL]);
  expect((await log()).length).toBe(4);
});

it('a deletion that did not happen is not written down', async () => {
  await pool.query(`delete from deletion_log`);
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`delete from users where id = $1`, [ANN]);
    expect((await client.query(`select count(*)::int n from deletion_log`)).rows[0].n).toBeGreaterThan(0);
    await client.query('rollback');
  } finally {
    client.release();
  }
  expect(await log()).toEqual([]);
  expect(await count(`select count(*) n from users where id = $1`, [ANN])).toBe(1);
});

it('an account deleted by its owner, and one deleted from the admin console, are both written down', async () => {
  await pool.query(`delete from deletion_log`);
  await me(ANN, (q) => q(`select delete_account()`));
  // the admin console's four statements (admin/server/index.ts)
  await pool.query(`delete from wishlist_entries where user_id = $1`, [CAROL]);
  await pool.query(`delete from users where id = $1`, [CAROL]);
  await pool.query(`delete from holding_changes where user_id = $1`, [CAROL]);
  await pool.query(`delete from auth.users where id = $1`, [CAROL]);
  const accounts = (await log()).filter((r) => r.kind === 'account');
  expect(accounts).toEqual([
    { kind: 'account', user_id: ANN, subject: null },
    { kind: 'account', user_id: CAROL, subject: null },
  ]);
  // what went with Ann's account is there too (her links), harmlessly
  expect((await log()).filter((r) => r.user_id === ANN).map((r) => r.kind).sort()).toEqual([
    'account',
    'lens_share',
    'ship_share',
  ]);
});

it('after a restore the log is replayed: what was deleted since the backup goes again', async () => {
  // the backup is taken now: Dave is whole
  const { since } = (await pool.query(`select clock_timestamp() as since`)).rows[0];
  // …then Dave takes a link down and deletes his account
  await me(DAVE, (q) => q(`delete from lens_shares where slug = 'lens-dave-0001'`));
  await me(DAVE, (q) => q(`select delete_account()`));
  // the hourly copy, as the sync box reads it
  const copy = (await pool.query(`select at, kind, user_id, subject from deletion_log order by id`)).rows;
  expect(await count(`select count(*) n from users where id = $1`, [DAVE])).toBe(0);
  // the restore: the backup's state is back — Dave, his link, his logbook
  await pool.query(`delete from deletion_log`);
  await player(DAVE, 'dave');
  expect(await count(`select count(*) n from lens_shares where user_id = $1`, [DAVE])).toBe(1);

  const done = (
    await pool.query(`select kind, replayed from deletion_log_replay($1::jsonb, $2)`, [JSON.stringify(copy), since])
  ).rows;
  const by = Object.fromEntries(done.map((r) => [r.kind, r.replayed]));
  expect(by.account).toBe(1);
  expect(by.lens_share).toBeGreaterThanOrEqual(1);
  for (const table of ['users', 'auth.users']) {
    expect(await count(`select count(*) n from ${table} where id = $1`, [DAVE])).toBe(0);
  }
  for (const table of ['lens_shares', 'fleet_share', 'logbook_events', 'lenses', 'fleet']) {
    expect(await count(`select count(*) n from ${table} where user_id = $1`, [DAVE])).toBe(0);
  }
  // Ann and Carol were deleted BEFORE this backup: their rows in the copy are skipped
  expect(by.account).toBe(1);
});

it('a row older than the backup is skipped: a logbook cleared before it keeps what came after', async () => {
  const old = [{ at: '2026-01-01T00:00:00Z', kind: 'logbook', user_id: BOB, subject: null }];
  await pool.query(
    `insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
     values ($1, now(), 'balance', '{"balance": 3}', 'k-0000003')`,
    [BOB],
  );
  const done = (
    await pool.query(`select kind, replayed from deletion_log_replay($1::jsonb, now())`, [JSON.stringify(old)])
  ).rows;
  expect(done.every((r) => r.replayed === 0)).toBe(true);
  expect(await count(`select count(*) n from logbook_events where user_id = $1`, [BOB])).toBe(1);
  // a replay must be told when the backup was taken
  await expect(pool.query(`select * from deletion_log_replay('[]'::jsonb, null)`)).rejects.toThrow(/when the restored backup/);
});

it('a row is forgotten once no backup is left it could be replayed on', async () => {
  await pool.query(`delete from deletion_log`);
  await pool.query(
    `insert into deletion_log (at, kind, user_id) values (now() - interval '61 days', 'account', $1),
                                                           (now() - interval '59 days', 'account', $1)`,
    [ANN],
  );
  await me(BOB, (q) => q(`select logbook_clear()`));
  const rows = (await pool.query(`select kind, at < now() - interval '60 days' as old from deletion_log order by at`)).rows;
  expect(rows).toEqual([
    { kind: 'account', old: false },
    { kind: 'logbook', old: false },
  ]);
});
