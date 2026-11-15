/**
 * Integration tests for migration 00058 (feature 035): locker kits,
 * the worn singleton, the widened holding-delete trigger, and the two
 * kit-swap functions (stow_worn / equip_kit) — including the strip
 * merge case the plan flagged. Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_locker_test';
const TEST_USER = '00000000-0000-4000-8000-0000000010c4';
const ITEM = '33333333-3333-4333-8333-333333333333';
const KNIFE = '44444444-4444-4444-8444-444444444444';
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
  await pool.query(`insert into users (id, handle) values ($1, 'locker-tester')`, [TEST_USER]);
});

afterAll(async () => {
  await pool.end();
});

const holdingAt = async (locationUuid: string, itemUuid = ITEM, qty = 1, quality = 800) =>
  (
    await pool.query(
      `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, $4, $5, 'count', '4.10.0-TEST') returning id`,
      [TEST_USER, itemUuid, locationUuid, quality, qty],
    )
  ).rows[0].id as number;

const kitAt = async (locationUuid: string | null, name = '') =>
  (
    await pool.query(
      `insert into locker_kits (user_id, location_uuid, name) values ($1, $2, $3) returning id`,
      [TEST_USER, locationUuid, name],
    )
  ).rows[0].id as string;

const slot = (kitId: string, slotKey: string, itemUuid: string, holdingId: number | null) =>
  pool.query(
    `insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality)
     values ($1, $2, $3, $4, 800)`,
    [kitId, slotKey, itemUuid, holdingId],
  );

/** run fn(client) inside a transaction that carries the auth claim */
async function asUser(fn: (client: { query: typeof pool.query }) => Promise<unknown>) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USER]);
    await fn(client);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

describe('locker (00058)', () => {
  it('one worn loadout per user; slots need an item', async () => {
    const worn = await kitAt(null);
    await expect(kitAt(null)).rejects.toThrow(/locker_worn_singleton/);
    await expect(slot(worn, 'torso', null as unknown as string, null)).rejects.toThrow(
      /null value/,
    );
    await pool.query('delete from locker_kits where id = $1', [worn]);
  });

  it('deleting a backing holding DELETES its slot rows (no empty state)', async () => {
    const worn = await kitAt(null);
    const h = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, h);
    await slot(worn, 'torso/14', KNIFE, null); // loose child stays
    await pool.query('delete from holdings where id = $1', [h]);
    const left = await pool.query('select slot_key from locker_slots where kit_id = $1', [worn]);
    expect(left.rows).toEqual([{ slot_key: 'torso/14' }]);
    await pool.query('delete from locker_kits where id = $1', [worn]);
  });

  it('stow_worn moves linked units to the kit location and refuses a full kit', async () => {
    const worn = await kitAt(null);
    const h = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, h);
    await slot(worn, 'legs', KNIFE, null);
    const kit = await kitAt(LOC, 'bunker heavy');

    await asUser((c) => c.query('select stow_worn($1)', [kit]));

    const kitRows = await pool.query(
      `select s.slot_key, s.item_uuid, h.location_uuid as at
         from locker_slots s left join holdings h on h.id = s.holding_id
        where s.kit_id = $1 order by s.slot_key`,
      [kit],
    );
    expect(kitRows.rows).toEqual([
      { slot_key: 'legs', item_uuid: KNIFE, at: null },
      { slot_key: 'torso', item_uuid: ITEM, at: LOC },
    ]);
    expect(
      (await pool.query('select 1 from locker_slots where kit_id = $1', [worn])).rows,
    ).toEqual([]);
    // a second stow into the now-filled kit refuses
    await expect(asUser((c) => c.query('select stow_worn($1)', [kit]))).rejects.toThrow(
      /not empty/,
    );
    await pool.query('delete from locker_kits where id = any($1::uuid[])', [[worn, kit]]);
    await pool.query('delete from holdings where user_id = $1', [TEST_USER]);
  });

  it('equip_kit swaps: strip merges into the kit-linked stack, dress re-splits', async () => {
    // worn: one linked unit of X q800; kit at LOC links ANOTHER unit of
    // the SAME item+quality — the strip lands on the kit's stack (merge)
    const worn = await kitAt(null);
    const hWorn = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, hWorn);
    const kit = await kitAt(LOC, 'salvage light');
    const hKit = await holdingAt(LOC);
    await slot(kit, 'torso', ITEM, hKit);
    await slot(kit, 'legs', KNIFE, null);

    await asUser((c) => c.query('select equip_kit($1)', [kit]));

    // worn now carries the kit's two slots; the linked one sits at worn
    const wornRows = await pool.query(
      `select s.slot_key, s.item_uuid, h.location_uuid as at, h.quantity
         from locker_slots s left join holdings h on h.id = s.holding_id
        where s.kit_id = $1 order by s.slot_key`,
      [worn],
    );
    expect(wornRows.rows).toEqual([
      { slot_key: 'legs', item_uuid: KNIFE, at: null, quantity: null },
      { slot_key: 'torso', item_uuid: ITEM, at: worn, quantity: '1' },
    ]);
    // the kit is an empty shell at its location; the stripped unit
    // stayed behind there as loose stash
    expect((await pool.query('select 1 from locker_slots where kit_id = $1', [kit])).rows).toEqual(
      [],
    );
    expect(
      (await pool.query('select name from locker_kits where id = $1', [kit])).rows,
    ).toEqual([{ name: 'salvage light' }]);
    const atLoc = await pool.query(
      `select quantity from holdings where user_id = $1 and location_uuid = $2`,
      [TEST_USER, LOC],
    );
    expect(atLoc.rows).toEqual([{ quantity: '1' }]);
    await pool.query('delete from locker_kits where id = any($1::uuid[])', [[worn, kit]]);
    await pool.query('delete from holdings where user_id = $1', [TEST_USER]);
  });

  it('equip_kit creates the worn header when absent; auth is required', async () => {
    const kit = await kitAt(LOC, 'starter');
    const h = await holdingAt(LOC, KNIFE);
    await slot(kit, 'legs/2', KNIFE, h);

    await expect(pool.query('select equip_kit($1)', [kit])).rejects.toThrow(/not signed in/);
    await asUser((c) => c.query('select equip_kit($1)', [kit]));

    const worn = await pool.query(
      `select id from locker_kits where user_id = $1 and location_uuid is null`,
      [TEST_USER],
    );
    expect(worn.rows).toHaveLength(1);
    const rows = await pool.query(
      `select s.slot_key, h.location_uuid as at from locker_slots s
         join holdings h on h.id = s.holding_id where s.kit_id = $1`,
      [worn.rows[0].id],
    );
    expect(rows.rows).toEqual([{ slot_key: 'legs/2', at: worn.rows[0].id }]);
  });
});
