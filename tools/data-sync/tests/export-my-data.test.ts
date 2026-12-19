/**
 * Migration 00121 — a player's own data as one file (066 T43;
 * COMMITMENT.md: "you can take your data with you in a file").
 * The export holds the caller's rows and nobody else's, carries no
 * key, and no table that hangs on an account can stay out of it
 * unnoticed. Runs in its own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_export_test';
const U = (n: number) => `00000000-0000-4000-8000-0000000121${String(n).padStart(2, '0')}`;
const [ANN, BOB] = [1, 2].map(U);

/** Tables that hang on an account and are NOT in the file, and why. */
const LEFT_OUT: Record<string, string> = {
  orgs: 'the organisation as a whole is not one member’s (their membership is in)',
  org_invites: 'the organisation’s',
  org_wishlist: 'the organisation’s (the member’s pledges are in)',
};

let pool: ReturnType<typeof makePool>;

async function as<T>(role: string, uid: string | null, sql: string): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    if (uid) await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const out = await client.query(sql);
    await client.query('commit');
    return out.rows[0] as T;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
const exportOf = async (uid: string) =>
  (await as<{ export_my_data: any }>('authenticated', uid, 'select export_my_data()')).export_my_data;

async function player(id: string, handle: string) {
  await pool.query(`insert into users (id, handle) values ($1, $2)`, [id, handle]);
  await pool.query(`insert into auth.users (id, created_at) values ($1, now() - interval '30 days')`, [id]);
  const ship = (
    await pool.query(
      `insert into fleet (user_id, vehicle_uuid, recorded_build) values ($1, gen_random_uuid(), 'test') returning id`,
      [id],
    )
  ).rows[0].id;
  await pool.query(
    `insert into fleet_share (ship_id, user_id, slug, payload, snapshot_at, vehicle_uuid) values ($1, $2, $3, '{}', now(), gen_random_uuid())`,
    [ship, id, `ship-${handle}-0001`],
  );
  const lens = (
    await pool.query(`insert into lenses (user_id, name, kind) values ($1, 'stock', 'materials') returning id`, [id])
  ).rows[0].id;
  await pool.query(`insert into lens_shares (lens_id, user_id, name, slug, payload) values ($1, $2, 'link', $3, '[]')`, [
    lens,
    id,
    `lens-${handle}-0001`,
  ]);
  await pool.query(
    `insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
     values ($1, now(), 'balance', '{"balance": 1}', $2), ($1, now(), 'balance', '{"balance": 2}', $3)`,
    [id, `k-${handle}-0001`, `k-${handle}-0002`],
  );
  await pool.query(`insert into mcp_grants (user_id, name, token_hash) values ($1, 'chat', $2)`, [id, `hash-of-${handle}`]);
  await pool.query(`insert into integrations (user_id, kind, enabled, sink_token) values ($1, 'scmdb', true, $2)`, [
    id,
    `sink-of-${handle}-padded-to-thirty-two-characters`,
  ]);
  await pool.query(
    `insert into uex_accounts (user_id, secret_key_enc, uex_user_id, uex_username) values ($1, $2, 7, $3)`,
    [id, `sealed-key-of-${handle}-padded-to-length`, `${handle}-on-uex`],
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
  // a share link's trigger looks the account up in Supabase's own table
  await pool.query(
    `create table auth.users (id uuid primary key, created_at timestamptz not null default now(),
       raw_user_meta_data jsonb not null default '{}', raw_app_meta_data jsonb not null default '{}')`,
  );
  await player(ANN, 'ann');
  await player(BOB, 'bob');
});

afterAll(async () => {
  await pool?.end();
});

it('holds the caller’s own rows, table by table, and nobody else’s', async () => {
  const file = await exportOf(ANN);
  expect(file.format).toBe('bosun-export');
  expect(file.version).toBe(1);
  expect(file.account).toBe(ANN);
  expect(file.exported_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  const t = file.tables;
  expect(t.users).toHaveLength(1);
  expect(t.users[0].handle).toBe('ann');
  expect(t.fleet).toHaveLength(1);
  expect(t.fleet_share.map((r: any) => r.slug)).toEqual(['ship-ann-0001']);
  expect(t.lens_shares.map((r: any) => r.slug)).toEqual(['lens-ann-0001']);
  expect(t.logbook_events).toHaveLength(2);
  expect(t.holdings).toEqual([]); // an empty table is there, and empty
  const text = JSON.stringify(file);
  expect(text).not.toContain(BOB);
  expect(text).not.toContain('bob');
});

it('carries no key: the UEX key, a connection’s token hash and the event token stay out', async () => {
  const file = await exportOf(ANN);
  const text = JSON.stringify(file);
  for (const secret of ['hash-of-ann', 'sink-of-ann', 'sealed-key-of-ann']) expect(text).not.toContain(secret);
  // the rows themselves are in, without those columns
  expect(file.tables.mcp_grants[0].name).toBe('chat');
  expect(file.tables.mcp_grants[0]).not.toHaveProperty('token_hash');
  expect(file.tables.uex_accounts[0].uex_username).toBe('ann-on-uex');
  expect(file.tables.uex_accounts[0]).not.toHaveProperty('secret_key_enc');
  expect(file.tables.integrations[0]).not.toHaveProperty('sink_token');
});

it('is for a signed-in player only', async () => {
  await expect(as('anon', null, 'select export_my_data()')).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', null, 'select export_my_data()')).rejects.toThrow(/not signed in/);
});

it('no table that hangs on an account stays out of the file unnoticed', async () => {
  // every table reachable from `users` over foreign keys, however deep
  const r = await pool.query(`
    with recursive hangs(oid) as (
      select 'public.users'::regclass::oid
      union
      select k.conrelid from pg_constraint k join hangs h on k.confrelid = h.oid
       where k.contype = 'f' and k.connamespace = 'public'::regnamespace
    )
    select c.relname from hangs join pg_class c on c.oid = hangs.oid order by 1`);
  const hanging = r.rows.map((x) => x.relname as string);
  const exported = Object.keys((await exportOf(ANN)).tables);
  expect(hanging.length).toBeGreaterThan(30);
  expect(hanging.filter((t) => !exported.includes(t) && !(t in LEFT_OUT))).toEqual([]);
  // and the two lists do not rot: nothing named twice, nothing named that is gone
  expect(exported.filter((t) => t in LEFT_OUT)).toEqual([]);
  const all = (await pool.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`)).rows.map(
    (x) => x.relname,
  );
  expect([...exported, ...Object.keys(LEFT_OUT)].filter((t) => !all.includes(t))).toEqual([]);
});
