/**
 * Integration tests for migration 00101 (055): MCP connections — a
 * read grant reaches mcp_read and nothing else; run as the real roles.
 * Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_mcp_grants_test';
const ANN = '00000000-0000-4000-8000-0000000055a1';
const BOB = '00000000-0000-4000-8000-0000000055b2';
const IRON = '33333333-3333-4333-8333-3333333355aa';
const PLACE = '44444444-4444-4444-8444-4444444455aa';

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
  await pool.query(`insert into users (id, handle) values ($1, 'mcp-ann'), ($2, 'mcp-bob')`, [ANN, BOB]);
  await pool.query(
    `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
     values ($1, $3, $4, 970, 12.5, 'scu', 't'), ($2, $3, $4, 500, 3, 'scu', 't')`,
    [ANN, BOB, IRON, PLACE],
  );
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from mcp_grants');
});

type Q = (sql: string, params?: unknown[]) => Promise<any>;

/** run `fn` as `role` (with `uid` as the jwt subject, when given) inside one transaction */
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

const connect = async (uid: string, name = 'Claude on my laptop') =>
  (await as('authenticated', uid, (q) => q(`select id, token from mcp_grant_create($1)`, [name]))).rows[0] as { id: string; token: string };
const read = async (token: string, what: string, args = '{}') =>
  (await as('anon', null, (q) => q(`select mcp_read($1, $2, $3::jsonb) as r`, [token, what, args]))).rows[0].r;

it('a connection returns its token once and stores only the hash', async () => {
  const { token } = await connect(ANN);
  expect(token).toMatch(/^bsn_[0-9a-f]{64}$/);
  const row = (await pool.query(`select name, token_hash, last_used_at from mcp_grants`)).rows[0];
  expect(row.name).toBe('Claude on my laptop');
  expect(Buffer.from(row.token_hash).toString('hex')).not.toContain(token.slice(4));
  expect(row.last_used_at).toBeNull();
});

it('the token reads its owner\'s ledger and only that', async () => {
  const { token } = await connect(ANN);
  const out = await read(token, 'materials');
  expect(out.holdings).toHaveLength(1);
  expect(out.holdings[0]).toMatchObject({ material_uuid: IRON, quality: 970, quantity: 12.5 });
  expect(out.holdings[0]).not.toHaveProperty('user_id');
  expect(out.truncated).toBe(false);
  for (const what of ['wishlist', 'presets', 'fleet', 'locker', 'history', 'whoami']) {
    await expect(read(token, what)).resolves.toBeTypeOf('object');
  }
  await expect(read(token, 'users')).rejects.toThrow(/unknown section/);
});

it('a read stamps last-used', async () => {
  const { token } = await connect(ANN);
  await read(token, 'whoami');
  expect((await pool.query(`select last_used_at from mcp_grants`)).rows[0].last_used_at).not.toBeNull();
});

it('a wrong, empty or revoked token is refused', async () => {
  const { id, token } = await connect(ANN);
  await expect(read('bsn_' + '0'.repeat(64), 'materials')).rejects.toThrow(/invalid_grant/);
  await expect(read('', 'materials')).rejects.toThrow(/invalid_grant/);
  await as('authenticated', ANN, (q) => q(`delete from mcp_grants where id = $1`, [id]));
  await expect(read(token, 'materials')).rejects.toThrow(/invalid_grant/);
});

it('trades never leak the other player\'s handle', async () => {
  await pool.query(
    `insert into trades (user_id, direction, facility, peer_handle, location_uuid, traded_at, recorded_build)
     values ($1, 'sell', 'discord', 'SomeoneElse', $2, now(), 't')`,
    [ANN, PLACE],
  );
  const { token } = await connect(ANN);
  const out = await read(token, 'history');
  expect(out.trades).toHaveLength(1);
  expect(JSON.stringify(out)).not.toContain('SomeoneElse');
  await pool.query('delete from trades');
});

it('anon cannot touch the table or mint a grant; the door is the only way in', async () => {
  await expect(as('anon', null, (q) => q(`select * from mcp_grants`))).rejects.toThrow(/permission denied/);
  await expect(as('anon', null, (q) => q(`select * from mcp_grant_create('x')`))).rejects.toThrow(/permission denied/);
  await expect(as('authenticated', ANN, (q) => q(`select mcp_read('x', 'materials')`))).rejects.toThrow(/permission denied/);
});

it('an account sees and revokes only its own connections, and never the hash', async () => {
  const ann = await connect(ANN);
  await connect(BOB, 'Bob');
  const seen = (await as('authenticated', BOB, (q) => q(`select id, name, created_at, last_used_at from mcp_grants`))).rows;
  expect(seen.map((r: any) => r.name)).toEqual(['Bob']);
  await expect(as('authenticated', BOB, (q) => q(`select token_hash from mcp_grants`))).rejects.toThrow(/permission denied/);
  const gone = await as('authenticated', BOB, (q) => q(`delete from mcp_grants where id = $1`, [ann.id]));
  expect(gone.rowCount).toBe(0);
  await expect(read(ann.token, 'whoami')).resolves.toMatchObject({ connection: 'Claude on my laptop' });
});

it('a hash cannot be planted and a row cannot be edited', async () => {
  await expect(
    as('authenticated', ANN, (q) => q(`insert into mcp_grants (user_id, name, token_hash) values ($1, 'x', '\\x00')`, [ANN])),
  ).rejects.toThrow(/permission denied/);
  await connect(ANN);
  await expect(as('authenticated', ANN, (q) => q(`update mcp_grants set name = 'y'`))).rejects.toThrow(/permission denied/);
});

it('ten connections per account, then the cap', async () => {
  for (let i = 0; i < 10; i++) await connect(ANN, `c${i}`);
  await expect(connect(ANN, 'eleventh')).rejects.toThrow(/Connection cap reached/);
  await expect(connect(BOB, 'still fine')).resolves.toHaveProperty('token');
});

// 00103: have / not have — owned marks only, own rows only
it('blueprints returns the owner\'s owned marks and nothing else', async () => {
  const mine = '99999999-0000-4000-8000-000000000001';
  const favOnly = '99999999-0000-4000-8000-000000000002';
  const bobs = '99999999-0000-4000-8000-000000000003';
  await pool.query(
    `insert into blueprint_flags (user_id, blueprint_uuid, favorite, owned)
     values ($1, $3, false, true), ($1, $4, true, false), ($2, $5, false, true)`,
    [ANN, BOB, mine, favOnly, bobs],
  );
  const { token } = await connect(ANN);
  const out = await read(token, 'blueprints');
  expect(out).toEqual({ owned: [mine] });
  await pool.query('delete from blueprint_flags');
});
