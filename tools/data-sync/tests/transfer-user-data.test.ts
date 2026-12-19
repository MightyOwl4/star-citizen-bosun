/**
 * transferUserData — one player's data from one database into another
 * (the owner's own account, production → dev). Two isolated pg
 * databases with the full migration chain: a "production" with the
 * player and a bystander, a "dev" with the same player under another
 * id, stale rows of theirs, and a bystander of its own.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import { transferUserData } from '../src/transferUserData.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const U = (n: number) => `00000000-0000-4000-8000-0000000077${String(n).padStart(2, '0')}`;
/** the player on production, a stranger there; the player on dev, a stranger there */
const [ME_PROD, STRANGER_PROD, ME_DEV, STRANGER_DEV] = [1, 2, 3, 4].map(U);
const MAT = '11111111-1111-4111-8111-111111117701';
const LOC = '44444444-4444-4444-8444-444444447701';
const BP = '22222222-2222-4222-8222-222222227701';
const SHIP = '33333333-3333-4333-8333-333333337701';

type Pool = ReturnType<typeof makePool>;
let prod: Pool;
let dev: Pool;

async function fresh(name: string): Promise<Pool> {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();
  const pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${name}`));
  await applyMigrations(pool, MIGRATIONS);
  // the hosted sign-in table, as far as the share cooldown reads it
  await pool.query(`create table auth.users (id uuid primary key, created_at timestamptz not null default now())`);
  return pool;
}

async function asUser<T>(pool: Pool, uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const r = await c.query(sql, params);
    await c.query('commit');
    return r.rows as T[];
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

const holdingsSql = `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)`;
const n = async (pool: Pool, sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

beforeAll(async () => {
  [prod, dev] = await Promise.all([fresh('bosun_transfer_src_test'), fresh('bosun_transfer_dst_test')]);

  // ---- production: a stranger first, so the player's keys are not 1, 2, 3
  await prod.query(`insert into users (id, handle) values ($1,'owl'),($2,'stranger')`, [ME_PROD, STRANGER_PROD]);
  await prod.query(`insert into auth.users (id, created_at) select id, now() - interval '30 days' from users`);
  await prod.query(`${holdingsSql} values ($1,$2,$3,500,9,'scu','t'),($1,$2,$3,510,9,'scu','t'),($1,$2,$3,520,9,'scu','t')`, [STRANGER_PROD, MAT, LOC]);
  const held = (await prod.query(`${holdingsSql} values ($1,$2,$3,970,12.5,'scu','t'),($1,$2,$3,812,0.000001,'scu','t') returning id`, [ME_PROD, MAT, LOC])).rows;
  await prod.query(`insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source) values ($1, 8, 8, 1, 'manual')`, [held[0].id]);
  await prod.query(`insert into fleet (user_id, vehicle_uuid, recorded_build) values ($1, $2, 't')`, [ME_PROD, SHIP]);
  await prod.query(`insert into craft_presets (user_id, item_uuid, name) values ($1,$2,'theirs')`, [STRANGER_PROD, BP]);
  const preset = (await prod.query(`insert into craft_presets (user_id, item_uuid, name) values ($1,$2,'My build') returning id`, [ME_PROD, BP])).rows[0].id;
  await prod.query(`insert into wishlist_entries (user_id, blueprint_uuid, preset_id, count) values ($1,$2,$3,2)`, [ME_PROD, BP, preset]);
  await prod.query(`insert into trades (user_id, direction, facility, location_uuid, traded_at, recorded_build) values ($1,'sell','discord',$2, now(),'t')`, [STRANGER_PROD, LOC]);
  const trade = (await prod.query(
    `insert into trades (user_id, direction, facility, peer_handle, location_uuid, traded_at, recorded_build)
     values ($1,'sell','discord','Buyer',$2, now(),'t') returning id`,
    [ME_PROD, LOC],
  )).rows[0].id;
  // a history line that names the trade it came from
  await prod.query(
    `insert into holding_changes (user_id, material_uuid, location_uuid, quality, change, quantity_before, quantity_after, ref_kind, ref_id)
     values ($1,$2,$3,970,'updated',14,12.5,'trade',$4)`,
    [ME_PROD, MAT, LOC, trade],
  );
  await prod.query(`insert into user_settings (user_id, key, value) values ($1, 'timezone', '"Pacific/Auckland"')`, [ME_PROD]);
  await prod.query(`insert into logbook_events (user_id, occurred_at, kind, event_key) values ($1, now(), 'balance', 'transfer-1')`, [ME_PROD]);
  // a personal lens with a rule and a public link; an org with its own lens
  const lens = (await prod.query(`insert into lenses (user_id, name, kind) values ($1,'for sale','materials') returning id`, [ME_PROD])).rows[0].id;
  await prod.query(`insert into lens_rules (lens_id, kind, position) values ($1, 'include', 0)`, [lens]);
  await asUser(prod, ME_PROD, `insert into lens_shares (lens_id, name, slug, payload) values ($1, 's', 'transfertest01', '{}'::jsonb)`, [lens]);
  const org = (await asUser<{ id: number }>(prod, ME_PROD, `select (create_org('Owl Co')).id as id`))[0].id;
  await prod.query(`insert into lenses (org_id, name, kind) values ($1,'org stock','materials')`, [org]);
  // a connection token
  await asUser(prod, ME_PROD, `select token from mcp_grant_create('laptop')`);

  // ---- dev: a stranger, and the player's stale rows
  await dev.query(`insert into users (id, handle) values ($1,'owl'),($2,'dev stranger')`, [ME_DEV, STRANGER_DEV]);
  await dev.query(`${holdingsSql} values ($1,$2,$3,100,1,'scu','t'),($1,$2,$3,110,1,'scu','t')`, [STRANGER_DEV, MAT, LOC]);
  await dev.query(`${holdingsSql} values ($1,$2,$3,333,3,'scu','t')`, [ME_DEV, MAT, LOC]);
  await dev.query(`insert into craft_presets (user_id, item_uuid, name) values ($1,$2,'stale')`, [ME_DEV, BP]);
}, 120_000);

afterAll(async () => {
  await prod?.end();
  await dev?.end();
});

const copied = (report: Awaited<ReturnType<typeof transferUserData>>) =>
  Object.fromEntries(report.tables.filter((t) => t.copied > 0).map((t) => [t.table, t.copied]));

it('a rehearsal reports the copy and keeps nothing', async () => {
  const report = await transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: ME_DEV, apply: false });
  expect(report.applied).toBe(false);
  expect(copied(report)).toMatchObject({ holdings: 2, holding_boxes: 1, lenses: 1, trades: 1 });
  expect(await dev.query(`select quality from holdings where user_id = $1`, [ME_DEV]).then((r) => r.rows)).toEqual([{ quality: 333 }]);
  expect(await n(dev, `select count(*) as n from craft_presets where user_id = $1 and name = 'stale'`, [ME_DEV])).toBe(1);
});

it('copies the player whole: rows replaced, generated keys repointed, values exact', async () => {
  const report = await transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: ME_DEV, apply: true });
  expect(report.applied).toBe(true);
  expect(copied(report)).toEqual({
    craft_presets: 1,
    fleet: 1,
    holding_boxes: 1,
    holding_changes: 3, // two "created" lines and the one that names the trade
    holdings: 2,
    lens_rules: 1,
    lenses: 1,
    logbook_events: 1,
    trades: 1,
    user_settings: 1,
    wishlist_entries: 1,
  });
  expect(report.tables.find((t) => t.table === 'holdings')!.removed).toBe(1);
  // an org's lens is the org's, not the player's: it is not even looked at
  expect(report.tables.every((t) => t.skipped === 0)).toBe(true);

  // the stale rows are gone, the real ones are there, to the last digit
  const mine = await dev.query(`select quality, quantity::text as quantity from holdings where user_id = $1 order by quality`, [ME_DEV]);
  expect(mine.rows).toEqual([{ quality: 812, quantity: '0.000001' }, { quality: 970, quantity: '12.5' }]);
  expect(await n(dev, `select count(*) as n from craft_presets where user_id = $1 and name = 'stale'`, [ME_DEV])).toBe(0);
  // children follow their parent's new key
  expect(await n(dev, `select count(*) as n from holding_boxes b join holdings h on h.id = b.holding_id where h.user_id = $1 and h.quality = 970`, [ME_DEV])).toBe(1);
  expect(await n(dev, `select count(*) as n from wishlist_entries w join craft_presets p on p.id = w.preset_id where w.user_id = $1 and p.user_id = $1 and p.name = 'My build'`, [ME_DEV])).toBe(1);
  expect(await n(dev, `select count(*) as n from lens_rules r join lenses l on l.id = r.lens_id where l.user_id = $1 and l.name = 'for sale'`, [ME_DEV])).toBe(1);
  // …and so does the loose reference in the history
  expect(await n(dev, `select count(*) as n from holding_changes c join trades t on t.id = c.ref_id where c.user_id = $1 and c.ref_kind = 'trade' and t.user_id = $1 and t.peer_handle = 'Buyer'`, [ME_DEV])).toBe(1);
  // a uuid key travels as it is
  const ship = (await prod.query(`select id from fleet where user_id = $1`, [ME_PROD])).rows[0].id;
  expect(await n(dev, `select count(*) as n from fleet where user_id = $1 and id = $2`, [ME_DEV, ship])).toBe(1);
});

it('leaves everybody else alone, on both sides', async () => {
  expect((await dev.query(`select quality from holdings where user_id = $1 order by quality`, [STRANGER_DEV])).rows).toEqual([{ quality: 100 }, { quality: 110 }]);
  // nothing of the production stranger arrived
  expect(await n(dev, `select count(*) as n from holdings`)).toBe(4);
  expect(await n(dev, `select count(*) as n from craft_presets`)).toBe(1);
  expect(await n(dev, `select count(*) as n from trades`)).toBe(1);
  // production was only read
  expect(await n(prod, `select count(*) as n from holdings where user_id = $1`, [ME_PROD])).toBe(2);
  expect(await n(prod, `select count(*) as n from holdings`)).toBe(5);
});

it('never carries credentials, public links or organisations', async () => {
  for (const table of ['lens_shares', 'mcp_grants', 'orgs', 'org_members']) {
    expect(await n(dev, `select count(*) as n from ${table}`), table).toBe(0);
  }
  expect(await n(dev, `select count(*) as n from lenses where org_id is not null`)).toBe(0);
  const report = await transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: ME_DEV, apply: false });
  expect(report.never).toEqual(expect.arrayContaining(['lens_shares', 'fleet_share', 'mcp_grants', 'uex_accounts', 'uex_feeds', 'integrations', 'orgs', 'org_members']));
  for (const t of report.tables) expect(report.never).not.toContain(t.table);
});

it('a second copy replaces the first: the same rows, not twice as many', async () => {
  const report = await transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: ME_DEV, apply: true });
  expect(report.tables.find((t) => t.table === 'holdings')).toMatchObject({ removed: 2, copied: 2 });
  expect(await n(dev, `select count(*) as n from holdings where user_id = $1`, [ME_DEV])).toBe(2);
  expect(await n(dev, `select count(*) as n from holding_changes where user_id = $1`, [ME_DEV])).toBe(3);
});

it('refuses a player who is not there, and a database that is a migration behind', async () => {
  await expect(transferUserData(prod, dev, { sourceUser: U(99), targetUser: ME_DEV, apply: false })).rejects.toThrow(/no such player on the source/);
  await expect(transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: U(99), apply: false })).rejects.toThrow(/no such player on the target/);
  await dev.query(`alter table user_settings add column later_migration text`);
  await expect(transferUserData(prod, dev, { sourceUser: ME_PROD, targetUser: ME_DEV, apply: false })).rejects.toThrow(/same tables and columns/);
  await dev.query(`alter table user_settings drop column later_migration`);
});
