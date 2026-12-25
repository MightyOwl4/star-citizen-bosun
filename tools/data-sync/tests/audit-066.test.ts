/**
 * Regression tests for migrations 00117 and 00118 — the fixes from the
 * 1.0 audit (066, docs/security-audit-2026-12-18.md). Every case here was first
 * run against the database as it was and showed the flaw; the finding
 * id is in each title.
 * Runs in its own isolated pg database, as the real roles.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_audit_066_test';
const U = (n: number) => `00000000-0000-4000-8000-0000000066${String(n).padStart(2, '0')}`;
const [ANN, BOB, CAROL, DAVE] = [1, 2, 3, 4].map(U);
const MAT = '11111111-1111-4111-8111-111111116601';
const LOC = '44444444-4444-4444-8444-444444446601';
const BP = '22222222-2222-4222-8222-222222226601';

let pool: ReturnType<typeof makePool>;
/** Ann's org with Bob as a contributor; Carol's org, the second on the database */
let annOrg: number;
let carolOrg: number;

type Q = (sql: string, params?: unknown[]) => Promise<any>;
async function as<T>(role: string, uid: string | null, fn: (q: Q) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    if (uid) await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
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
const me = <T,>(uid: string, fn: (q: Q) => Promise<T>) => as('authenticated', uid, fn);
const count = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0].n as number;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
  await pool.query(`insert into users (id, handle) values ($1,'ann'),($2,'bob'),($3,'carol'),($4,'dave')`, [ANN, BOB, CAROL, DAVE]);
  // the hosted sign-in table, as far as the share cooldown (00077) and
  // delete_account read it: every account is old enough to share
  await pool.query(
    `create table auth.users (id uuid primary key, created_at timestamptz not null default now(),
       raw_user_meta_data jsonb not null default '{}', raw_app_meta_data jsonb not null default '{}')`,
  );
  await pool.query(`insert into auth.users (id, created_at) select id, now() - interval '30 days' from users`);
  annOrg = (await me(ANN, (q) => q(`select (create_org('Ann Co')).id as id`))).rows[0].id;
  await pool.query(`insert into org_members (org_id, user_id) values ($1, $2)`, [annOrg, BOB]);
  const bobLens = (await pool.query(`insert into lenses (user_id, name, kind) values ($1,'bob stock','materials') returning id`, [BOB])).rows[0].id;
  await me(BOB, (q) => q(`select attach_lens($1, $2)`, [annOrg, bobLens]));
  // org 1 holds memberships 1 and 2, so Carol's org 2 gets membership 3:
  // no row's id happens to equal its org's (what hid F-23 from every test)
  carolOrg = (await me(CAROL, (q) => q(`select (create_org('Carol Co')).id as id`))).rows[0].id;
});

afterAll(async () => {
  await pool.end();
});

it('F-23: an owner renames an org that is not the first on the database; the lead must be a member', async () => {
  const r = await me(CAROL, (q) => q(`update orgs set name = 'Carol & Co' where id = $1`, [carolOrg]));
  expect(r.rowCount).toBe(1);
  // Dave is in no org; Ann is in another one
  for (const outsider of [DAVE, ANN]) {
    await expect(
      me(CAROL, (q) => q(`update orgs set default_lead_user_id = $2 where id = $1`, [carolOrg, outsider])),
    ).rejects.toThrow(/row-level security/);
  }
  await pool.query(`insert into org_members (org_id, user_id) values ($1, $2)`, [carolOrg, DAVE]);
  await me(CAROL, (q) => q(`update orgs set default_lead_user_id = $2 where id = $1`, [carolOrg, DAVE]));
  await pool.query(`update orgs set default_lead_user_id = $2 where id = $1`, [carolOrg, CAROL]);
  await pool.query(`delete from org_members where org_id = $1 and user_id = $2`, [carolOrg, DAVE]);
});

