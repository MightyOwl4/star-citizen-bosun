/**
 * Integration tests for migrations 00058 (035) and 00091 (046): locker
 * kits, the worn singleton, the holding-delete trigger (worn rows go,
 * a stowed kit's line is released), and the two kit functions in
 * their plan-taking shape — stow_worn(kit, rows) and equip_kit(kit,
 * steps) — including the strip-merge case the 035 plan flagged. Runs
 * in its own isolated pg database.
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

/** a slot row; from_stash follows the link, as the app writes it */
const slot = (kitId: string, slotKey: string, itemUuid: string, holdingId: number | null) =>
  pool.query(
    `insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality, from_stash)
     values ($1, $2, $3, $4::bigint, 800, $4::bigint is not null)`,
    [kitId, slotKey, itemUuid, holdingId],
  );

const rowsOf = async (kitId: string) =>
  (
    await pool.query(
      `select s.slot_key, s.item_uuid, s.from_stash, h.location_uuid as at, h.quantity
         from locker_slots s left join holdings h on h.id = s.holding_id
        where s.kit_id = $1 order by s.slot_key`,
      [kitId],
    )
  ).rows;

const cleanup = async () => {
  await pool.query('delete from locker_kits where user_id = $1', [TEST_USER]);
  await pool.query('delete from holdings where user_id = $1', [TEST_USER]);
};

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

const stow = (kitId: string, rows: unknown[]) =>
  asUser(async (c) => (await c.query('select stow_worn($1, $2::jsonb) as r', [kitId, JSON.stringify(rows)])).rows[0].r);
const equip = (kitId: string, steps: unknown[]) =>
  asUser(async (c) => (await c.query('select equip_kit($1, $2::jsonb) as r', [kitId, JSON.stringify(steps)])).rows[0].r);

