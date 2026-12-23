/**
 * Integration tests for migration 00092 (047): a sell priced as a
 * bundle. record_sell takes unpriced lines (null unit_price) when
 * p_head.bundle_total is given and adds the bundle line; the money
 * pair is null together or not at all; the bundle shape is the only
 * subject-less line allowed. Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_trade_test';
const TEST_USER = '00000000-0000-4000-8000-00000000047a';
const COPPER = '55555555-5555-4555-8555-555555555555';
const IRON = '66666666-6666-4666-8666-666666666666';
const LOC = '22222222-2222-4222-8222-222222222222';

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
  await pool.query(`insert into users (id, handle) values ($1, 'trade-tester')`, [TEST_USER]);
});

afterEach(async () => {
  await pool.query('delete from trades where user_id = $1', [TEST_USER]);
  await pool.query('delete from holdings where user_id = $1', [TEST_USER]);
});

afterAll(async () => {
  await pool.end();
});

const holdingAt = async (materialUuid: string, qty: number, quality: number) =>
  (
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, $4, $5, 'scu', '4.10.0-TEST') returning id`,
      [TEST_USER, materialUuid, LOC, quality, qty],
    )
  ).rows[0].id as number;

/** numeric columns come back as text ("1.000" after round(…, 3)) — compare as numbers */
const num = (v: unknown) => (v === null ? null : Number(v));
const linesOf = async (tradeId: number) =>
  (
    await pool.query(
      `select material_uuid, quantity, unit, unit_price, amount
         from trade_lines where trade_id = $1 order by id`,
      [tradeId],
    )
  ).rows.map((r) => ({ ...r, quantity: num(r.quantity), unit_price: num(r.unit_price), amount: num(r.amount) }));