it('F-24: one statement cannot walk past the open-pledge cap', async () => {
  const entry = (await pool.query(`insert into org_wishlist (org_id, blueprint_uuid, created_by) values ($1,$2,$3) returning id`, [annOrg, BP, ANN])).rows[0].id;
  const pledge = (n: number) =>
    me(BOB, (q) =>
      q(
        `insert into org_pledges (entry_id, org_id, user_id, subject_uuid, quality, quantity, unit)
         select $1, $2, $3, gen_random_uuid(), 900, 1, 'scu' from generate_series(1, $4::int)`,
        [entry, annOrg, BOB, n],
      ),
    );
  await expect(pledge(51)).rejects.toThrow(/Pledge cap reached/);
  expect((await pledge(50)).rowCount).toBe(50);
  await expect(pledge(1)).rejects.toThrow(/Pledge cap reached/);
  await pool.query(`delete from org_wishlist where id = $1`, [entry]);
});

it('F-24: one statement cannot walk past the live-invite cap or the org-lens cap', async () => {
  const invite = (n: number, tag: string) =>
    me(ANN, (q) =>
      q(
        `insert into org_invites (org_id, code, expires_at, max_uses)
         select $1, $3 || lpad(g::text, 8, '0'), now() + interval '2 days', 5 from generate_series(1, $2::int) g`,
        [annOrg, n, tag],
      ),
    );
  await expect(invite(11, 'aaaaaaaa')).rejects.toThrow(/Invite cap reached/);
  expect((await invite(10, 'bbbbbbbb')).rowCount).toBe(10);
  await expect(invite(1, 'cccccccc')).rejects.toThrow(/Invite cap reached/);
  await pool.query(`delete from org_invites where org_id = $1`, [annOrg]);

  const lenses = (n: number) =>
    me(ANN, (q) =>
      q(`insert into lenses (org_id, name, kind) select $1, 'org lens ' || g, 'materials' from generate_series(1, $2::int) g`, [annOrg, n]),
    );
  await expect(lenses(6)).rejects.toThrow(/Lens cap reached/);
  expect((await lenses(5)).rowCount).toBe(5);
  await expect(lenses(1)).rejects.toThrow(/Lens cap reached/);
  await pool.query(`delete from lenses where org_id = $1`, [annOrg]);
});

it('F-24, F-28: a share link stays on its lens and under its minter; rules are never updated', async () => {
  const a = (await pool.query(`insert into lenses (user_id, name, kind) values ($1,'a','materials') returning id`, [CAROL])).rows[0].id;
  const b = (await pool.query(`insert into lenses (user_id, name, kind) values ($1,'b','materials') returning id`, [CAROL])).rows[0].id;
  await me(CAROL, (q) => q(`insert into lens_shares (lens_id, name, slug, payload) values ($1, 's', 'audit066slug01', '{}'::jsonb)`, [a]));
  await expect(me(CAROL, (q) => q(`update lens_shares set lens_id = $2 where lens_id = $1`, [a, b]))).rejects.toThrow(/permission denied/);
  await expect(me(CAROL, (q) => q(`update lens_shares set user_id = $2 where lens_id = $1`, [a, ANN]))).rejects.toThrow(/permission denied/);
  // what the app edits still goes through
  const ok = await me(CAROL, (q) =>
    q(`update lens_shares set name = 'renamed', description = 'd', live = true, payload = '{"x":1}'::jsonb, snapshot_at = now() where lens_id = $1`, [a]),
  );
  expect(ok.rowCount).toBe(1);

  await me(CAROL, (q) => q(`insert into lens_rules (lens_id, kind, position) values ($1, 'include', 0)`, [a]));
  await expect(me(CAROL, (q) => q(`update lens_rules set lens_id = $2 where lens_id = $1`, [a, b]))).rejects.toThrow(/permission denied/);
  await pool.query(`delete from lenses where id in ($1, $2)`, [a, b]);
});