describe('locker (00058 + 00091)', () => {
  it('one worn loadout per user; slots need an item', async () => {
    const worn = await kitAt(null);
    await expect(kitAt(null)).rejects.toThrow(/locker_worn_singleton/);
    await expect(slot(worn, 'torso', null as unknown as string, null)).rejects.toThrow(
      /null value/,
    );
    await cleanup();
  });

  it('deleting a backing holding DELETES a worn row but RELEASES a stowed kit\'s line', async () => {
    const worn = await kitAt(null);
    const h = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, h);
    await slot(worn, 'torso/14', KNIFE, null); // loose child stays
    const kit = await kitAt(LOC, 'bunker heavy');
    const hKit = await holdingAt(LOC);
    await slot(kit, 'torso', ITEM, hKit);

    await pool.query('delete from holdings where id = any($1::bigint[])', [[h, hKit]]);

    expect(await rowsOf(worn)).toEqual([
      { slot_key: 'torso/14', item_uuid: KNIFE, from_stash: false, at: null, quantity: null },
    ]);
    // the kit keeps the piece, the link is gone: "away"
    expect(await rowsOf(kit)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: null, quantity: null },
    ]);
    await cleanup();
  });

  it('stow_worn in part: picked rows move under their point keys; a filled kit takes more; a missing worn key refuses', async () => {
    const worn = await kitAt(null);
    const h = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, h);
    await slot(worn, 'legs', KNIFE, null);
    const kit = await kitAt(LOC, 'bunker heavy');

    expect(await stow(kit, [{ worn_key: 'torso', kit_key: 'torso' }])).toEqual({ stowed: 1 });
    expect(await rowsOf(kit)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: LOC, quantity: '1' },
    ]);
    // the unticked piece stays worn
    expect((await rowsOf(worn)).map((r) => r.slot_key)).toEqual(['legs']);

    // the kit is not empty and still takes the rest, by point
    expect(await stow(kit, [{ worn_key: 'legs', kit_key: 'utility_attach_1' }])).toEqual({ stowed: 1 });
    expect((await rowsOf(kit)).map((r) => [r.slot_key, r.from_stash])).toEqual([
      ['torso', true],
      ['utility_attach_1', false],
    ]);
    expect(await rowsOf(worn)).toEqual([]);

    await expect(stow(kit, [{ worn_key: 'helmet', kit_key: 'helmet' }])).rejects.toThrow(/is not worn/);
    await cleanup();
  });

  it('equip_kit by steps: the strip merges into the kit-linked stack, the dress re-splits, the kit\'s rows stay', async () => {
    // worn: one linked unit of X q800; kit at LOC links ANOTHER unit of
    // the SAME item+quality — the strip lands on the kit's stack (merge)
    const worn = await kitAt(null);
    const hWorn = await holdingAt(worn);
    await slot(worn, 'torso', ITEM, hWorn);
    const kit = await kitAt(LOC, 'salvage light');
    const hKit = await holdingAt(LOC);
    await slot(kit, 'torso', ITEM, hKit);
    await slot(kit, 'utility_attach_1', KNIFE, null);

    expect(
      await equip(kit, [
        { op: 'strip', key: 'torso' },
        { op: 'dress', worn_key: 'torso', kit_key: 'torso', holding_id: hKit },
        { op: 'dress', worn_key: 'legs/2', kit_key: 'utility_attach_1', holding_id: null },
      ]),
    ).toEqual({ stripped: 1, rehomed: 0, dressed: 2 });

    // worn carries both; the linked unit sits at worn
    expect(await rowsOf(worn)).toEqual([
      { slot_key: 'legs/2', item_uuid: KNIFE, from_stash: false, at: null, quantity: null },
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: worn, quantity: '1' },
    ]);
    // the kit still lists both (a recipe), its stack at LOC holds the
    // stripped unit — the dress re-split one off the merged pair
    expect((await rowsOf(kit)).map((r) => [r.slot_key, r.at, r.quantity])).toEqual([
      ['torso', LOC, '1'],
      ['utility_attach_1', null, null],
    ]);
    expect(
      (await pool.query('select name from locker_kits where id = $1', [kit])).rows,
    ).toEqual([{ name: 'salvage light' }]);
    await cleanup();
  });

  it('equip_kit refuses a unit elsewhere, one that does not match, and one already claimed', async () => {
    const worn = await kitAt(null);
    const kit = await kitAt(LOC, 'picky');
    const away = await holdingAt(worn); // not at the kit's place
    const other = await holdingAt(LOC, KNIFE);
    const claimed = await holdingAt(LOC);
    await slot(kit, 'torso', ITEM, claimed);
    await slot(worn, 'arms', ITEM, claimed); // a worn row already claims it (contrived)

    const dress = (holding_id: number) => [{ op: 'dress', worn_key: 'torso', kit_key: 'torso', holding_id }];
    await expect(equip(kit, dress(away))).rejects.toThrow(/not at the kit's location/);
    await expect(equip(kit, dress(other))).rejects.toThrow(/is not the kit's torso/);
    await expect(equip(kit, dress(claimed))).rejects.toThrow(/already equipped/);
    await expect(equip(kit, [{ op: 'dance' }])).rejects.toThrow(/unknown step/);
    await cleanup();
  });

  it('equip_kit creates the worn header when absent, re-homes through the two-phase rename, and needs auth', async () => {
    const kit = await kitAt(LOC, 'starter');
    const h = await holdingAt(LOC, KNIFE);
    await slot(kit, 'utility_attach_1', KNIFE, h);
    const steps = [{ op: 'dress', worn_key: 'legs/2', kit_key: 'utility_attach_1', holding_id: h }];

    await expect(
      pool.query('select equip_kit($1, $2::jsonb)', [kit, JSON.stringify(steps)]),
    ).rejects.toThrow(/not signed in/);
    expect(await equip(kit, steps)).toEqual({ stripped: 0, rehomed: 0, dressed: 1 });

    const worn = await pool.query(
      `select id from locker_kits where user_id = $1 and location_uuid is null`,
      [TEST_USER],
    );
    expect(worn.rows).toHaveLength(1);
    const wornId = worn.rows[0].id as string;
    expect(await rowsOf(wornId)).toEqual([
      { slot_key: 'legs/2', item_uuid: KNIFE, from_stash: true, at: wornId, quantity: '1' },
    ]);
    // the unit left the kit's place: its line is released, kept
    expect(await rowsOf(kit)).toEqual([
      { slot_key: 'utility_attach_1', item_uuid: KNIFE, from_stash: true, at: null, quantity: null },
    ]);

    // a swap of two keys survives the rename (the '~' phase)
    await slot(wornId, 'legs/3', ITEM, null);
    expect(
      await equip(kit, [{ op: 'rehome', moves: [{ from: 'legs/2', to: 'legs/3' }, { from: 'legs/3', to: 'legs/2' }] }]),
    ).toEqual({ stripped: 0, rehomed: 2, dressed: 0 });
    expect((await rowsOf(wornId)).map((r) => [r.slot_key, r.item_uuid])).toEqual([
      ['legs/2', ITEM],
      ['legs/3', KNIFE],
    ]);
    await cleanup();
  });
});

