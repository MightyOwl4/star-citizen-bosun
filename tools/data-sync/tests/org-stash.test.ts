/**
 * Integration tests for migration 00098 (050 part D): the org stash —
 * a second, stash-kind lens on a membership, the pool's shelves, and
 * the lens caps per kind.
 * Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_org_stash_test';
const ANN = '00000000-0000-4000-8000-0000000050a1';
const BOB = '00000000-0000-4000-8000-0000000050b2';
const GOLD = '11111111-1111-4111-8111-1111111150aa';
const HELMET = '33333333-3333-4333-8333-3333333350aa';

let pool: ReturnType<typeof makePool>;
let orgId: number;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
  await pool.query(`insert into users (id, handle) values ($1, 'stash-ann'), ($2, 'stash-bob')`, [ANN, BOB]);
});

afterAll(async () => {
  await pool.end();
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

const lens = async (user: string, kind: string, name = `${kind} lens`) =>
  (await pool.query(`insert into lenses (user_id, name, kind) values ($1, $2, $3) returning id`, [user, name, kind]))
    .rows[0].id as number;
const member = async (user: string) =>
  (await pool.query(`select * from org_members where org_id = $1 and user_id = $2`, [orgId, user])).rows[0];
const contribute = (user: string, memberId: number, subject: string, shelf: string, stats: unknown = null) =>
  asUser(user, (q) =>
    q(
      `insert into org_contributions (member_id, org_id, user_id, subject_uuid, quality, quantity, unit, shelf, stats)
       values ($1, $2, $3, $4, 900, 2, $5, $6, $7)`,
      [memberId, orgId, user, subject, shelf === 'items' ? 'count' : 'scu', shelf, stats === null ? null : JSON.stringify(stats)],
    ),
  );
const pool$ = async () =>
  (await pool.query(`select shelf, subject_uuid from org_contributions where org_id = $1 order by shelf`, [orgId])).rows;

beforeEach(async () => {
  await pool.query('delete from orgs');
  await pool.query('delete from lenses');
  orgId = (await asUser(ANN, (q) => q(`select (create_org('Stash Co')).id as id`))).rows[0].id;
  await pool.query(`insert into org_members (org_id, user_id) values ($1, $2)`, [orgId, BOB]);
});

it('attach_lens fills the column of the lens kind; either one makes a contributor', async () => {
  const mats = await lens(ANN, 'materials');
  const gear = await lens(ANN, 'items');
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, gear]));
  let m = await member(ANN);
  expect([m.lens_id, m.stash_lens_id]).toEqual([null, String(gear)]);
  // a stash lens alone counts toward the draft threshold
  expect((await pool.query(`select org_contributor_count($1) as n`, [orgId])).rows[0].n).toBe(1);
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, mats]));
  m = await member(ANN);
  expect([m.lens_id, m.stash_lens_id]).toEqual([String(mats), String(gear)]);
  // two lenses, still one contributor
  expect((await pool.query(`select org_contributor_count($1) as n`, [orgId])).rows[0].n).toBe(1);
  // a commodities lens has no shelf in an org
  const trade = await lens(ANN, 'commodities');
  await expect(asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, trade]))).rejects.toThrow(/cannot be attached/);
});

it('a pool row is written only under the lens of its own shelf', async () => {
  const gear = await lens(BOB, 'items');
  await asUser(BOB, (q) => q(`select attach_lens($1, $2)`, [orgId, gear]));
  const m = await member(BOB);
  // no materials lens: the materials shelf is closed to Bob
  await expect(contribute(BOB, m.id, GOLD, 'materials')).rejects.toThrow(/row-level security/);
  await contribute(BOB, m.id, HELMET, 'items', { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [] });
  expect(await pool$()).toEqual([{ shelf: 'items', subject_uuid: HELMET }]);
  // stats belong to gear, and stay small
  await expect(
    pool.query(`update org_contributions set shelf = 'materials' where org_id = $1`, [orgId]),
  ).rejects.toThrow(/org_contributions_stats_shape/);
  await expect(
    pool.query(`update org_contributions set stats = $2 where org_id = $1`, [orgId, JSON.stringify({ pad: 'x'.repeat(3000) })]),
  ).rejects.toThrow(/org_contributions_stats_shape/);
  // …and have a form (00119): a member's client writes them, every other member's reads them
  await expect(
    asUser(BOB, (q) => q(`update org_contributions set stats = $2 where org_id = $1`, [orgId, JSON.stringify({ lines: 'x' })])),
  ).rejects.toThrow(/org_contributions_stats_well_formed/);
});

it('detach by kind wipes that shelf only; without a kind, both', async () => {
  const mats = await lens(ANN, 'materials');
  const gear = await lens(ANN, 'items');
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, mats]));
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, gear]));
  const m = await member(ANN);
  await contribute(ANN, m.id, GOLD, 'materials');
  await contribute(ANN, m.id, HELMET, 'items');

  await asUser(ANN, (q) => q(`select detach_lens($1, null, 'items')`, [orgId]));
  expect(await pool$()).toEqual([{ shelf: 'materials', subject_uuid: GOLD }]);
  expect((await member(ANN)).lens_id).toBe(String(mats));

  // deleting the stash lens itself detaches through the FK's SET NULL
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, gear]));
  await contribute(ANN, m.id, HELMET, 'items');
  await pool.query(`delete from lenses where id = $1`, [gear]);
  expect((await member(ANN)).stash_lens_id).toBeNull();
  expect(await pool$()).toEqual([{ shelf: 'materials', subject_uuid: GOLD }]);

  // the two-argument call (a client from before 00098) drops everything
  const gear2 = await lens(ANN, 'items', 'gear again');
  await asUser(ANN, (q) => q(`select attach_lens($1, $2)`, [orgId, gear2]));
  await contribute(ANN, m.id, HELMET, 'items');
  await asUser(ANN, (q) => q(`select detach_lens($1, $2)`, [orgId, ANN]));
  const after = await member(ANN);
  expect([after.lens_id, after.stash_lens_id]).toEqual([null, null]);
  expect(await pool$()).toEqual([]);
});

it('lens caps count per kind: five materials lenses leave room for stash ones', async () => {
  for (let i = 0; i < 5; i++) await lens(BOB, 'materials', `m${i}`);
  await expect(lens(BOB, 'materials', 'm5')).rejects.toThrow(/Lens cap reached/);
  for (let i = 0; i < 5; i++) await lens(BOB, 'items', `s${i}`);
  await expect(lens(BOB, 'items', 's5')).rejects.toThrow(/Lens cap reached/);

  // the org's own lenses: five per kind, through the owner's policy
  const orgLens = (kind: string, name: string) =>
    asUser(ANN, (q) => q(`insert into lenses (org_id, name, kind) values ($1, $2, $3)`, [orgId, name, kind]));
  for (let i = 0; i < 5; i++) await orgLens('materials', `om${i}`);
  await expect(orgLens('materials', 'om5')).rejects.toThrow(/Lens cap reached: up to five lenses of a kind per organisation/);
  await orgLens('items', 'os0');
});
