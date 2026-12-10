/**
 * Integration tests for migration 00099 (051): Stash sets — a named
 * list of lines, own rows, one set per line, capped.
 * Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_stash_sets_test';
const ANN = '00000000-0000-4000-8000-0000000051a1';
const BOB = '00000000-0000-4000-8000-0000000051b2';
const HELMET = '33333333-3333-4333-8333-3333333351aa';
const CORE = '33333333-3333-4333-8333-3333333351bb';
const ARMS = '33333333-3333-4333-8333-3333333351cc';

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
  await pool.query(`insert into users (id, handle) values ($1, 'sets-ann'), ($2, 'sets-bob')`, [ANN, BOB]);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from stash_sets');
});

/** run `fn` as the authenticated user `uid` inside one transaction */
async function asUser<T>(uid: string, fn: (q: (sql: string, params?: unknown[]) => Promise<any>) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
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

const pieces = (...p: Array<[string, number | null]>) => JSON.stringify(p.map(([item_uuid, quality]) => ({ item_uuid, quality })));
const create = async (user: string, name: string, p: string) =>
  (await asUser(user, (q) => q(`select create_stash_set($1, $2::jsonb) as id`, [name, p]))).rows[0].id as string;

it('create_stash_set makes the set and its pieces, whole or not at all', async () => {
  const id = await create(ANN, '  Morozov suit ', pieces([HELMET, 883], [CORE, 883]));
  const set = (await pool.query(`select name, user_id from stash_sets where id = $1`, [id])).rows[0];
  expect(set).toEqual({ name: 'Morozov suit', user_id: ANN });
  expect((await pool.query(`select count(*)::int as n from stash_set_pieces where set_id = $1`, [id])).rows[0].n).toBe(2);
  // one piece is no set; a failed piece leaves no set behind
  await expect(create(ANN, 'Lonely', pieces([ARMS, 883]))).rejects.toThrow(/two or more/);
  await expect(create(ANN, 'Clash', pieces([ARMS, 883], [HELMET, 883]))).rejects.toThrow(/one_set_per_line/);
  expect((await pool.query(`select count(*)::int as n from stash_sets`)).rows[0].n).toBe(1);
});

it('a line belongs to one set per account — another quality, or another account, is another line', async () => {
  await create(ANN, 'A', pieces([HELMET, 883], [CORE, 883]));
  await create(ANN, 'B', pieces([HELMET, 910], [CORE, 910]));
  await create(BOB, 'A', pieces([HELMET, 883], [CORE, 883]));
  await create(ANN, 'Loot', pieces([HELMET, null], [CORE, null]));
  await expect(create(ANN, 'Loot 2', pieces([HELMET, null], [ARMS, null]))).rejects.toThrow(/one_set_per_line/);
});

it('rows are the owner\'s alone, and a piece cannot hang on a stranger\'s set', async () => {
  const id = await create(ANN, 'A', pieces([HELMET, 883], [CORE, 883]));
  expect((await asUser(BOB, (q) => q(`select * from stash_sets`))).rows).toEqual([]);
  expect((await asUser(BOB, (q) => q(`select * from stash_set_pieces`))).rows).toEqual([]);
  await expect(
    asUser(BOB, (q) => q(`insert into stash_set_pieces (set_id, item_uuid, quality) values ($1, $2, 883)`, [id, ARMS])),
  ).rejects.toThrow(/foreign key|row-level security/);
  // the owner renames, adds a piece, takes one out, and removing the set takes its pieces
  await asUser(ANN, (q) => q(`update stash_sets set name = 'Renamed' where id = $1`, [id]));
  await asUser(ANN, (q) => q(`insert into stash_set_pieces (set_id, item_uuid, quality) values ($1, $2, 883)`, [id, ARMS]));
  await asUser(ANN, (q) => q(`delete from stash_set_pieces where set_id = $1 and item_uuid = $2`, [id, HELMET]));
  await expect(asUser(ANN, (q) => q(`update stash_sets set user_id = $2 where id = $1`, [id, BOB]))).rejects.toThrow(/permission denied/);
  await asUser(ANN, (q) => q(`delete from stash_sets where id = $1`, [id]));
  expect((await pool.query(`select count(*)::int as n from stash_set_pieces`)).rows[0].n).toBe(0);
});

it('caps: twelve pieces per set', async () => {
  const many = Array.from({ length: 13 }, (_, i) => [`33333333-3333-4333-8333-${String(i).padStart(12, '0')}`, 500] as [string, number]);
  await expect(create(ANN, 'Too many', pieces(...many))).rejects.toThrow(/twelve pieces/);
  await create(ANN, 'Twelve', pieces(...many.slice(0, 12)));
});