describe('the patch roll and stowed kits (00122)', () => {
  const HOME = '55555555-5555-4555-8555-555555555555';
  const roll = (partsStayAboard = true) =>
    asUser(
      async (c) =>
        (
          await c.query(
            `select roll_patch($1, false, false, '{}'::uuid[], '{}'::uuid[], false, $2, false) as r`,
            [HOME, partsStayAboard],
          )
        ).rows[0].r,
    );
  const kitPlace = async (kitId: string) =>
    (await pool.query('select location_uuid from locker_kits where id = $1', [kitId])).rows[0]
      .location_uuid as string | null;

  it('a stowed kit moves home with its gear, and its lines find their units there', async () => {
    const kit = await kitAt(LOC, 'bunker heavy');
    const armor = await holdingAt(LOC, ITEM);
    await slot(kit, 'torso', ITEM, armor);
    await slot(kit, 'wep_sidearm', KNIFE, null); // a loose pick stays loose

    const receipt = await roll();

    expect(await kitPlace(kit)).toBe(HOME);
    expect(await rowsOf(kit)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: HOME, quantity: '1' },
      { slot_key: 'wep_sidearm', item_uuid: KNIFE, from_stash: false, at: null, quantity: null },
    ]);
    expect(receipt).toMatchObject({ kits_moved: 1, gear_unlinked: 0, moved: 1 });
    await cleanup();
  });

  it('a unit that merges into a row already at home is found there too', async () => {
    const atHome = await holdingAt(HOME, ITEM);
    const kit = await kitAt(LOC, 'spare');
    const away = await holdingAt(LOC, ITEM);
    await slot(kit, 'torso', ITEM, away);

    const receipt = await roll();

    const rows = await rowsOf(kit);
    expect(rows).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: HOME, quantity: '2' },
    ]);
    const linked = await pool.query('select holding_id from locker_slots where kit_id = $1', [kit]);
    expect(Number(linked.rows[0].holding_id)).toBe(Number(atHome));
    expect(receipt).toMatchObject({ kits_moved: 1, gear_unlinked: 0, merged: 1 });
    await cleanup();
  });

  it('a kit already at home is not counted, and the worn loadout stays the worn loadout', async () => {
    const worn = await kitAt(null);
    const onBody = await holdingAt(worn, ITEM);
    await slot(worn, 'torso', ITEM, onBody);
    const homeKit = await kitAt(HOME, 'at home');

    const receipt = await roll(true);

    expect(await kitPlace(worn)).toBeNull();
    expect(await kitPlace(homeKit)).toBe(HOME);
    expect(await rowsOf(worn)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: worn, quantity: '1' },
    ]);
    expect(receipt).toMatchObject({ kits_moved: 0, aboard_kept: 1 });
    await cleanup();
  });

  it('without "parts stay aboard" worn gear goes home and its link stays released', async () => {
    const worn = await kitAt(null);
    const onBody = await holdingAt(worn, ITEM);
    await slot(worn, 'torso', ITEM, onBody);

    const receipt = await roll(false);

    expect(await kitPlace(worn)).toBeNull();
    const rows = await pool.query('select holding_id from locker_slots where kit_id = $1', [worn]);
    expect(rows.rows[0].holding_id).toBeNull();
    expect(receipt).toMatchObject({ kits_moved: 0, gear_unlinked: 1 });
    await cleanup();
  });
});