it('F-24: the wishlist cap also fires when an entry is moved to another org', async () => {
  // Ann owns a second org, filled to its cap
  const full = (await me(ANN, (q) => q(`select (create_org('Full Co')).id as id`))).rows[0].id;
  await pool.query(
    `insert into org_wishlist (org_id, blueprint_uuid, created_by) select $1, gen_random_uuid(), $2 from generate_series(1, 200)`,
    [full, ANN],
  );
  const stray = (await pool.query(`insert into org_wishlist (org_id, blueprint_uuid, created_by) values ($1,$2,$3) returning id`, [annOrg, BP, ANN])).rows[0].id;
  await expect(me(ANN, (q) => q(`update org_wishlist set org_id = $2 where id = $1`, [stray, full]))).rejects.toThrow(/Wishlist cap reached/);
  // an entry of the full org is still edited in place
  const kept = await me(ANN, (q) =>
    q(`update org_wishlist set count = 3, org_id = org_id where id = (select min(id) from org_wishlist where org_id = $1)`, [full]),
  );
  expect(kept.rowCount).toBe(1);
  // the pool's cap carries the same UPDATE OF trigger
  const t = await pool.query(
    `select tgname, (tgtype & 16) <> 0 as on_update, cardinality(tgattr::int2[]) as cols
       from pg_trigger where tgname in ('org_contributions_cap', 'org_wishlist_cap') order by tgname`,
  );
  expect(t.rows).toEqual([
    { tgname: 'org_contributions_cap', on_update: true, cols: 1 },
    { tgname: 'org_wishlist_cap', on_update: true, cols: 1 },
  ]);
  await pool.query(`delete from orgs where id = $1`, [full]);
  await pool.query(`delete from org_wishlist where id = $1`, [stray]);
});

it('F-26: an invite is born now, unused — the client sets four columns', async () => {
  await expect(
    me(ANN, (q) =>
      q(`insert into org_invites (org_id, code, created_at, expires_at, max_uses) values ($1,'forgedcode01','2099-01-01','2099-01-07',50)`, [annOrg]),
    ),
  ).rejects.toThrow(/permission denied/);
  await expect(
    me(ANN, (q) =>
      q(`insert into org_invites (org_id, code, expires_at, max_uses, uses) values ($1,'forgedcode02', now() + interval '1 day', 50, -100000)`, [annOrg]),
    ),
  ).rejects.toThrow(/permission denied/);
  const r = await me(ANN, (q) =>
    q(`insert into org_invites (org_id, code, expires_at, max_uses) values ($1,'honestcode01', now() + interval '1 day', 5) returning uses, created_by`, [annOrg]),
  );
  expect(r.rows[0]).toEqual({ uses: 0, created_by: ANN });
  await expect(pool.query(`update org_invites set uses = -1 where org_id = $1`, [annOrg])).rejects.toThrow(/org_invites_uses_sane/);
  await pool.query(`delete from org_invites where org_id = $1`, [annOrg]);
});

it('F-27: the org doors refuse a caller with no id, whatever the grants say', async () => {
  const entry = (await pool.query(`insert into org_wishlist (org_id, blueprint_uuid, created_by) values ($1,$2,$3) returning id`, [annOrg, BP, ANN])).rows[0].id;
  const pledge = (
    await pool.query(
      `insert into org_pledges (entry_id, org_id, user_id, subject_uuid, quality, quantity, unit) values ($1,$2,$3,$4,900,1,'scu') returning id`,
      [entry, annOrg, BOB, MAT],
    )
  ).rows[0].id;
  // a signed-in role with no subject: what a stray grant to anon would let in
  await expect(as('authenticated', null, (q) => q(`select hand_over_pledge($1)`, [pledge]))).rejects.toThrow(/not signed in/);
  await expect(as('authenticated', null, (q) => q(`select confirm_pledge($1)`, [pledge]))).rejects.toThrow(/not signed in/);
  await expect(as('authenticated', null, (q) => q(`select detach_lens($1, $2)`, [annOrg, BOB]))).rejects.toThrow(/not signed in/);
  expect((await pool.query(`select status from org_pledges where id = $1`, [pledge])).rows[0].status).toBe('pledged');
  // and the honest path still runs
  await me(BOB, (q) => q(`select hand_over_pledge($1)`, [pledge]));
  await me(ANN, (q) => q(`select confirm_pledge($1)`, [pledge]));
  expect((await pool.query(`select status from org_pledges where id = $1`, [pledge])).rows[0].status).toBe('confirmed');
  await pool.query(`delete from org_wishlist where id = $1`, [entry]);
});

