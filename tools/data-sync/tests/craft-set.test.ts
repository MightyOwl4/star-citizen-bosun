/**
 * Integration tests for migrations 00095 + 00096 (048): craft_set —
 * the pieces of a wishlist set crafted together (one suit or several),
 * uniformly, whole or not at all.
 * Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_craft_set_test';
const TEST_USER = '00000000-0000-4000-8000-00000000c5e7';
const OTHER_USER = '00000000-0000-4000-8000-00000000c5e8';
const MAT_A = '11111111-1111-4111-8111-11111111111a';
const MAT_B = '11111111-1111-4111-8111-11111111111b';
const LOC = '22222222-2222-4222-8222-222222222222';
const ELSEWHERE = '22222222-2222-4222-8222-222222222223';
const HELMET = '33333333-3333-4333-8333-333333333301';
const CORE = '33333333-3333-4333-8333-333333333302';
const BP_HELMET = '44444444-4444-4444-8444-444444444401';
const BP_CORE = '44444444-4444-4444-8444-444444444402';
const SET = '55555555-5555-4555-8555-555555555501';
const OTHER_SET = '55555555-5555-4555-8555-555555555502';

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
  await pool.query(`insert into users (id, handle) values ($1, 'set-tester'), ($2, 'set-other')`, [
    TEST_USER,
    OTHER_USER,
  ]);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from craft_log where user_id = any($1::uuid[])', [[TEST_USER, OTHER_USER]]);
  await pool.query('delete from wishlist_entries where user_id = any($1::uuid[])', [[TEST_USER, OTHER_USER]]);
  await pool.query('delete from holdings where user_id = any($1::uuid[])', [[TEST_USER, OTHER_USER]]);
});

const mat = async (materialUuid: string, quality: number, qty: number, locationUuid = LOC) =>
  (
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, $4, $5, 'scu', '4.10.0-TEST') returning id`,
      [TEST_USER, materialUuid, locationUuid, quality, qty],
    )
  ).rows[0].id as number;

const wish = async (blueprintUuid: string, setGroup: string | null, user = TEST_USER, count = 1) =>
  (
    await pool.query(
      `insert into wishlist_entries (user_id, blueprint_uuid, set_group, count) values ($1, $2, $3, $4) returning id`,
      [user, blueprintUuid, setGroup, count],
    )
  ).rows[0].id as number;

/** one piece of the plan: both slots at the given qualities */
const piece = (
  itemUuid: string,
  entryId: number,
  qA: number,
  qB: number,
  deductions: { holding_id: number; take: number }[],
  locationUuid = LOC,
) => ({
  item_uuid: itemUuid,
  quality: Math.round((qA + qB) / 2),
  location_uuid: locationUuid,
  recorded_build: '4.10.0-TEST',
  slot_qualities: [
    { ordinal: 0, quality: qA, material_uuid: MAT_A },
    { ordinal: 1, quality: qB, material_uuid: MAT_B },
  ],
  deductions,
  wishlist_entry_id: entryId,
});

async function craftSet(crafts: unknown[], user: string | null = TEST_USER) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    if (user) await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const r = await client.query('select craft_set($1::jsonb) as n', [JSON.stringify(crafts)]);
    await client.query('commit');
    return r.rows[0].n as number;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/** materials left, crafted products, entry progress, log lines */
const state = async () => ({
  mats: (
    await pool.query(
      `select material_uuid as m, quality as q, quantity::float as n from holdings
        where user_id = $1 and material_uuid is not null order by material_uuid, quality`,
      [TEST_USER],
    )
  ).rows,
  products: (
    await pool.query(
      `select item_uuid as item, quality as q, quantity::int as n from holdings
        where user_id = $1 and item_uuid is not null order by item_uuid`,
      [TEST_USER],
    )
  ).rows,
  crafted: (
    await pool.query(
      `select crafted_count as n from wishlist_entries where user_id = $1 order by id`,
      [TEST_USER],
    )
  ).rows.map((r) => r.n as number),
  logged: (await pool.query('select count(*)::int as n from craft_log where user_id = $1', [TEST_USER]))
    .rows[0].n as number,
});