describe('equip_gear_slot (00094)', () => {
  const gear = (slotKey: string, itemUuid: string, from: number | null) =>
    asUser((c) => c.query('select equip_gear_slot($1, $2, $3) as id', [slotKey, itemUuid, from]));
  const wornId = async () =>
    (await pool.query(`select id from locker_kits where user_id = $1 and location_uuid is null`, [TEST_USER]))
      .rows[0].id as string;
  /** where ('worn' or 'loc'), which quality, how many — uuid-order-proof */
  const stock = async () =>
    (
      await pool.query(
        `select case when location_uuid = $2 then 'loc' else 'worn' end as at, quality, quantity::int as n
           from holdings where user_id = $1 order by quality, 1`,
        [TEST_USER, LOC],
      )
    ).rows;

  it('creates the worn loadout on first equip and links the unit', async () => {
    await gear('torso', ITEM, await holdingAt(LOC, ITEM, 2, 700));
    const worn = await wornId();
    expect(await rowsOf(worn)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: worn, quantity: '1' },
    ]);
    expect(await stock()).toEqual([
      { at: 'loc', quality: 700, n: 1 },
      { at: 'worn', quality: 700, n: 1 },
    ]);
    await cleanup();
  });

  it('equipping over a linked piece swaps: the old unit lands where the new one came from', async () => {
    await gear('torso', ITEM, await holdingAt(LOC, ITEM, 1, 700));
    await gear('torso/14', KNIFE, null); // a loose mount goes with the old piece
    await gear('torso', ITEM, await holdingAt(LOC, ITEM, 1, 900));
    const worn = await wornId();
    expect(await rowsOf(worn)).toEqual([
      { slot_key: 'torso', item_uuid: ITEM, from_stash: true, at: worn, quantity: '1' },
    ]);
    // nothing stranded on the character: the q700 is back at the location
    expect(await stock()).toEqual([
      { at: 'loc', quality: 700, n: 1 },
      { at: 'worn', quality: 900, n: 1 },
    ]);
    await cleanup();
  });

  it('a pick with no origin is refused over a linked piece, and nothing changes', async () => {
    await gear('torso', ITEM, await holdingAt(LOC, ITEM, 1, 700));
    const worn = await wornId();
    await expect(gear('torso', KNIFE, null)).rejects.toThrow(/unequip the piece on this slot first/);
    const already = await holdingAt(worn, ITEM, 1, 900);
    await expect(gear('torso', ITEM, already)).rejects.toThrow(/unequip the piece on this slot first/);
    // …but it links fine on a free slot, once
    await gear('legs', ITEM, already);
    await expect(gear('arms', ITEM, already)).rejects.toThrow(/already worn/);
    expect((await rowsOf(worn)).map((r) => [r.slot_key, r.at])).toEqual([
      ['legs', worn],
      ['torso', worn],
    ]);
    await cleanup();
  });

  it('a piece whose mounts hold linked gear is not swapped', async () => {
    await gear('torso', ITEM, null);
    await gear('torso/14', KNIFE, await holdingAt(LOC, KNIFE, 1, 500));
    await expect(gear('torso', ITEM, await holdingAt(LOC, ITEM, 1, 900))).rejects.toThrow(/linked gear sits on it/);
    expect((await rowsOf(await wornId())).map((r) => r.slot_key)).toEqual(['torso', 'torso/14']);
    await cleanup();
  });
});
