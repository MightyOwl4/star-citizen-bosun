/**
 * Integration tests for migration 00093: equip_port / restore_stock_port.
 * Equipping over a stash-linked part is a swap — the old unit lands
 * where the new one came from; a replacement with no origin is
 * refused. Runs in its own isolated pg database.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_fleet_equip_test';
const TEST_USER = '00000000-0000-4000-8000-0000000f1ee7';
const OTHER_USER = '00000000-0000-4000-8000-0000000f1ee8';
const LASER = '33333333-3333-4333-8333-333333333333';
const MODULE = '44444444-4444-4444-8444-444444444444';
const LOC = '22222222-2222-4222-8222-222222222222';
const VEHICLE = '55555555-5555-4555-8555-555555555555';

let pool: ReturnType<typeof makePool>;
let ship: string;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
  await pool.query(`insert into users (id, handle) values ($1, 'fleet-tester'), ($2, 'fleet-other')`, [
    TEST_USER,
    OTHER_USER,
  ]);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from fleet where user_id = $1', [TEST_USER]);
  await pool.query('delete from holdings where user_id = $1', [TEST_USER]);
  ship = (
    await pool.query(
      `insert into fleet (user_id, vehicle_uuid, recorded_build) values ($1, $2, '4.10.0-TEST') returning id`,
      [TEST_USER, VEHICLE],
    )
  ).rows[0].id;
});

const holdingAt = async (locationUuid: string, quality: number, qty = 1, itemUuid = LASER) =>
  (
    await pool.query(
      `insert into holdings (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
       values ($1, $2, $3, $4, $5, 'count', '4.10.0-TEST') returning id`,
      [TEST_USER, itemUuid, locationUuid, quality, qty],
    )
  ).rows[0].id as number;

/** every unit the user holds — where ('ship' or 'loc'), which quality,
 * how many — in an order no random uuid can shuffle */
const stock = async () =>
  (
    await pool.query(
      `select case when location_uuid = $2 then 'ship' else 'loc' end as at, quality, quantity::int as n
         from holdings where user_id = $1 order by quality, 1`,
      [TEST_USER, ship],
    )
  ).rows;

const ports = async () =>
  (
    await pool.query(
      `select l.slot_key, l.item_uuid, l.quality, h.location_uuid as at
         from fleet_loadout l left join holdings h on h.id = l.holding_id
        where l.ship_id = $1 order by l.slot_key`,
      [ship],
    )
  ).rows;

async function asUser<T>(
  fn: (client: { query: typeof pool.query }) => Promise<T>,
  user = TEST_USER,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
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

const equip = (slotKey: string, itemUuid: string, from: number | null, user = TEST_USER) =>
  asUser((c) => c.query('select equip_port($1, $2, $3, $4) as id', [ship, slotKey, itemUuid, from]), user);

describe('equip_port (00093)', () => {
  it('a stash pick onto a free port moves one unit aboard and links it', async () => {
    const h = await holdingAt(LOC, 840, 2);
    await equip('97', LASER, h);
    expect(await ports()).toEqual([{ slot_key: '97', item_uuid: LASER, quality: 840, at: ship }]);
    expect(await stock()).toEqual([
      { at: 'loc', quality: 840, n: 1 },
      { at: 'ship', quality: 840, n: 1 },
    ]);
  });

  it('equipping over a linked part swaps: the old unit lands where the new one came from', async () => {
    await equip('97', LASER, await holdingAt(LOC, 688));
    await equip('97', LASER, await holdingAt(LOC, 840));
    expect(await ports()).toEqual([{ slot_key: '97', item_uuid: LASER, quality: 840, at: ship }]);
    // nothing stranded aboard: the q688 is back at the location
    expect(await stock()).toEqual([
      { at: 'loc', quality: 688, n: 1 },
      { at: 'ship', quality: 840, n: 1 },
    ]);
  });

  it('a swap between identical units changes nothing and keeps the link', async () => {
    await equip('97', LASER, await holdingAt(LOC, 840));
    await equip('97', LASER, await holdingAt(LOC, 840));
    expect(await ports()).toEqual([{ slot_key: '97', item_uuid: LASER, quality: 840, at: ship }]);
    expect(await stock()).toEqual([
      { at: 'loc', quality: 840, n: 1 },
      { at: 'ship', quality: 840, n: 1 },
    ]);
  });

  it('a swap takes one unit of a merged aboard holding and leaves the other port linked', async () => {
    const pair = await holdingAt(LOC, 688, 2);
    await equip('97', LASER, pair);
    await equip('103', LASER, pair);
    await equip('97', LASER, await holdingAt(LOC, 840));
    expect(await ports()).toEqual([
      { slot_key: '103', item_uuid: LASER, quality: 688, at: ship },
      { slot_key: '97', item_uuid: LASER, quality: 840, at: ship },
    ]);
    expect(await stock()).toEqual([
      { at: 'loc', quality: 688, n: 1 },
      { at: 'ship', quality: 688, n: 1 },
      { at: 'ship', quality: 840, n: 1 },
    ]);
  });

  it('a library pick over a linked part is refused and nothing changes', async () => {
    await equip('97', LASER, await holdingAt(LOC, 688));
    await expect(equip('97', MODULE, null)).rejects.toThrow(/unequip the part on this port first/);
    expect(await ports()).toEqual([{ slot_key: '97', item_uuid: LASER, quality: 688, at: ship }]);
  });

  it('a library pick lands loose on a free, loose or emptied port', async () => {
    await equip('97', LASER, null);
    await equip('97', MODULE, null);
    expect(await ports()).toEqual([{ slot_key: '97', item_uuid: MODULE, quality: null, at: null }]);
  });

  it('an already-aboard unit links without moving, but not over another linked part', async () => {
    await equip('97', LASER, await holdingAt(LOC, 688));
    const loose = await holdingAt(ship, 840);
    await expect(equip('97', LASER, loose)).rejects.toThrow(/unequip the part on this port first/);
    await equip('103', LASER, loose);
    expect(await ports()).toEqual([
      { slot_key: '103', item_uuid: LASER, quality: 840, at: ship },
      { slot_key: '97', item_uuid: LASER, quality: 688, at: ship },
    ]);
  });

  it('an aboard holding never backs more ports than it has units', async () => {
    const one = await holdingAt(ship, 840);
    await equip('97', LASER, one);
    await expect(equip('103', LASER, one)).rejects.toThrow(/already on a port/);
  });

  it("refuses another user's ship", async () => {
    await expect(equip('97', LASER, null, OTHER_USER)).rejects.toThrow(/no such ship/);
  });
});

describe('restore_stock_port (00093)', () => {
  const restore = (slotKey: string) =>
    asUser((c) => c.query('select restore_stock_port($1, $2)', [ship, slotKey]));

  it('drops a loose port and its module slots, leaving a sibling port alone', async () => {
    await equip('9', LASER, null);
    await equip('9/0', MODULE, null);
    await equip('97', LASER, null);
    await restore('9');
    expect((await ports()).map((p) => p.slot_key)).toEqual(['97']);
  });

  it('is refused while the port or one of its module slots links a stash unit', async () => {
    await equip('97', LASER, await holdingAt(LOC, 688));
    await expect(restore('97')).rejects.toThrow(/unequip the stash part/);
    await equip('9', LASER, null);
    await equip('9/0', MODULE, await holdingAt(LOC, 500, 1, MODULE));
    await expect(restore('9')).rejects.toThrow(/unequip the stash part/);
    expect((await ports()).map((p) => p.slot_key)).toEqual(['9', '9/0', '97']);
  });
});