/** run fn(client) inside a transaction that carries the auth claim */
async function asUser<T>(fn: (client: { query: typeof pool.query }) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

const sell = (head: Record<string, unknown>, lines: unknown[]) =>
  asUser(
    async (c) =>
      (
        await c.query('select record_sell($1::jsonb, $2::jsonb) as id', [
          JSON.stringify({ facility: 'uex', peer_handle: 'p', location_uuid: LOC, recorded_build: '4.10', ...head }),
          JSON.stringify(lines),
        ])
      ).rows[0].id as number,
  );

describe('bundle price (00092)', () => {
  it('a bundled sell: unpriced goods keep exact quantities, the bundle line carries the money, a priced line keeps its own', async () => {
    const copper = await holdingAt(COPPER, 2, 958);
    const iron = await holdingAt(IRON, 1, 874);

    const id = await sell({ bundle_total: 40_000_000 }, [
      { holding_id: copper, quantity: 1, unit_price: null },
      { holding_id: iron, quantity: 0.257, unit_price: null },
    ]);
    expect(await linesOf(id)).toEqual([
      { material_uuid: COPPER, quantity: 1, unit: 'scu', unit_price: null, amount: null },
      { material_uuid: IRON, quantity: 0.257, unit: 'scu', unit_price: null, amount: null },
      { material_uuid: null, quantity: 1, unit: 'count', unit_price: 40_000_000, amount: 40_000_000 },
    ]);
    // the stock shrank by exactly the quantities
    const left = await pool.query(
      'select material_uuid, quantity from holdings where user_id = $1 order by material_uuid',
      [TEST_USER],
    );
    expect(left.rows.map((r) => [r.material_uuid, Number(r.quantity)])).toEqual([
      [COPPER, 1],
      [IRON, 0.743],
    ]);

    // mixed: the copper settled on its own, the rest thrown in (bundle 0)
    const id2 = await sell({ bundle_total: 0 }, [
      { holding_id: copper, quantity: 1, unit_price: 40_000_000 },
      { holding_id: iron, quantity: 0.743, unit_price: null },
    ]);
    expect((await linesOf(id2)).map((l) => [l.material_uuid, l.amount])).toEqual([
      [COPPER, 40_000_000],
      [IRON, null],
      [null, 0],
    ]);
  });

  it('every line priced: no bundle line even when a total is sent; without a total an unpriced line refuses', async () => {
    const copper = await holdingAt(COPPER, 2, 958);
    const id = await sell({ bundle_total: 5 }, [{ holding_id: copper, quantity: 1, unit_price: 100 }]);
    expect(await linesOf(id)).toHaveLength(1);

    await expect(sell({}, [{ holding_id: copper, quantity: 1, unit_price: null }])).rejects.toThrow(
      /unit price is required/,
    );
    await expect(
      sell({ bundle_total: -1 }, [{ holding_id: copper, quantity: 1, unit_price: null }]),
    ).rejects.toThrow(/cannot be negative/);
  });

  it('the table refuses a half-priced line and a subject-less line that is not the bundle shape', async () => {
    const trade = (
      await pool.query(
        `insert into trades (user_id, direction, facility, location_uuid, recorded_build)
         values ($1, 'sell', 'uex', $2, '4.10') returning id`,
        [TEST_USER, LOC],
      )
    ).rows[0].id as number;
    const line = (over: Record<string, unknown>) =>
      pool.query(
        `insert into trade_lines (trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [trade, over.material_uuid ?? null, over.item_uuid ?? null, over.quality ?? null,
         over.quantity ?? 1, over.unit ?? 'count', over.unit_price ?? null, over.amount ?? null],
      );
    await expect(line({ material_uuid: COPPER, unit: 'scu', unit_price: 5 })).rejects.toThrow(
      /trade_lines_priced_pair/,
    );
    await expect(line({ quantity: 2, unit_price: 5, amount: 10 })).rejects.toThrow(/trade_lines_subject/);
    await expect(line({ unit: 'scu', unit_price: 5, amount: 5 })).rejects.toThrow(/trade_lines_subject/);
    // the bundle shape itself passes
    await line({ unit_price: 5, amount: 5 });
    expect(await linesOf(trade)).toHaveLength(1);
  });
});

describe('donations (00123)', () => {
  const headOf = async (id: number) =>
    (await pool.query('select direction, facility, location_uuid from trades where id = $1', [id])).rows[0];

  it('goods given away: lines without a price, the stock shrinks, a price sent along is dropped', async () => {
    const copper = await holdingAt(COPPER, 2, 958);
    const id = await sell({ direction: 'donate', facility: 'direct' }, [
      { holding_id: copper, quantity: 1.5, unit_price: 9_000_000 },
    ]);
    expect(await headOf(id)).toEqual({ direction: 'donate', facility: 'direct', location_uuid: LOC });
    expect(await linesOf(id)).toEqual([
      { material_uuid: COPPER, quantity: 1.5, unit: 'scu', unit_price: null, amount: null },
    ]);
    const left = await pool.query('select quantity from holdings where id = $1', [copper]);
    expect(Number(left.rows[0].quantity)).toBe(0.5);
  });

  it('money given: alone it needs no goods and no place; with goods it rides as the money line', async () => {
    const money = await sell({ direction: 'donate', facility: 'direct', location_uuid: null, bundle_total: 250_000 }, []);
    expect(await headOf(money)).toEqual({ direction: 'donate', facility: 'direct', location_uuid: null });
    expect(await linesOf(money)).toEqual([
      { material_uuid: null, quantity: 1, unit: 'count', unit_price: 250_000, amount: 250_000 },
    ]);

    const iron = await holdingAt(IRON, 1, 874);
    const both = await sell({ direction: 'donate', facility: 'direct', bundle_total: 1000 }, [
      { holding_id: iron, quantity: 1, unit_price: null },
    ]);
    expect(await linesOf(both)).toEqual([
      { material_uuid: IRON, quantity: 1, unit: 'scu', unit_price: null, amount: null },
      { material_uuid: null, quantity: 1, unit: 'count', unit_price: 1000, amount: 1000 },
    ]);
  });

  it('refuses an empty donation, goods without a place, and any other kind; a sale is as it was', async () => {
    await expect(sell({ direction: 'donate', facility: 'direct' }, [])).rejects.toThrow(/goods or money/);
    await expect(sell({ direction: 'donate', facility: 'direct', bundle_total: 0 }, [])).rejects.toThrow(/goods or money/);
    const copper = await holdingAt(COPPER, 1, 958);
    await expect(
      sell({ direction: 'donate', facility: 'direct', location_uuid: null }, [{ holding_id: copper, quantity: 1 }]),
    ).rejects.toThrow(/location is required/);
    await expect(sell({ direction: 'buy' }, [{ holding_id: copper, quantity: 1, unit_price: 1 }])).rejects.toThrow(
      /sell or donate/,
    );
    await expect(sell({}, [])).rejects.toThrow(/at least one line/);
    await expect(sell({}, [{ holding_id: copper, quantity: 1, unit_price: null }])).rejects.toThrow(/unit price/);
    const sold = await sell({}, [{ holding_id: copper, quantity: 1, unit_price: 5 }]);
    expect((await headOf(sold)).direction).toBe('sell');
  });
});

describe('set sales (00125)', () => {
  const setLine = async (id: number) =>
    (
      await pool.query(
        `select set_name, quantity::float as quantity, unit_price::float as unit_price, amount::float as amount
           from trade_lines where trade_id = $1 and material_uuid is null and item_uuid is null`,
        [id],
      )
    ).rows;

  it('a bundle that is whole sets names the set and counts it on the money line', async () => {
    const copper = await holdingAt(COPPER, 2, 958);
    const iron = await holdingAt(IRON, 2, 874);
    const id = await sell({ bundle_total: 5_000_001, bundle_set: { name: '  Woodland suit ', count: 2 } }, [
      { holding_id: copper, quantity: 2, unit_price: null },
      { holding_id: iron, quantity: 2, unit_price: null },
    ]);
    expect(await setLine(id)).toEqual([
      { set_name: 'Woodland suit', quantity: 2, unit_price: 2_500_000.5, amount: 5_000_001 },
    ]);
  });

  it('a plain bundle is as it was; a donation never names a set; a bad count or name is refused', async () => {
    const copper = await holdingAt(COPPER, 3, 958);
    const plain = await sell({ bundle_total: 1000 }, [{ holding_id: copper, quantity: 1, unit_price: null }]);
    expect(await setLine(plain)).toEqual([{ set_name: null, quantity: 1, unit_price: 1000, amount: 1000 }]);
    const gift = await sell(
      { direction: 'donate', facility: 'direct', bundle_total: 500, bundle_set: { name: 'Woodland suit', count: 3 } },
      [{ holding_id: copper, quantity: 1 }],
    );
    expect(await setLine(gift)).toEqual([{ set_name: null, quantity: 1, unit_price: 500, amount: 500 }]);
    await expect(
      sell({ bundle_total: 1000, bundle_set: { name: 'Woodland suit', count: 0 } }, [
        { holding_id: copper, quantity: 1, unit_price: null },
      ]),
    ).rejects.toThrow(/not a set count or name/);
    await expect(
      sell({ bundle_total: 1000, bundle_set: { name: 'x'.repeat(81), count: 1 } }, [
        { holding_id: copper, quantity: 1, unit_price: null },
      ]),
    ).rejects.toThrow(/not a set count or name/);
  });

  it('the table refuses a set name on a goods line and a counted bundle without a name', async () => {
    const copper = await holdingAt(COPPER, 1, 958);
    const id = await sell({}, [{ holding_id: copper, quantity: 1, unit_price: 10 }]);
    await expect(
      pool.query(`update trade_lines set set_name = 'x' where trade_id = $1`, [id]),
    ).rejects.toThrow(/trade_lines_set_name/);
    await expect(
      pool.query(
        `insert into trade_lines (trade_id, quantity, unit, unit_price, amount) values ($1, 2, 'count', 5, 10)`,
        [id],
      ),
    ).rejects.toThrow(/trade_lines_subject/);
  });
});
