/**
 * Integration tests for migration 00080 (feature 042 Boxes): box rows
 * under holdings, the two writers, the `scan` channel, milli-SCU on
 * set_holding. Runs as the authenticated role in its own pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_boxes_test';
const ME = '00000000-0000-4000-8000-0000000b0ce5';
const OTHER = '00000000-0000-4000-8000-0000000b0ce6';
const COPPER = '11111111-1111-4111-8111-111111111142';
const STILERON = '11111111-1111-4111-8111-111111111143';
const RUIN = '22222222-2222-4222-8222-222222222242';
const ITEM = '55555555-5555-4555-8555-555555555542';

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
  await pool.query(`insert into users (id, handle) values ($1, 'me'), ($2, 'other')`, [ME, OTHER]);
  // the local auth stub (00016) is owner-only; Supabase lets the
  // authenticated role call auth.uid(), so the test grants the same
  await pool.query('grant usage on schema auth to authenticated');
  await pool.query('grant execute on function auth.uid() to authenticated');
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

async function insertHolding(user: string, material: string, quality: number, quantity: number, loc = RUIN) {
  const r = await pool.query(
    `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
     values ($1, $2, $3, $4, $5, 'scu', '4.10.2-TEST') returning id`,
    [user, material, loc, quality, quantity],
  );
  return r.rows[0].id as number;
}

async function boxesOf(holdingId: number) {
  const r = await pool.query(
    `select capacity_scu, fill_scu, count, source from holding_boxes where holding_id = $1 order by capacity_scu, fill_scu`,
    [holdingId],
  );
  return r.rows.map((b) => ({ capacity: Number(b.capacity_scu), fill: Number(b.fill_scu), count: b.count, source: b.source }));
}

async function quantityOf(holdingId: number) {
  const r = await pool.query('select quantity from holdings where id = $1', [holdingId]);
  return r.rows.length ? Number(r.rows[0].quantity) : null;
}

async function lastChange(user: string) {
  const r = await pool.query(
    `select change, channel, quantity_after from holding_changes where user_id = $1 order by id desc limit 1`,
    [user],
  );
  return r.rows[0];
}

describe('00080 boxes', () => {
  it('set_holding keeps milli-SCU: 0.722 stays 0.722, not 0.72', async () => {
    const id = await insertHolding(ME, COPPER, 855, 1);
    await asUser(ME, (q) => q('select set_holding($1, 0.722, null)', [id]));
    expect(await quantityOf(id)).toBe(0.722);
  });

  it('set_holding_boxes replaces the rows and sets the total to count × fill, rounded to 3', async () => {
    const id = await insertHolding(ME, COPPER, 866, 9);
    const r = await asUser(ME, (q) =>
      q('select set_holding_boxes($1, $2::jsonb) as total', [
        id,
        JSON.stringify([
          { capacity: 1, fill: 0.722, count: 3 },
          { capacity: 4, fill: 4, count: 1 },
        ]),
      ]),
    );
    expect(Number(r.rows[0].total)).toBe(6.166);
    expect(await quantityOf(id)).toBe(6.166);
    expect(await boxesOf(id)).toEqual([
      { capacity: 1, fill: 0.722, count: 3, source: 'manual' },
      { capacity: 4, fill: 4, count: 1, source: 'manual' },
    ]);

    // the next call replaces, never appends
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 2, fill: 1.5, count: 1 }])]));
    expect(await boxesOf(id)).toEqual([{ capacity: 2, fill: 1.5, count: 1, source: 'manual' }]);
    expect(await quantityOf(id)).toBe(1.5);

    // an empty array returns the holding to unboxed and leaves the total alone
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, '[]']));
    expect(await boxesOf(id)).toEqual([]);
    expect(await quantityOf(id)).toBe(1.5);
  });

  it('set_holding_boxes refuses a capacity off the set, a fill above capacity, a zero count', async () => {
    const id = await insertHolding(ME, COPPER, 700, 1);
    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 5, fill: 1, count: 1 }])])),
    ).rejects.toThrow(/5 SCU is not a box size/);
    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 1, fill: 1.2, count: 1 }])])),
    ).rejects.toThrow(/fill 1.2 exceeds a 1 SCU box/);
    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 1, fill: 1, count: 0 }])])),
    ).rejects.toThrow(/count must be positive/);
    expect(await boxesOf(id)).toEqual([]);
    expect(await quantityOf(id)).toBe(1);
  });

  it('set_holding_boxes is own-rows only and materials only', async () => {
    const mine = await insertHolding(ME, COPPER, 600, 2);
    await expect(
      asUser(OTHER, (q) => q('select set_holding_boxes($1, $2::jsonb)', [mine, JSON.stringify([{ capacity: 1, fill: 1, count: 2 }])])),
    ).rejects.toThrow(/no such holding/);
    // and a direct row write under someone else's holding is invisible to RLS
    await expect(
      asUser(OTHER, (q) =>
        q(`insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source) values ($1, 1, 1, 1, 'manual')`, [mine]),
      ),
    ).rejects.toThrow(/row-level security/);

    const item = await pool.query(
      `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, 900, 1, 'count', '4.10.2-TEST') returning id`,
      [ME, ITEM, RUIN],
    );
    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [item.rows[0].id, JSON.stringify([{ capacity: 1, fill: 1, count: 1 }])])),
    ).rejects.toThrow(/SCU material holdings only/);
  });

  it('box rows go with their holding (cascade); a quantity change elsewhere leaves them (stale is derived)', async () => {
    const id = await insertHolding(ME, COPPER, 500, 3);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 1, fill: 1, count: 3 }])]));
    await asUser(ME, (q) => q('select set_holding($1, 2.6, null)', [id]));
    expect(await quantityOf(id)).toBe(2.6);
    expect(await boxesOf(id)).toEqual([{ capacity: 1, fill: 1, count: 3, source: 'manual' }]); // stale, by arithmetic
    await pool.query('delete from holdings where id = $1', [id]);
    expect(await boxesOf(id)).toEqual([]);
  });

  it('replace_scanned_boxes sets the scanned pairs at the location, touches nothing else, logs "scan"', async () => {
    const LOC = '22222222-2222-4222-8222-222222222243';
    const copper = await insertHolding(ME, COPPER, 855, 3, LOC);
    const st500 = await insertHolding(ME, STILERON, 500, 2, LOC);
    const st517 = await insertHolding(ME, STILERON, 517, 1, LOC);
    const elsewhere = await insertHolding(ME, STILERON, 500, 7); // same pair, other location
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [st500, JSON.stringify([{ capacity: 1, fill: 1, count: 2 }])]));

    const r = await asUser(ME, (q) =>
      q('select replace_scanned_boxes($1, $2, $3::jsonb) as n', [
        LOC,
        '4.10.2-TEST',
        JSON.stringify([
          // one of the two Stileron 500 boxes is down to 0.3 now
          { material_uuid: STILERON, quality: 500, boxes: [{ capacity: 1, fill: 1, count: 1 }, { capacity: 1, fill: 0.3, count: 1 }] },
          // a pair the ledger did not have yet: a refinery hand-over of 3 × 4 SCU
          { material_uuid: STILERON, quality: 681, boxes: [{ capacity: 4, fill: 4, count: 3 }] },
        ]),
      ]),
    );
    expect(r.rows[0].n).toBe(2);

    expect(await quantityOf(st500)).toBe(1.3);
    expect(await boxesOf(st500)).toEqual([
      { capacity: 1, fill: 0.3, count: 1, source: 'scan' },
      { capacity: 1, fill: 1, count: 1, source: 'scan' },
    ]);
    const created = await pool.query(
      'select id, quantity from holdings where user_id = $1 and material_uuid = $2 and quality = 681 and location_uuid = $3',
      [ME, STILERON, LOC],
    );
    expect(Number(created.rows[0].quantity)).toBe(12);
    expect(await boxesOf(created.rows[0].id)).toEqual([{ capacity: 4, fill: 4, count: 3, source: 'scan' }]);

    // untouched: the other pairs at the location, and the same pair elsewhere
    expect(await quantityOf(copper)).toBe(3);
    expect(await quantityOf(st517)).toBe(1);
    expect(await quantityOf(elsewhere)).toBe(7);
    expect(await boxesOf(copper)).toEqual([]);

    expect(await lastChange(ME)).toMatchObject({ channel: 'scan' });
  });

  it('replace_scanned_boxes is one transaction: a bad pair rolls back the good one', async () => {
    const LOC = '22222222-2222-4222-8222-222222222244';
    const st = await insertHolding(ME, STILERON, 500, 2, LOC);
    await expect(
      asUser(ME, (q) =>
        q('select replace_scanned_boxes($1, $2, $3::jsonb)', [
          LOC,
          '4.10.2-TEST',
          JSON.stringify([
            { material_uuid: STILERON, quality: 500, boxes: [{ capacity: 1, fill: 0.5, count: 1 }] },
            { material_uuid: COPPER, quality: 855, boxes: [] },
          ]),
        ]),
      ),
    ).rejects.toThrow(/at least one box/);
    expect(await quantityOf(st)).toBe(2);
    expect(await boxesOf(st)).toEqual([]);
    await expect(
      asUser(ME, (q) => q('select replace_scanned_boxes($1, $2, $3::jsonb)', [LOC, '4.10.2-TEST', '[]'])),
    ).rejects.toThrow(/empty scan/);
  });

  it('the history channel accepts "scan" and still degrades junk to "edited"', async () => {
    const id = await insertHolding(ME, COPPER, 777, 1);
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('bosun.channel', 'scan', true)`);
      await client.query('update holdings set quantity = 1.1 where id = $1', [id]);
      await client.query('commit');
      expect(await lastChange(ME)).toMatchObject({ channel: 'scan', quantity_after: '1.1' });
      await client.query('begin');
      await client.query(`select set_config('bosun.channel', 'teleport', true)`);
      await client.query('update holdings set quantity = 1.2 where id = $1', [id]);
      await client.query('commit');
      expect(await lastChange(ME)).toMatchObject({ channel: 'edited' });
    } finally {
      client.release();
    }
  });
});

describe('00081 scan deletes', () => {
  it('replace_scanned_boxes deletes the ticked pairs with their boxes, in the same transaction, on "scan"', async () => {
    const LOC = '22222222-2222-4222-8222-222222222245';
    const st500 = await insertHolding(ME, STILERON, 500, 2, LOC);
    const ghost = await insertHolding(ME, STILERON, 667, 1, LOC); // the kiosk no longer shows it
    const copper = await insertHolding(ME, COPPER, 855, 3, LOC); // filtered out of the kiosk: not ticked
    const elsewhere = await insertHolding(ME, STILERON, 667, 4); // same pair, other location
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [ghost, JSON.stringify([{ capacity: 1, fill: 1, count: 1 }])]));

    const r = await asUser(ME, (q) =>
      q('select replace_scanned_boxes($1, $2, $3::jsonb, $4::jsonb) as n', [
        LOC,
        '4.10.3-TEST',
        JSON.stringify([{ material_uuid: STILERON, quality: 500, boxes: [{ capacity: 1, fill: 1, count: 2 }] }]),
        JSON.stringify([{ material_uuid: STILERON, quality: 667 }]),
      ]),
    );
    expect(r.rows[0].n).toBe(1);
    expect(await quantityOf(st500)).toBe(2);
    const gone = await pool.query('select 1 from holdings where id = $1', [ghost]);
    expect(gone.rowCount).toBe(0);
    expect(await boxesOf(ghost)).toEqual([]);
    expect(await quantityOf(copper)).toBe(3);
    expect(await quantityOf(elsewhere)).toBe(4);
    expect(await lastChange(ME)).toMatchObject({ channel: 'scan' });

    // a pair both scanned and deleted is a contradiction: nothing is written
    await expect(
      asUser(ME, (q) =>
        q('select replace_scanned_boxes($1, $2, $3::jsonb, $4::jsonb)', [
          LOC,
          '4.10.3-TEST',
          JSON.stringify([{ material_uuid: STILERON, quality: 500, boxes: [{ capacity: 1, fill: 0.5, count: 1 }] }]),
          JSON.stringify([{ material_uuid: STILERON, quality: 500 }]),
        ]),
      ),
    ).rejects.toThrow(/both scanned and deleted/);
    expect(await quantityOf(st500)).toBe(2);
    // the three-argument call still works (the client without deletions)
    const r2 = await asUser(ME, (q) =>
      q('select replace_scanned_boxes($1, $2, $3::jsonb) as n', [
        LOC,
        '4.10.3-TEST',
        JSON.stringify([{ material_uuid: STILERON, quality: 500, boxes: [{ capacity: 1, fill: 0.5, count: 1 }] }]),
      ]),
    );
    expect(r2.rows[0].n).toBe(1);
    expect(await quantityOf(st500)).toBe(0.5);
  });
});

describe('00082 scanned pieces', () => {
  it('a scanned pair with a quantity and no boxes is pieces: the quantity written, its boxes cleared', async () => {
    const LOC = '22222222-2222-4222-8222-222222222246';
    const gem = await insertHolding(ME, STILERON, 500, 2, LOC);
    await asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [gem, JSON.stringify([{ capacity: 1, fill: 1, count: 2 }])]));
    const r = await asUser(ME, (q) =>
      q('select replace_scanned_boxes($1, $2, $3::jsonb) as n', [
        LOC,
        '4.10.3-TEST',
        JSON.stringify([{ material_uuid: STILERON, quality: 500, quantity: 13, boxes: [] }]),
      ]),
    );
    expect(r.rows[0].n).toBe(1);
    expect(await quantityOf(gem)).toBe(13);
    expect(await boxesOf(gem)).toEqual([]);
    expect(await lastChange(ME)).toMatchObject({ channel: 'scan' });
    // neither boxes nor a quantity: still refused
    await expect(
      asUser(ME, (q) =>
        q('select replace_scanned_boxes($1, $2, $3::jsonb)', [
          LOC,
          '4.10.3-TEST',
          JSON.stringify([{ material_uuid: STILERON, quality: 500, boxes: [] }]),
        ]),
      ),
    ).rejects.toThrow(/at least one box/);
    expect(await quantityOf(gem)).toBe(13);
  });
});

describe('00132 the eighth-SCU box', () => {
  it('a manual entry and a scan both take a 0.125 SCU box; 0.25 is still no box', async () => {
    const LOC = '22222222-2222-4222-8222-222222222249';
    const id = await insertHolding(ME, COPPER, 1000, 1, LOC);
    await asUser(ME, (q) =>
      q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 0.125, fill: 0.014, count: 1 }])]));
    expect(await boxesOf(id)).toEqual([{ capacity: 0.125, fill: 0.014, count: 1, source: 'manual' }]);
    expect(await quantityOf(id)).toBe(0.014);

    // field 2026-12-29: two of them, 0.014 and 0.009 SCU
    await asUser(ME, (q) =>
      q('select replace_scanned_boxes($1, $2, $3::jsonb, $4::jsonb)', [
        LOC, '5.0.0-TEST',
        JSON.stringify([{ material_uuid: COPPER, quality: 1000, boxes: [
          { capacity: 0.125, fill: 0.014, count: 1 }, { capacity: 0.125, fill: 0.009, count: 1 },
        ] }]),
        '[]',
      ]));
    expect(await quantityOf(id)).toBe(0.023);
    expect(await boxesOf(id)).toEqual([
      { capacity: 0.125, fill: 0.009, count: 1, source: 'scan' },
      { capacity: 0.125, fill: 0.014, count: 1, source: 'scan' },
    ]);

    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 0.25, fill: 0.1, count: 1 }])])),
    ).rejects.toThrow(/0.25 SCU is not a box size/);
    await expect(
      asUser(ME, (q) => q('select set_holding_boxes($1, $2::jsonb)', [id, JSON.stringify([{ capacity: 0.125, fill: 0.2, count: 1 }])])),
    ).rejects.toThrow(/exceeds a 0.125 SCU box/);
  });
});
