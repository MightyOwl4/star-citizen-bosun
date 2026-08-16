/**
 * Integration tests for migration 00006 (feature 002): holdings merge
 * constraint and the audit trigger. Runs in the same isolated pg
 * database as the sync tests.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_inventory_test';
const TEST_USER = '00000000-0000-4000-8000-00000000c0de';
const MAT = '11111111-1111-4111-8111-111111111111';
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
  // 00016 deleted the seeded dev user — tests provision their own
  await pool.query(`insert into users (id, handle) values ($1, 'tester')`, [TEST_USER]);
});

afterAll(async () => {
  await pool.end();
});

describe('holdings', () => {
  it('the pre-lockdown dev user is gone (00016)', async () => {
    const r = await pool.query(
      "select 1 from users where id = '00000000-0000-4000-8000-000000000001'",
    );
    expect(r.rows).toEqual([]);
  });

  it('insert/update/delete each write an audit row via trigger', async () => {
    const ins = await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, 2, 5.5, 'scu', '4.9.0-TEST') returning id`,
      [TEST_USER, MAT, LOC],
    );
    const id = ins.rows[0].id;
    await pool.query('update holdings set quantity = 8 where id = $1', [id]);
    await pool.query('delete from holdings where id = $1', [id]);

    const log = await pool.query(
      `select change, quantity_before, quantity_after from holding_changes
        where user_id = $1 order by id`,
      [TEST_USER],
    );
    expect(log.rows.map((r) => r.change)).toEqual(['created', 'updated', 'deleted']);
    expect(Number(log.rows[1].quantity_before)).toBe(5.5);
    expect(Number(log.rows[1].quantity_after)).toBe(8);
    expect(log.rows[2].quantity_after).toBeNull();
  });

  it('merge key rejects duplicate (subject, location, quality) incl. null quality', async () => {
    // material rows can no longer be quality-less (00032) — null-quality
    // merge semantics are exercised through an ITEM row instead
    const ITEM = '55555555-5555-4555-8555-555555555555';
    await pool.query(
      `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, null, 1, 'count', '4.9.0-TEST')`,
      [TEST_USER, ITEM, LOC],
    );
    await expect(
      pool.query(
        `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
         values ($1, $2, $3, null, 2, 'count', '4.9.0-TEST')`,
        [TEST_USER, ITEM, LOC],
      ),
    ).rejects.toThrow(/holdings_merge_key/);
    // and a quality-less MATERIAL row is rejected outright
    await expect(
      pool.query(
        `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
         values ($1, $2, $3, null, 1, 'scu', '4.9.0-TEST')`,
        [TEST_USER, MAT, LOC],
      ),
    ).rejects.toThrow(/holdings_material_quality_required/);
    // same subject+location at a DIFFERENT quality coexists
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, 4, 2, 'scu', '4.9.0-TEST')`,
      [TEST_USER, MAT, LOC],
    );
  });

  it('subject/unit consistency is enforced', async () => {
    await expect(
      pool.query(
        `insert into holdings (user_id, material_uuid, location_uuid, quantity, unit, recorded_build)
         values ($1, $2, $3, 1, 'count', '4.9.0-TEST')`,
        [TEST_USER, MAT, LOC],
      ),
    ).rejects.toThrow(/check/i);
  });
});