describe('craft_set (00095, 00096)', () => {
  it('crafts every piece from one quality per slot, logs each, +1s each entry', async () => {
    const a = await mat(MAT_A, 900, 5);
    const b = await mat(MAT_B, 800, 2);
    const helmet = await wish(BP_HELMET, SET);
    const core = await wish(BP_CORE, SET);
    const n = await craftSet([
      piece(HELMET, helmet, 900, 800, [{ holding_id: a, take: 1 }, { holding_id: b, take: 0.5 }]),
      piece(CORE, core, 900, 800, [{ holding_id: a, take: 2 }, { holding_id: b, take: 1.5 }]),
    ]);
    expect(n).toBe(2);
    expect(await state()).toEqual({
      mats: [{ m: MAT_A, q: 900, n: 2 }], // MAT_B is used up, its row gone
      products: [
        { item: HELMET, q: 850, n: 1 },
        { item: CORE, q: 850, n: 1 },
      ],
      crafted: [1, 1],
      logged: 2,
    });
    // the blueprint on the log comes from each piece's entry
    const bps = await pool.query('select blueprint_uuid from craft_log where user_id = $1 order by id', [TEST_USER]);
    expect(bps.rows.map((r) => r.blueprint_uuid)).toEqual([BP_HELMET, BP_CORE]);
  });

  it('crafts two suits in one run — each piece twice, from the same one quality', async () => {
    const a = await mat(MAT_A, 900, 6);
    const b = await mat(MAT_B, 800, 4);
    const helmet = await wish(BP_HELMET, SET, TEST_USER, 2);
    const core = await wish(BP_CORE, SET, TEST_USER, 3);
    const h = () => piece(HELMET, helmet, 900, 800, [{ holding_id: a, take: 1 }, { holding_id: b, take: 0.5 }]);
    const c = () => piece(CORE, core, 900, 800, [{ holding_id: a, take: 2 }, { holding_id: b, take: 1.5 }]);
    expect(await craftSet([h(), c(), h(), c()])).toBe(4);
    expect(await state()).toEqual({
      mats: [], // both piles used up exactly
      products: [
        { item: HELMET, q: 850, n: 2 },
        { item: CORE, q: 850, n: 2 },
      ],
      crafted: [2, 2],
      logged: 4,
    });
  });

  describe('refuses, and nothing changes', () => {
    let a: number;
    let a2: number;
    let b: number;
    let helmet: number;
    let core: number;
    let before: Awaited<ReturnType<typeof state>>;
    beforeEach(async () => {
      a = await mat(MAT_A, 900, 5);
      a2 = await mat(MAT_A, 950, 5);
      b = await mat(MAT_B, 800, 5);
      helmet = await wish(BP_HELMET, SET);
      core = await wish(BP_CORE, SET);
      before = await state();
    });
    const good = (item: string, entry: number) =>
      piece(item, entry, 900, 800, [{ holding_id: a, take: 1 }, { holding_id: b, take: 1 }]);
    const refused = async (crafts: unknown[], why: RegExp, user: string | null = TEST_USER) => {
      await expect(craftSet(crafts, user)).rejects.toThrow(why);
      expect(await state()).toEqual(before);
    };

    it('no session', () => refused([good(HELMET, helmet), good(CORE, core)], /not signed in/, null));

    it('a single piece', () => refused([good(HELMET, helmet)], /two or more pieces/));

    it('one entry named twice is still a single piece', () =>
      refused([good(HELMET, helmet), good(CORE, helmet)], /two or more pieces/));

    it('one piece more often than the other', () =>
      refused([good(HELMET, helmet), good(CORE, core), good(HELMET, helmet)], /same number of times/));

    it('more suits than a piece still wants', () =>
      refused(
        [good(HELMET, helmet), good(CORE, core), good(HELMET, helmet), good(CORE, core)],
        /does not want that many/,
      ));

    it('more than six suits', async () => {
      await pool.query('update wishlist_entries set count = 7 where id = any($1::bigint[])', [[helmet, core]]);
      before = await state();
      const seven = Array.from({ length: 7 }, () => [good(HELMET, helmet), good(CORE, core)]).flat();
      await refused(seven, /six suits at most/);
    });

    it('a slot at a different quality on one piece', () =>
      refused(
        [
          good(HELMET, helmet),
          piece(CORE, core, 950, 800, [{ holding_id: a2, take: 1 }, { holding_id: b, take: 1 }]),
        ],
        /not uniform/,
      ));

    it('a blend smuggled in through the takes', () =>
      refused(
        [
          good(HELMET, helmet),
          // declares q900 for slot 0 but tops up from the q950 pile
          piece(CORE, core, 900, 800, [
            { holding_id: a, take: 0.5 },
            { holding_id: a2, take: 0.5 },
            { holding_id: b, take: 1 },
          ]),
        ],
        /not exact/,
      ));

    it('a piece that names fewer slots', async () => {
      const short = { ...good(CORE, core), slot_qualities: [{ ordinal: 0, quality: 900, material_uuid: MAT_A }] };
      await refused([good(HELMET, helmet), short], /one slot structure/);
    });

    it('pieces of two different sets, or a stand-alone entry', async () => {
      const stray = await wish(BP_CORE, OTHER_SET);
      const alone = await wish(BP_CORE, null);
      before = await state();
      await refused([good(HELMET, helmet), good(CORE, stray)], /different sets/);
      await refused([good(HELMET, helmet), good(CORE, alone)], /not part of a set/);
    });

    it('a fulfilled piece', async () => {
      await pool.query('update wishlist_entries set crafted_count = count where id = $1', [core]);
      before = await state();
      await refused([good(HELMET, helmet), good(CORE, core)], /already fulfilled/);
    });

    it("someone else's entries", () =>
      refused([good(HELMET, helmet), good(CORE, core)], /gone, already fulfilled, or not part of a set/, OTHER_USER));

    it('two locations', () =>
      refused(
        [good(HELMET, helmet), { ...good(CORE, core), location_uuid: ELSEWHERE }],
        /one location/,
      ));

    it('a piece with nothing deducted', () =>
      refused([good(HELMET, helmet), { ...good(CORE, core), deductions: [] }], /deducts its materials/));

    it('stock that runs out on the second piece rolls the first back', () =>
      refused(
        [
          piece(HELMET, helmet, 900, 800, [{ holding_id: a, take: 3 }, { holding_id: b, take: 1 }]),
          piece(CORE, core, 900, 800, [{ holding_id: a, take: 3 }, { holding_id: b, take: 1 }]),
        ],
        /no longer covers the take/,
      ));
  });
});