it('F-11: a trade and a transit leave the connection door by named columns only', async () => {
  await pool.query(
    `insert into trades (user_id, direction, facility, peer_handle, peer_ign, location_uuid, traded_at, recorded_build)
     values ($1,'sell','discord','HandleOfSomeone','IngameNameOfSomeone',$2, now(), 't')`,
    [ANN, LOC],
  );
  await pool.query(
    `insert into transits (user_id, means, carrier, origin_uuid, destination_uuid) values ($1,'ship','FreeTextCarrier',$2,$2)`,
    [ANN, LOC],
  );
  const token = (await me(ANN, (q) => q(`select token from mcp_grant_create('audit')`))).rows[0].token;
  const out = (await as('anon', null, (q) => q(`select mcp_read($1, 'history', '{}'::jsonb) as r`, [token]))).rows[0].r;
  expect(Object.keys(out.trades[0]).sort()).toEqual(
    ['direction', 'facility', 'id', 'location_uuid', 'recorded_build', 'traded_at', 'transit_id'],
  );
  expect(Object.keys(out.transits[0]).sort()).toEqual(
    ['destination_uuid', 'ended_at', 'id', 'means', 'origin_uuid', 'started_at', 'status'],
  );
  const text = JSON.stringify(out);
  for (const s of ['HandleOfSomeone', 'IngameNameOfSomeone', 'FreeTextCarrier']) expect(text).not.toContain(s);
  await pool.query(`delete from trades where user_id = $1`, [ANN]);
  await pool.query(`delete from transits where user_id = $1`, [ANN]);
});

// The other sections of mcp_read send whole rows (minus user_id and a
// stamp or two). A column added to one of these tables leaves through
// the door the day it is created — so the lists are pinned here, and
// adding a column means deciding, in this file, that it may leave.
const WHOLE_ROW_TABLES: Record<string, string[]> = {
  holdings: ['created_at', 'id', 'item_uuid', 'location_uuid', 'material_uuid', 'quality', 'quantity', 'recorded_build', 'unit', 'updated_at', 'user_id'],
  holding_boxes: ['capacity_scu', 'count', 'fill_scu', 'holding_id', 'id', 'source', 'written_at'],
  holding_slot_qualities: ['holding_id', 'quality', 'slot_ordinal'],
  holding_compositions: ['holding_id', 'material_uuid', 'quality'],
  // note, uex, uex_min_stock (071): the player's own label on their own wish and two switches
  // of their own — the same kind of thing as a preset's or a kit's name, which leave too
  wishlist_entries: ['archived_at', 'blueprint_uuid', 'count', 'crafted_count', 'created_at', 'id', 'last_crafted_at', 'note', 'position', 'preset_id', 'set_group', 'tier', 'uex', 'uex_min_stock', 'user_id'],
  wishlist_material_offsets: ['entry_id', 'priority_offset', 'slot_ordinal', 'subject_uuid'],
  craft_presets: ['id', 'is_default', 'item_uuid', 'mode', 'name', 'updated_at', 'user_id'],
  craft_preset_values: ['ordinal', 'preset_id', 'quality', 'quality_max'],
  fleet: ['created_at', 'group_label', 'id', 'name', 'position', 'recorded_build', 'user_id', 'vehicle_uuid'],
  fleet_loadout: ['holding_id', 'item_uuid', 'quality', 'ship_id', 'slot_key', 'updated_at'],
  locker_kits: ['created_at', 'id', 'location_uuid', 'name', 'updated_at', 'user_id'],
  locker_slots: ['from_stash', 'holding_id', 'item_uuid', 'kit_id', 'quality', 'slot_key', 'updated_at'],
  stash_sets: ['created_at', 'id', 'name', 'updated_at', 'user_id'],
  stash_set_pieces: ['id', 'item_uuid', 'quality', 'set_id', 'user_id'],
  craft_log: ['backfilled', 'blueprint_uuid', 'crafted_at', 'deducted', 'id', 'item_uuid', 'location_uuid', 'quality', 'recorded_build', 'slots', 'user_id', 'wishlist_entry_id'],
  refinery_orders: ['captured_at', 'eta', 'id', 'location_uuid', 'order_number', 'status', 'updated_at', 'user_id'],
  refinery_order_yields: ['done_cscu', 'material_uuid', 'order_id', 'position', 'quality', 'yield_cscu'],
  // set_name (070): the player's own name for a set they sold, on their own trade line
  trade_lines: ['amount', 'id', 'item_uuid', 'material_uuid', 'quality', 'quantity', 'set_name', 'trade_id', 'unit', 'unit_price'],
  transit_cargo: ['id', 'item_uuid', 'material_uuid', 'quality', 'quantity', 'recorded_build', 'transit_id', 'unit'],
};

