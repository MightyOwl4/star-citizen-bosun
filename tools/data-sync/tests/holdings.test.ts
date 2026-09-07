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

  describe('history channel (00057)', () => {
    const ITEM = '44444444-4444-4444-8444-444444444444';
    const insertItem = (client: { query: typeof pool.query }, qty = 3) =>
      client.query(
        `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
         values ($1, $2, $3, 800, $4, 'count', '4.10.0-TEST') returning id`,
        [TEST_USER, ITEM, LOC, qty],
      );
    const lastChange = async () =>
      (
        await pool.query(
          `select change, channel, ref_kind, ref_id, note, quantity_before, quantity_after
             from holding_changes where user_id = $1 order by id desc limit 1`,
          [TEST_USER],
        )
      ).rows[0];

    it('a write that declares nothing is "edited"; a bad value degrades to it', async () => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const ins = await insertItem(client);
        expect((await lastChange()).channel).toBe('edited');
        await client.query(`select set_config('bosun.channel', 'bogus', true)`);
        await client.query('update holdings set quantity = 2 where id = $1', [ins.rows[0].id]);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ change: 'updated', channel: 'edited', ref_kind: null });
        await pool.query('delete from holdings where id = $1', [ins.rows[0].id]);
      } finally {
        client.release();
      }
    });

    it('transaction settings stamp channel + reference; request headers do too', async () => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(`select set_config('bosun.channel', 'craft', true),
                                   set_config('bosun.ref_kind', 'craft', true),
                                   set_config('bosun.ref_id', '42', true)`);
        const ins = await insertItem(client);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ change: 'created', channel: 'craft', ref_kind: 'craft', ref_id: '42' });

        await client.query('begin');
        await client.query(
          `select set_config('request.headers',
             '{"x-bosun-channel":"trade","x-bosun-ref-kind":"trade","x-bosun-ref-id":"7","x-bosun-note":"sold to Bob"}', true)`,
        );
        await client.query('delete from holdings where id = $1', [ins.rows[0].id]);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ change: 'deleted', channel: 'trade', ref_kind: 'trade', ref_id: '7', note: 'sold to Bob' });
      } finally {
        client.release();
      }
    });

    it('a reference without an id is dropped; settings beat headers', async () => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(
          `select set_config('request.headers', '{"x-bosun-channel":"transit","x-bosun-ref-kind":"transit"}', true),
                  set_config('bosun.channel', 'equip', true)`,
        );
        const ins = await insertItem(client);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ channel: 'equip', ref_kind: null, ref_id: null });
        await pool.query('delete from holdings where id = $1', [ins.rows[0].id]);
      } finally {
        client.release();
      }
    });

    it('write_off_holding removes units under "lost" with the note; refuses too many', async () => {
      const client = await pool.connect();
      try {
        const ins = await insertItem(pool, 3);
        const id = ins.rows[0].id;
        await client.query('begin');
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
        await expect(client.query('select write_off_holding($1, 4, null)', [id])).rejects.toThrow(/within/);
        await client.query('rollback');

        await client.query('begin');
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
        await client.query('select write_off_holding($1, 1, $2)', [id, 'ship blew up at Ruin Station']);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ change: 'updated', channel: 'lost', note: 'ship blew up at Ruin Station', quantity_after: '2' });

        await client.query('begin');
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
        await client.query('select write_off_holding($1, 2, null)', [id]);
        await client.query('commit');
        expect(await lastChange()).toMatchObject({ change: 'deleted', channel: 'lost', note: null });
        expect((await pool.query('select 1 from holdings where id = $1', [id])).rows).toEqual([]);
      } finally {
        client.release();
      }
    });

    it('undo_craft removes a LONE unit by delete, not a decrement to zero (00059)', async () => {
      const MAT = '66666666-6666-4666-8666-666666666666';
      const BP = '77777777-7777-4777-8777-777777777777';
      // the product: exactly ONE unit at the crafting location — the
      // shape that used to trip holdings_quantity_check on undo
      await pool.query(
        `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
         values ($1, $2, $3, 907, 1, 'count', '4.10.0-TEST')`,
        [TEST_USER, ITEM, LOC],
      );
      const log = await pool.query(
        `insert into craft_log (user_id, blueprint_uuid, item_uuid, quality, location_uuid, recorded_build, deducted)
         values ($1, $2, $3, 907, $4, '4.10.0-TEST', true) returning id`,
        [TEST_USER, BP, ITEM, LOC],
      );
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
        const r = await client.query('select undo_craft($1, $2::jsonb) as out', [
          log.rows[0].id,
          JSON.stringify([{ material_uuid: MAT, quality: 854, quantity: 0.02, unit: 'scu' }]),
        ]);
        await client.query('commit');
        expect(r.rows[0].out).toEqual({ unit_removed: true, refunded: 1 });
      } finally {
        client.release();
      }
      const left = await pool.query(
        `select material_uuid, item_uuid, quantity from holdings
          where user_id = $1 and location_uuid = $2 and quality in (907, 854) order by quality`,
        [TEST_USER, LOC],
      );
      // the lone product row is GONE; the refund landed
      expect(left.rows).toEqual([
        { material_uuid: MAT, item_uuid: null, quantity: '0.02' },
      ]);
      expect(
        (await pool.query('select 1 from craft_log where id = $1', [log.rows[0].id])).rows,
      ).toEqual([]);
      await pool.query('delete from holdings where user_id = $1 and material_uuid = $2', [TEST_USER, MAT]);
    });

    it('write_off_ship takes every linked part aboard and empties its port', async () => {
      const ship = (
        await pool.query(
          `insert into fleet (user_id, vehicle_uuid, recorded_build) values ($1, '55555555-5555-4555-8555-555555555555', '4.10.0-TEST') returning id`,
          [TEST_USER],
        )
      ).rows[0].id;
      const aboard = (
        await pool.query(
          `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
           values ($1, $2, $3, 900, 1, 'count', '4.10.0-TEST') returning id`,
          [TEST_USER, ITEM, ship],
        )
      ).rows[0].id;
      await pool.query(
        `insert into fleet_loadout (ship_id, slot_key, item_uuid, holding_id, quality)
         values ($1, 'hardpoint_shield', $2, $3, 900)`,
        [ship, ITEM, aboard],
      );
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
        const r = await client.query('select write_off_ship($1, $2) as n', [ship, 'lost with the Mole']);
        await client.query('commit');
        expect(r.rows[0].n).toBe(1);
      } finally {
        client.release();
      }
      expect(await lastChange()).toMatchObject({ change: 'deleted', channel: 'lost', note: 'lost with the Mole' });
      const port = await pool.query('select item_uuid, holding_id from fleet_loadout where ship_id = $1', [ship]);
      expect(port.rows).toEqual([{ item_uuid: null, holding_id: null }]);
      expect((await pool.query('select 1 from fleet where id = $1', [ship])).rows).toHaveLength(1);
    });
  });
});
