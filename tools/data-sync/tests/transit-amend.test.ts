/**
 * Integration tests for migration 00124 (069): a transit under way
 * can be amended — cargo left at a stop (whole, by box, by quantity),
 * more loaded from any place, the destination changed. Runs in its
 * own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_transit_amend_test';
const ME = '00000000-0000-4000-8000-00000000069a';
const OTHER = '00000000-0000-4000-8000-00000000069b';
const COPPER = '55555555-5555-4555-8555-555555555555';
const IRON = '66666666-6666-4666-8666-666666666666';
const ORIGIN = '22222222-2222-4222-8222-222222222201';
const DEST = '22222222-2222-4222-8222-222222222202';
const STOP = '22222222-2222-4222-8222-222222222203';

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
  await pool.query(`insert into users (id, handle) values ($1, 'amend-me'), ($2, 'amend-other')`, [ME, OTHER]);
});

afterEach(async () => {
  await pool.query('delete from transits where user_id in ($1, $2)', [ME, OTHER]);
  await pool.query('delete from holdings where user_id in ($1, $2)', [ME, OTHER]);
});

afterAll(async () => {
  await pool.end();
});

async function asUser<T>(user: string, fn: (q: typeof pool.query) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const out = await fn(client.query.bind(client) as typeof pool.query);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

const holdingAt = async (material: string, qty: number, quality: number, loc = ORIGIN, user = ME) =>
  (
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, $4, $5, 'scu', '5.0.0-TEST') returning id`,
      [user, material, loc, quality, qty],
    )
  ).rows[0].id as number;

const start = (cargo: unknown[], user = ME) =>
  asUser(user, async (q) =>
    (
      await q('select start_transit($1::jsonb, $2::jsonb) as id', [
        JSON.stringify({ means: 'ship', carrier: 'MOLE', origin_uuid: ORIGIN, destination_uuid: DEST }),
        JSON.stringify(cargo),
      ])
    ).rows[0].id as number,
  );
const unload = (id: number, loc: string, lines: unknown[] | null, user = ME) =>
  asUser(user, (q) => q('select unload_transit($1, $2, $3::jsonb)', [id, loc, lines === null ? null : JSON.stringify(lines)]));
const load = (id: number, cargo: unknown[], user = ME) =>
  asUser(user, (q) => q('select load_transit($1, $2::jsonb)', [id, JSON.stringify(cargo)]));

const cargoOf = async (id: number) =>
  (
    await pool.query(
      `select c.id, c.material_uuid, c.quality, c.quantity,
              coalesce((select json_agg(json_build_array(b.capacity_scu::float, b.fill_scu::float, b.count) order by b.capacity_scu, b.fill_scu)
                          from transit_cargo_boxes b where b.cargo_id = c.id), '[]'::json) as boxes
         from transit_cargo c where c.transit_id = $1 order by c.id`,
      [id],
    )
  ).rows.map((r) => ({ id: r.id as number, material: r.material_uuid, quality: r.quality, quantity: Number(r.quantity), boxes: r.boxes }));
const stockAt = async (loc: string) =>
  (
    await pool.query(
      `select h.material_uuid, h.quality, h.quantity,
              coalesce((select json_agg(json_build_array(b.capacity_scu::float, b.fill_scu::float, b.count, b.source) order by b.capacity_scu, b.fill_scu)
                          from holding_boxes b where b.holding_id = h.id), '[]'::json) as boxes
         from holdings h where h.user_id = $1 and h.location_uuid = $2 order by h.material_uuid, h.quality`,
      [ME, loc],
    )
  ).rows.map((r) => ({ material: r.material_uuid, quality: r.quality, quantity: Number(r.quantity), boxes: r.boxes }));
const transit = async (id: number) =>
  (await pool.query('select status, destination_uuid, ended_at is not null as ended from transits where id = $1', [id])).rows[0];

describe('unload_transit (00124)', () => {
  it('leaves part of a line at a stop by quantity; the rest stays aboard and the transit under way', async () => {
    const copper = await holdingAt(COPPER, 5, 900);
    const iron = await holdingAt(IRON, 2, 800);
    const id = await start([{ holding_id: copper, quantity: 5 }, { holding_id: iron, quantity: 2 }]);
    const [c] = await cargoOf(id);
    await unload(id, STOP, [{ cargo_id: c.id, quantity: 1.5 }]);
    expect((await cargoOf(id)).map((x) => [x.material, x.quantity])).toEqual([[COPPER, 3.5], [IRON, 2]]);
    expect(await stockAt(STOP)).toEqual([{ material: COPPER, quality: 900, quantity: 1.5, boxes: [] }]);
    expect(await transit(id)).toEqual({ status: 'in_transit', destination_uuid: DEST, ended: false });
  });

  it('by box: those boxes land as moved, the others stay on the cargo; the boxes must hold what leaves', async () => {
    const copper = await holdingAt(COPPER, 10, 900);
    await asUser(ME, (q) =>
      q('select set_holding_boxes($1, $2::jsonb)', [copper, JSON.stringify([{ capacity: 4, fill: 4, count: 2 }, { capacity: 2, fill: 2, count: 1 }])]),
    );
    const id = await start([
      { holding_id: copper, quantity: 10, boxes: [{ capacity: 4, fill: 4, count: 2 }, { capacity: 2, fill: 2, count: 1 }] },
    ]);
    const [c] = await cargoOf(id);
    await expect(unload(id, STOP, [{ cargo_id: c.id, quantity: 4, boxes: [{ capacity: 2, fill: 2, count: 1 }] }])).rejects.toThrow(
      /the boxes hold 2\.000, not 4/,
    );
    await expect(unload(id, STOP, [{ cargo_id: c.id, quantity: 12, boxes: [{ capacity: 4, fill: 4, count: 3 }] }])).rejects.toThrow(
      /not aboard/,
    );
    await unload(id, STOP, [{ cargo_id: c.id, quantity: 4, boxes: [{ capacity: 4, fill: 4, count: 1 }] }]);
    expect(await cargoOf(id)).toMatchObject([{ quantity: 6, boxes: [[2, 2, 1], [4, 4, 1]] }]);
    expect(await stockAt(STOP)).toEqual([{ material: COPPER, quality: 900, quantity: 4, boxes: [[4, 4, 1, 'moved']] }]);
  });

  it('part of a boxed line by quantity: no boxes move, and the line no longer claims to know its own', async () => {
    const copper = await holdingAt(COPPER, 8, 900);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [copper, JSON.stringify([{ capacity: 8, fill: 8, count: 1 }])]));
    const id = await start([{ holding_id: copper, quantity: 8, boxes: [{ capacity: 8, fill: 8, count: 1 }] }]);
    const [c] = await cargoOf(id);
    await unload(id, STOP, [{ cargo_id: c.id, quantity: 3 }]);
    expect(await cargoOf(id)).toMatchObject([{ quantity: 5, boxes: [] }]);
    expect(await stockAt(STOP)).toEqual([{ material: COPPER, quality: 900, quantity: 3, boxes: [] }]);
  });

  it('everything (null lines): boxes go along, stock merges into what is held there, the transit is delivered at that place', async () => {
    await holdingAt(COPPER, 1, 900, STOP);
    const copper = await holdingAt(COPPER, 4, 900);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [copper, JSON.stringify([{ capacity: 4, fill: 4, count: 1 }])]));
    const id = await start([{ holding_id: copper, quantity: 4, boxes: [{ capacity: 4, fill: 4, count: 1 }] }]);
    await unload(id, STOP, null);
    expect(await cargoOf(id)).toEqual([]);
    expect(await stockAt(STOP)).toEqual([{ material: COPPER, quality: 900, quantity: 5, boxes: [[4, 4, 1, 'moved']] }]);
    expect(await transit(id)).toEqual({ status: 'completed', destination_uuid: STOP, ended: true });
    await expect(unload(id, STOP, null)).rejects.toThrow(/already completed/);
  });

  it('refuses more than is aboard, cargo of another transit, another player, and an empty pick', async () => {
    const copper = await holdingAt(COPPER, 2, 900);
    const id = await start([{ holding_id: copper, quantity: 2 }]);
    const [c] = await cargoOf(id);
    await expect(unload(id, STOP, [{ cargo_id: c.id, quantity: 2.5 }])).rejects.toThrow(/is not aboard/);
    await expect(unload(id, STOP, [{ cargo_id: c.id, quantity: 0 }])).rejects.toThrow(/is not aboard/);
    await expect(unload(id, STOP, [{ cargo_id: c.id + 999, quantity: 1 }])).rejects.toThrow(/no such cargo/);
    await expect(unload(id, STOP, [])).rejects.toThrow(/nothing to unload/);
    await expect(unload(id, STOP, null, OTHER)).rejects.toThrow(/no such transit/);
    expect(await cargoOf(id)).toMatchObject([{ quantity: 2 }]);
    expect(await stockAt(STOP)).toEqual([]);
  });

  it('the move is in History under the transit', async () => {
    const copper = await holdingAt(COPPER, 2, 900);
    const id = await start([{ holding_id: copper, quantity: 2 }]);
    await unload(id, STOP, null);
    const rows = await pool.query(
      `select channel, ref_kind from holding_changes
        where user_id = $1 and location_uuid = $2 and ref_id = $3`,
      [ME, STOP, String(id)],
    );
    expect(rows.rows).toEqual([{ channel: 'transit', ref_kind: 'transit' }]);
  });
});

describe('load_transit (00124)', () => {
  it('takes stock from another place: a new line, or more of one already aboard', async () => {
    const copper = await holdingAt(COPPER, 2, 900);
    const id = await start([{ holding_id: copper, quantity: 2 }]);
    const more = await holdingAt(COPPER, 3, 900, STOP);
    const iron = await holdingAt(IRON, 1, 800, STOP);
    await load(id, [{ holding_id: more, quantity: 1.25 }, { holding_id: iron, quantity: 1 }]);
    expect((await cargoOf(id)).map((x) => [x.material, x.quality, x.quantity])).toEqual([
      [COPPER, 900, 3.25],
      [IRON, 800, 1],
    ]);
    expect(await stockAt(STOP)).toEqual([{ material: COPPER, quality: 900, quantity: 1.75, boxes: [] }]);
  });

  it('boxes stay known only when both sides know theirs', async () => {
    const boxed = await holdingAt(COPPER, 4, 900);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [boxed, JSON.stringify([{ capacity: 4, fill: 4, count: 1 }])]));
    const id = await start([{ holding_id: boxed, quantity: 4, boxes: [{ capacity: 4, fill: 4, count: 1 }] }]);
    const more = await holdingAt(COPPER, 6, 900, STOP);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [more, JSON.stringify([{ capacity: 2, fill: 2, count: 3 }])]));
    await load(id, [{ holding_id: more, quantity: 2, boxes: [{ capacity: 2, fill: 2, count: 1 }] }]);
    expect(await cargoOf(id)).toMatchObject([{ quantity: 6, boxes: [[2, 2, 1], [4, 4, 1]] }]);
    // by quantity now: the line can no longer say which boxes it is
    await load(id, [{ holding_id: more, quantity: 1 }]);
    expect(await cargoOf(id)).toMatchObject([{ quantity: 7, boxes: [] }]);
  });

  it('refuses a closed transit, a holding of another player, and nothing at all', async () => {
    const copper = await holdingAt(COPPER, 2, 900);
    const id = await start([{ holding_id: copper, quantity: 2 }]);
    const theirs = await holdingAt(IRON, 5, 800, STOP, OTHER);
    await expect(load(id, [{ holding_id: theirs, quantity: 1 }])).rejects.toThrow(/no such holding/);
    await expect(load(id, [])).rejects.toThrow(/at least one stack/);
    await asUser(ME, (q) => q('select complete_transit($1)', [id]));
    const more = await holdingAt(IRON, 1, 800, STOP);
    await expect(load(id, [{ holding_id: more, quantity: 1 }])).rejects.toThrow(/already completed/);
  });
});

describe('redirect_transit (00124)', () => {
  it('changes where a transit under way is going, and nothing else; a closed one stays put', async () => {
    const copper = await holdingAt(COPPER, 2, 900);
    const id = await start([{ holding_id: copper, quantity: 2 }]);
    await asUser(ME, (q) => q('select redirect_transit($1, $2)', [id, STOP]));
    expect(await transit(id)).toEqual({ status: 'in_transit', destination_uuid: STOP, ended: false });
    await expect(asUser(OTHER, (q) => q('select redirect_transit($1, $2)', [id, DEST]))).rejects.toThrow(/no such transit/);
    await asUser(ME, (q) => q('select complete_transit($1)', [id]));
    expect(await stockAt(STOP)).toMatchObject([{ material: COPPER, quantity: 2 }]);
    await expect(asUser(ME, (q) => q('select redirect_transit($1, $2)', [id, DEST]))).rejects.toThrow(/already completed/);
  });
});