it('F-11: no table that the connection door sends whole has grown a column unreviewed', async () => {
  const r = await pool.query(
    `select table_name, array_agg(column_name::text order by column_name) as cols
       from information_schema.columns
      where table_schema = 'public' and table_name = any ($1)
      group by table_name`,
    [Object.keys(WHOLE_ROW_TABLES)],
  );
  const got = Object.fromEntries(r.rows.map((x) => [x.table_name, x.cols]));
  if (process.env.AUDIT_PRINT_COLUMNS) console.log('PINNED ' + JSON.stringify(got));
  expect(got).toEqual(WHOLE_ROW_TABLES);
});

it('F-10: a handle is read by its owner and by org-mates, nobody else', async () => {
  const seen = async (uid: string) =>
    (await me(uid, (q) => q(`select handle from users order by handle`))).rows.map((r: { handle: string }) => r.handle);
  // Ann and Bob share Ann's org; Carol is alone in hers; Dave is in none
  expect(await seen(ANN)).toEqual(['ann', 'bob']);
  expect(await seen(BOB)).toEqual(['ann', 'bob']);
  expect(await seen(CAROL)).toEqual(['carol']);
  expect(await seen(DAVE)).toEqual(['dave']);
  await expect(as('anon', null, (q) => q(`select handle from users`))).rejects.toThrow(/permission denied/);
});

it('F-10: writing a handle is choosing it — tidied, bounded, and only your own', async () => {
  await pool.query(`update users set handle_chosen = false where id = $1`, [CAROL]);
  await expect(me(CAROL, (q) => q(`update users set handle_chosen = true where id = $1`, [CAROL]))).rejects.toThrow(/permission denied/);
  for (const bad of ['x', '   y   ', 'z'.repeat(33)]) {
    await expect(me(CAROL, (q) => q(`update users set handle = $2 where id = $1`, [CAROL, bad]))).rejects.toThrow(/2 to 32 characters/);
  }
  await expect(me(CAROL, (q) => q(`update users set handle = $2 where id = $1`, [CAROL, 'two\u0007bells']))).rejects.toThrow(/plain text/);
  expect((await me(CAROL, (q) => q(`update users set handle = 'Mallory' where id = $1`, [ANN]))).rowCount).toBe(0);
  const r = await me(CAROL, (q) => q(`update users set handle = $2 where id = $1 returning handle, handle_chosen`, [CAROL, '  Ace \n  Pilot ']));
  expect(r.rows).toEqual([{ handle: 'Ace Pilot', handle_chosen: true }]);
  // "keep the one I have" is the same write
  await pool.query(`update users set handle_chosen = false where id = $1`, [CAROL]);
  const kept = await me(CAROL, (q) => q(`update users set handle = handle where id = $1 returning handle, handle_chosen`, [CAROL]));
  expect(kept.rows).toEqual([{ handle: 'Ace Pilot', handle_chosen: true }]);
  await pool.query(`update users set handle = 'carol' where id = $1`, [CAROL]);
});

