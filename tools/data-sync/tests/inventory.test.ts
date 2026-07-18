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
const DEV_USER = '00000000-0000-4000-8000-000000000001';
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
});

afterAll(async () => {
  await pool.end();
});

describe('holdings', () => {
  it('seeded dev user exists', async () => {
    const r = await pool.query('select handle from users where id = $1', [DEV_USER]);
    expect(r.rows[0]?.handle).toBe('dev');
  });

  it('insert/update/delete each write an audit row via trigger', async () => {
    const ins = await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, 2, 5.5, 'scu', '4.9.0-TEST') returning id`,
      [DEV_USER, MAT, LOC],
    );
    const id = ins.rows[0].id;
    await pool.query('update holdings set quantity = 8 where id = $1', [id]);
    await pool.query('delete from holdings where id = $1', [id]);

    const log = await pool.query(
      `select change, quantity_before, quantity_after from holding_changes
        where user_id = $1 order by id`,
      [DEV_USER],
    );
    expect(log.rows.map((r) => r.change)).toEqual(['created', 'updated', 'deleted']);
    expect(Number(log.rows[1].quantity_before)).toBe(5.5);
    expect(Number(log.rows[1].quantity_after)).toBe(8);
    expect(log.rows[2].quantity_after).toBeNull();
  });

  it('merge key rejects duplicate (subject, location, quality) incl. null quality', async () => {
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, null, 1, 'scu', '4.9.0-TEST')`,
      [DEV_USER, MAT, LOC],
    );
    await expect(
      pool.query(
        `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
         values ($1, $2, $3, null, 2, 'scu', '4.9.0-TEST')`,
        [DEV_USER, MAT, LOC],
      ),
    ).rejects.toThrow(/holdings_merge_key/);
    // same subject+location at a DIFFERENT quality coexists
    await pool.query(
      `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, 4, 2, 'scu', '4.9.0-TEST')`,
      [DEV_USER, MAT, LOC],
    );
  });

  it('subject/unit consistency is enforced', async () => {
    await expect(
      pool.query(
        `insert into holdings (user_id, material_uuid, location_uuid, quantity, unit, recorded_build)
         values ($1, $2, $3, 1, 'count', '4.9.0-TEST')`,
        [DEV_USER, MAT, LOC],
      ),
    ).rejects.toThrow(/check/i);
  });
});
