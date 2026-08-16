/**
 * One-off (but reusable) prod → dev user-data transfer: copies one
 * user's inventory, presets, and wishlists between Supabase projects
 * so dev mirrors the real dataset for testing.
 *
 * The source is opened for SELECTs only; the target user's rows are
 * wiped and replaced in a single transaction (child rows cascade from
 * their parents). Fleet rides along because holdings.location_uuid may
 * point at a fleet.id — those uuids are preserved verbatim, while
 * bigint identities (presets, holdings, entries) are remapped through
 * RETURNING maps. User tables carry no FKs into the versioned catalog
 * (invariant since 00006), so game data needs no translation. The
 * holdings audit trigger will log the inserts on the target; accepted.
 *
 * Usage (tools container):
 *   docker compose run --rm --no-deps \
 *     -e SOURCE_DATABASE_URL=... -e TARGET_DATABASE_URL=... \
 *     -e TRANSFER_EMAIL=... tools npx tsx scripts/transfer-user-data.mts
 */
import type pg from 'pg';
import { makePool } from '../src/db.ts';

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
const email = process.env.TRANSFER_EMAIL;
if (!sourceUrl || !targetUrl || !email) {
  console.error('[transfer] SOURCE_DATABASE_URL, TARGET_DATABASE_URL and TRANSFER_EMAIL are required');
  process.exit(1);
}
if (sourceUrl === targetUrl) {
  console.error('[transfer] source and target are the same database — refusing');
  process.exit(1);
}

const source = makePool(sourceUrl);
const target = makePool(targetUrl);

async function userIdByEmail(pool: pg.Pool, label: string): Promise<string> {
  const res = await pool.query('select id from auth.users where email = $1', [email]);
  if (res.rowCount !== 1) {
    throw new Error(`[transfer] ${label}: expected exactly one auth user for the given email, found ${res.rowCount}`);
  }
  return res.rows[0].id;
}

const sourceUser = await userIdByEmail(source, 'source');
const targetUser = await userIdByEmail(target, 'target');

const profile = await target.query('select 1 from users where id = $1', [targetUser]);
if (!profile.rowCount) {
  throw new Error('[transfer] target user has no public.users profile — sign in on dev once first');
}

const rows = async (sql: string) => (await source.query(sql, [sourceUser])).rows;
const fleet = await rows('select id, vehicle_uuid, name, recorded_build, created_at from fleet where user_id = $1');
const presets = await rows('select id, item_uuid, name, is_default, mode, updated_at from craft_presets where user_id = $1');
const presetValues = await rows(
  `select v.preset_id, v.ordinal, v.quality, v.quality_max
     from craft_preset_values v join craft_presets p on p.id = v.preset_id
    where p.user_id = $1`,
);
const holdings = await rows(
  `select id, material_uuid, item_uuid, location_uuid, quality, quantity, unit,
          recorded_build, created_at, updated_at
     from holdings where user_id = $1`,
);
const compositions = await rows(
  `select c.holding_id, c.material_uuid, c.quality
     from holding_compositions c join holdings h on h.id = c.holding_id
    where h.user_id = $1`,
);
const entries = await rows(
  `select id, blueprint_uuid, preset_id, count, tier, position, created_at
     from wishlist_entries where user_id = $1`,
);
const offsets = await rows(
  `select o.entry_id, o.subject_uuid, o.priority_offset, o.slot_ordinal
     from wishlist_material_offsets o join wishlist_entries e on e.id = o.entry_id
    where e.user_id = $1`,
);

const client = await target.connect();
try {
  await client.query('begin');
  // children cascade from their parents
  await client.query('delete from wishlist_entries where user_id = $1', [targetUser]);
  await client.query('delete from craft_presets where user_id = $1', [targetUser]);
  await client.query('delete from holdings where user_id = $1', [targetUser]);
  await client.query('delete from fleet where user_id = $1', [targetUser]);

  for (const f of fleet) {
    await client.query(
      `insert into fleet (id, user_id, vehicle_uuid, name, recorded_build, created_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [f.id, targetUser, f.vehicle_uuid, f.name, f.recorded_build, f.created_at],
    );
  }

  const presetMap = new Map<string, number>();
  for (const p of presets) {
    const ins = await client.query(
      `insert into craft_presets (user_id, item_uuid, name, is_default, mode, updated_at)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [targetUser, p.item_uuid, p.name, p.is_default, p.mode, p.updated_at],
    );
    presetMap.set(String(p.id), ins.rows[0].id);
  }
  for (const v of presetValues) {
    await client.query(
      `insert into craft_preset_values (preset_id, ordinal, quality, quality_max)
       values ($1, $2, $3, $4)`,
      [presetMap.get(String(v.preset_id)), v.ordinal, v.quality, v.quality_max],
    );
  }

  const holdingMap = new Map<string, number>();
  for (const h of holdings) {
    const ins = await client.query(
      `insert into holdings (user_id, material_uuid, item_uuid, location_uuid, quality,
                             quantity, unit, recorded_build, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [targetUser, h.material_uuid, h.item_uuid, h.location_uuid, h.quality,
        h.quantity, h.unit, h.recorded_build, h.created_at, h.updated_at],
    );
    holdingMap.set(String(h.id), ins.rows[0].id);
  }
  for (const c of compositions) {
    await client.query(
      `insert into holding_compositions (holding_id, material_uuid, quality)
       values ($1, $2, $3)`,
      [holdingMap.get(String(c.holding_id)), c.material_uuid, c.quality],
    );
  }

  const entryMap = new Map<string, number>();
  for (const e of entries) {
    const ins = await client.query(
      `insert into wishlist_entries (user_id, blueprint_uuid, preset_id, count, tier, position, created_at)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [targetUser, e.blueprint_uuid,
        e.preset_id === null ? null : presetMap.get(String(e.preset_id)),
        e.count, e.tier, e.position, e.created_at],
    );
    entryMap.set(String(e.id), ins.rows[0].id);
  }
  for (const o of offsets) {
    await client.query(
      `insert into wishlist_material_offsets (entry_id, subject_uuid, priority_offset, slot_ordinal)
       values ($1, $2, $3, $4)`,
      [entryMap.get(String(o.entry_id)), o.subject_uuid, o.priority_offset, o.slot_ordinal],
    );
  }

  await client.query('commit');
} catch (e) {
  await client.query('rollback');
  throw e;
} finally {
  client.release();
}

console.log('[transfer] copied rows per table:');
console.log(`  fleet                     ${fleet.length}`);
console.log(`  craft_presets             ${presets.length}`);
console.log(`  craft_preset_values       ${presetValues.length}`);
console.log(`  holdings                  ${holdings.length}`);
console.log(`  holding_compositions      ${compositions.length}`);
console.log(`  wishlist_entries          ${entries.length}`);
console.log(`  wishlist_material_offsets ${offsets.length}`);

await source.end();
await target.end();