it('F-10: a share link names no owner until the handle is chosen', async () => {
  const lens = (await pool.query(`insert into lenses (user_id, name, kind) values ($1,'c','materials') returning id`, [CAROL])).rows[0].id;
  await me(CAROL, (q) => q(`insert into lens_shares (lens_id, name, slug, payload) values ($1,'s','audit066carol1','{}'::jsonb)`, [lens]));
  const owner = async () => (await as('anon', null, (q) => q(`select shared_lens('audit066carol1') as r`))).rows[0].r.owner;
  await pool.query(`update users set handle_chosen = false where id = $1`, [CAROL]);
  expect(await owner()).toBeNull();
  await me(CAROL, (q) => q(`update users set handle = 'Carol of Lorville' where id = $1`, [CAROL]));
  expect(await owner()).toBe('Carol of Lorville');
  // the ship door carries the same condition
  const src = (await pool.query(`select prosrc from pg_proc where proname = 'shared_ship'`)).rows[0].prosrc as string;
  expect(src).toContain('case when u.handle_chosen then u.handle end');
  await pool.query(`delete from lenses where id = $1`, [lens]);
  await pool.query(`update users set handle = 'carol' where id = $1`, [CAROL]);
});

it('F-10: a Discord sign-up arrives with its nickname; any other arrives unnamed and is asked', async () => {
  // the hosted trigger, on the stand-in table
  await pool.query(`create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user()`);
  const D = U(41);
  const G = U(42);
  await pool.query(
    `insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
       ($1, '{"provider":"discord"}', '{"custom_claims":{"global_name":"Nightjar"},"full_name":"nightjar_77"}'),
       ($2, '{"provider":"google"}', '{"full_name":"Given Family","name":"Given Family"}')`,
    [D, G],
  );
  const rows = (await pool.query(`select id, handle, handle_chosen from users where id in ($1, $2) order by id`, [D, G])).rows;
  expect(rows).toEqual([
    { id: D, handle: 'Nightjar', handle_chosen: true },
    { id: G, handle: G.slice(0, 8), handle_chosen: false },
  ]);
  await pool.query(`drop trigger on_auth_user_created on auth.users`);
  await pool.query(`delete from users where id in ($1, $2)`, [D, G]);
  await pool.query(`delete from auth.users where id in ($1, $2)`, [D, G]);
});

it('F-18: pool stats have a form — what the web app could not have written is refused', async () => {
  const ok = async (v: unknown) =>
    (await pool.query(`select shared_stats_ok($1::jsonb) as ok`, [JSON.stringify(v)])).rows[0].ok as boolean;
  const line = { name: 'Damage', pct: '+18.8%' };
  for (const good of [
    {},
    { prime: null, lines: [] },
    { prime: line, lines: [line, line] },
    { prime: null, lines: [], set: { name: 'Kit', pieces: [{ item_uuid: 'u-1', quality: 812, stats: { prime: line, lines: [] } }, { item_uuid: 'u-2', quality: null }] } },
  ]) {
    expect(await ok(good), JSON.stringify(good)).toBe(true);
  }
  for (const bad of [
    [],
    'text',
    { lines: 'x' },
    { lines: [{ name: 'Damage' }] },
    { prime: { name: 1, pct: '+1%' } },
    { prime: line, lines: [], extra: true },
    { set: { name: 'Kit' } },
    { set: { name: 'Kit', pieces: [{ quality: 1 }] } },
    { set: { name: 'Kit', pieces: [{ item_uuid: 'u', quality: 'high' }] } },
    // a set inside a piece
    { set: { name: 'Kit', pieces: [{ item_uuid: 'u', stats: { set: { name: 'Inner', pieces: [] } } }] } },
  ]) {
    expect(await ok(bad), JSON.stringify(bad)).toBe(false);
  }
  // signed-in members run it through the constraint; visitors have no use for it
  const exec = (await pool.query(
    `select has_function_privilege('authenticated', 'shared_stats_ok(jsonb, int)', 'execute') as a,
            has_function_privilege('anon', 'shared_stats_ok(jsonb, int)', 'execute') as n`,
  )).rows[0];
  expect(exec).toEqual({ a: true, n: false });
  const c = (await pool.query(`select convalidated from pg_constraint where conname = 'org_contributions_stats_well_formed'`)).rows;
  expect(c).toEqual([{ convalidated: true }]);
});

it('F-07, F-08, F-09: an account with everything deletes whole, and leaves no trail', async () => {
  // Dave: stock, a preset with an open wish on it, a lens with a link,
  // a trade, a connection, and an org that outlives him with an entry
  // he wrote
  await pool.query(
    `insert into holdings (user_id, material_uuid, location_uuid, quality, quantity, unit, recorded_build)
     values ($1,$2,$3,900,5,'scu','T'), ($1,$2,$3,800,2,'scu','T')`,
    [DAVE, MAT, LOC],
  );
  const preset = (await pool.query(`insert into craft_presets (user_id, item_uuid, name) values ($1,$2,'My build') returning id`, [DAVE, BP])).rows[0].id;
  await pool.query(`insert into wishlist_entries (user_id, blueprint_uuid, preset_id, count) values ($1,$2,$3,1)`, [DAVE, BP, preset]);
  const lens = (await pool.query(`insert into lenses (user_id, name, kind) values ($1,'dave','materials') returning id`, [DAVE])).rows[0].id;
  await me(DAVE, (q) => q(`insert into lens_shares (lens_id, name, slug, payload) values ($1,'s','audit066dave01','{}'::jsonb)`, [lens]));
  await pool.query(
    `insert into trades (user_id, direction, facility, location_uuid, traded_at, recorded_build) values ($1,'sell','discord',$2, now(),'t')`,
    [DAVE, LOC],
  );
  await me(DAVE, (q) => q(`select token from mcp_grant_create('dave')`));
  const org = (await me(DAVE, (q) => q(`select (create_org('Dave Co')).id as id`))).rows[0].id;
  await pool.query(`insert into org_members (org_id, user_id) values ($1, $2)`, [org, BOB]);
  const entry = (await me(DAVE, (q) => q(`insert into org_wishlist (org_id, blueprint_uuid) values ($1, $2) returning id`, [org, BP]))).rows[0].id;
  expect(await count(`select count(*)::int n from holding_changes where user_id = $1`, [DAVE])).toBeGreaterThan(0);

  await me(DAVE, (q) => q('select delete_account()'));

  for (const t of ['users', 'auth.users']) {
    expect(await count(`select count(*)::int n from ${t} where id = $1`, [DAVE]), t).toBe(0);
  }
  for (const t of ['holdings', 'holding_changes', 'craft_presets', 'wishlist_entries', 'lenses', 'lens_shares', 'trades', 'mcp_grants', 'org_members']) {
    expect(await count(`select count(*)::int n from ${t} where user_id = $1`, [DAVE]), t).toBe(0);
  }
  // the org lives on under Bob, and keeps the entry without its author
  const kept = (await pool.query(`select w.created_by, m.role from org_wishlist w join org_members m on m.org_id = w.org_id where w.id = $1`, [entry])).rows;
  expect(kept).toEqual([{ created_by: null, role: 'owner' }]);
  await pool.query(`delete from orgs where id = $1`, [org]);
});

it('F-09: nothing in the stock trail belongs to an account that is gone', async () => {
  expect(await count(`select count(*)::int n from holding_changes c where not exists (select 1 from users u where u.id = c.user_id)`)).toBe(0);
});
