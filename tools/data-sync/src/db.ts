/**
 * Postgres writer. Snapshots are written whole in one transaction; the
 * game_versions.status flip to 'complete' is the last statement, so
 * readers never observe a partial version. Re-running a build that is
 * already complete is a no-op. The diff against the previous complete
 * build of the same channel becomes sync_changes rows.
 */
import pg from 'pg';
import { existsSync, readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractItemPorts,
  normalize,
  type BlueprintRow,
  type EdgeRow,
  type ItemRow,
  type LocationRow,
  type MaterialRow,
  type Snapshot,
  type VehiclePortRow,
  type VehicleStatRow,
} from './normalize.ts';
import { applyCrafting, type ApplyCraftingResult } from './crafting.ts';
import { ROW_SOURCE, type CraftingData } from './sources/craftingSource.ts';
import type { ItemDetail } from './source.ts';

export type Channel = 'LIVE' | 'PTU' | 'EPTU' | 'TECH-PREVIEW';
export type Trigger = 'manual' | 'schedule';

export interface ChangeEntry {
  record_type: 'material' | 'item' | 'blueprint' | 'location' | 'vehicle';
  record_uuid: string;
  change: 'added' | 'changed' | 'removed';
}

export interface SyncResult {
  status: 'noop' | 'completed';
  gameVersionId: number;
  runId: number;
  changes: ChangeEntry[];
}

/**
 * Supabase's public root ("Supabase Root 2021 CA", the dashboard's
 * prod-ca-2021.crt; sha256 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:
 * 00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA, valid to
 * 2031-04-26), checked in next to package.json. The pooler leaf is
 * issued for *.pooler.supabase.com / .co, so hostname verification
 * passes for the pooler URLs CI uses.
 */
const BUNDLED_CA = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase-ca.crt');
let warnedUnverified = false;

export type SslOptions =
  | { ca: string; rejectUnauthorized: true }
  | { rejectUnauthorized: false }
  | undefined;

/**
 * TLS for the connection: hosted Supabase requires it and its chain
 * isn't in Node's trust store, so a CA must be supplied for full
 * verification — DATABASE_CA (PEM text), else PGSSLROOTCERT (path),
 * else the bundled supabase-ca.crt. With none available the old
 * unverified mode remains, announced once. Local containers (compose
 * network) stay non-TLS.
 */
export function sslOptionsFor(
  databaseUrl: string,
  env: NodeJS.ProcessEnv = process.env,
  bundledCa = BUNDLED_CA,
): SslOptions {
  if (!/\.supabase\.com?(?=[:/]|$)/.test(databaseUrl)) return undefined;
  const ca =
    (env.DATABASE_CA?.trim() ? env.DATABASE_CA : '') ||
    (env.PGSSLROOTCERT
      ? readFileSync(env.PGSSLROOTCERT, 'utf8')
      : existsSync(bundledCa)
        ? readFileSync(bundledCa, 'utf8')
        : '');
  if (ca) return { ca, rejectUnauthorized: true };
  if (!warnedUnverified) {
    warnedUnverified = true;
    console.warn(
      'db: no CA for hosted Supabase (DATABASE_CA / PGSSLROOTCERT / supabase-ca.crt) — TLS is UNVERIFIED',
    );
  }
  return { rejectUnauthorized: false };
}

export function makePool(databaseUrl = process.env.DATABASE_URL): pg.Pool {
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  return new pg.Pool({ connectionString: databaseUrl, ssl: sslOptionsFor(databaseUrl) });
}

/** Test/local bootstrap: apply supabase/migrations/*.sql in order. */
export async function applyMigrations(pool: pg.Pool, migrationsDir: string): Promise<void> {
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      'create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    // RLS on, zero policies: PostgREST clients see nothing; the runner
    // is the table owner and bypasses RLS (Supabase linter 0013)
    await client.query('alter table _migrations enable row level security');
    for (const file of files) {
      const seen = await client.query('select 1 from _migrations where name = $1', [file]);
      if (seen.rowCount) continue;
      await client.query(await readFile(join(migrationsDir, file), 'utf8'));
      await client.query('insert into _migrations (name) values ($1)', [file]);
    }
    await client.query('commit');
    // PostgREST caches the schema; without this a new table is
    // "not found in the schema cache" until its periodic reload
    // (hosted Supabase listens on this channel; local PostgREST too)
    await client.query("notify pgrst, 'reload schema'");
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

async function insertRows(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  rows: unknown[][],
): Promise<void> {
  const CHUNK = 500;
  for (let at = 0; at < rows.length; at += CHUNK) {
    const chunk = rows.slice(at, at + CHUNK);
    const params: unknown[] = [];
    const tuples = chunk
      .map(
        (row) =>
          `(${row.map((v) => `$${params.push(v)}`).join(',')})`,
      )
      .join(',');
    await client.query(
      `insert into ${table} (${columns.join(',')}) values ${tuples}`,
      params,
    );
  }
}

// Field separator inside fingerprint strings — a control char (SOH) that
// never occurs in the data, so adjacent fields can't blur together.
const FP_SEP = String.fromCharCode(1);

interface Fingerprints {
  material: Map<string, string>;
  item: Map<string, string>;
  blueprint: Map<string, string>;
  location: Map<string, string>;
  vehicle: Map<string, string>;
}

function locationFp(l: LocationRow): string {
  return [
    l.name, l.slug, l.classification, l.designation, l.system,
    l.parent_uuid, l.has_resources, l.has_storage,
    l.amenities.join('|'), l.image_url,
  ].join(FP_SEP);
}

function edgeSig(edges: EdgeRow[]): Map<string, string> {
  const by = new Map<string, string[]>();
  for (const e of edges) {
    const list = by.get(e.blueprint_uuid) ?? [];
    list.push(`${e.kind}:${e.material_uuid ?? e.item_uuid}:${e.quantity}:${e.unit}`);
    by.set(e.blueprint_uuid, list);
  }
  return new Map([...by].map(([k, v]) => [k, v.sort().join('|')]));
}

function tierSig(
  rows: { material_uuid: string; tier_index: number; quality_value: number; kind: string }[],
) {
  const by = new Map<string, string[]>();
  for (const t of rows) {
    const list = by.get(t.material_uuid) ?? [];
    list.push(`${t.kind}:${t.tier_index}:${t.quality_value}`);
    by.set(t.material_uuid, list);
  }
  return new Map([...by].map(([k, v]) => [k, v.sort().join('|')]));
}

function portSig(rows: VehiclePortRow[]): Map<string, string> {
  const by = new Map<string, string[]>();
  for (const p of rows) {
    const list = by.get(p.vehicle_uuid) ?? [];
    list.push(
      `${p.ordinal}:${p.name}:${p.port_type}:${p.sub_type}:${p.size_min}:${p.size_max}:${p.editable}:${p.equipped_item_uuid}:${p.equipped_item_name}`,
    );
    by.set(p.vehicle_uuid, list);
  }
  return new Map([...by].map(([k, v]) => [k, v.sort().join('|')]));
}

function vehicleStatSig(rows: VehicleStatRow[]): Map<string, string> {
  const by = new Map<string, string[]>();
  for (const r of rows) {
    const list = by.get(r.vehicle_uuid) ?? [];
    list.push(`${r.grp}.${r.key}:${r.num ?? r.text}`);
    by.set(r.vehicle_uuid, list);
  }
  return new Map([...by].map(([k, v]) => [k, v.sort().join('|')]));
}

function vehicleFp(
  v: {
    uuid: string; name: string; slug: string | null; class_name: string | null;
    manufacturer_name: string | null; manufacturer_code: string | null;
    role: string | null; career: string | null; size_label: string | null;
    size_class: number | null; production_status: string | null;
    is_spaceship: boolean; cargo_capacity: number | null;
    personal_inventory_scu: number | null; crew_min: number | null;
    crew_max: number | null; health: number | null; shield_hp: number | null;
    speed_scm: number | null; speed_max: number | null; mass: number | null;
    insurance_claim_time: number | null; insurance_expedite_time: number | null;
    insurance_expedite_cost: number | null; msrp: number | null;
    image_url: string | null;
  },
  ports: string,
  stats: string,
): string {
  return [
    v.name, v.slug, v.class_name, v.manufacturer_name, v.manufacturer_code,
    v.role, v.career, v.size_label, v.size_class, v.production_status,
    v.is_spaceship, v.cargo_capacity, v.personal_inventory_scu,
    v.crew_min, v.crew_max, v.health, v.shield_hp, v.speed_scm, v.speed_max,
    v.mass, v.insurance_claim_time, v.insurance_expedite_time,
    v.insurance_expedite_cost, v.msrp, v.image_url, ports, stats,
  ].join(FP_SEP);
}

function snapshotFingerprints(s: Snapshot): Fingerprints {
  const ing = edgeSig(s.ingredients);
  const dis = edgeSig(s.dismantles);
  const tiers = tierSig(s.qualityTiers);
  const vports = portSig(s.vehiclePorts);
  const vstats = vehicleStatSig(s.vehicleStats);
  return {
    material: new Map(
      [...s.materials.values()].map((m) => [
        m.uuid,
        [m.name, m.kind, m.unit, m.tier, m.category, m.refines_to_uuid, m.has_ship_mineables, m.has_ground_vehicle_mineables, m.has_harvestables, m.has_fps_mineables, m.density_g_per_cc, m.instability, m.resistance, m.volatility, m.volatility_health_decay, m.signature, m.image_url, tiers.get(m.uuid) ?? ''].join(FP_SEP),
      ]),
    ),
    item: new Map(
      [...s.items.values()].map((i) => [
        i.uuid,
        [i.name, i.class, i.type, i.sub_type, i.grade, i.rarity, i.commodity_uuid, i.size, i.classifier, i.type_label, i.sub_type_label, i.image_url, i.image_width, i.image_height, i.image_mime].join(FP_SEP),
      ]),
    ),
    location: new Map(s.locations.map((l) => [l.uuid, locationFp(l)])),
    vehicle: new Map(
      s.vehicles.map((v) => [
        v.uuid,
        vehicleFp(v, vports.get(v.uuid) ?? '', vstats.get(v.uuid) ?? ''),
      ]),
    ),
    blueprint: new Map(
      s.blueprints.map((b) => [
        b.uuid,
        [
          b.key,
          b.output_item_uuid,
          b.craft_time_seconds,
          b.is_available_by_default,
          b.unlocking_missions_count,
          b.fab_type,
          b.fab_subtype,
          ing.get(b.uuid) ?? '',
          dis.get(b.uuid) ?? '',
        ].join(FP_SEP),
      ]),
    ),
  };
}

async function dbFingerprints(client: pg.PoolClient, versionId: number): Promise<Fingerprints> {
  const mats = await client.query(
    'select uuid, name, kind, unit, tier, category, refines_to_uuid, has_ship_mineables, has_ground_vehicle_mineables, has_harvestables, has_fps_mineables, density_g_per_cc, instability, resistance, volatility, volatility_health_decay, signature, image_url from materials where game_version_id = $1',
    [versionId],
  );
  const items = await client.query(
    'select uuid, name, class, type, sub_type, grade, rarity, commodity_uuid, size, classifier, type_label, sub_type_label, image_url, image_width, image_height, image_mime from items where game_version_id = $1',
    [versionId],
  );
  const bps = await client.query(
    `select b.uuid, b.key, b.output_item_uuid, b.craft_time_seconds,
            b.is_available_by_default, b.unlocking_missions_count,
            b.fab_type, b.fab_subtype
       from blueprints b where b.game_version_id = $1`,
    [versionId],
  );
  const edges = async (table: string) =>
    (
      await client.query(
        `select blueprint_uuid, kind, material_uuid, item_uuid, quantity, unit
           from ${table} where game_version_id = $1`,
        [versionId],
      )
    ).rows.map((r) => ({
      blueprint_uuid: r.blueprint_uuid,
      ordinal: 0,
      kind: r.kind,
      material_uuid: r.material_uuid,
      item_uuid: r.item_uuid,
      quantity: Number(r.quantity),
      unit: r.unit,
    })) as EdgeRow[];
  const ing = edgeSig(await edges('blueprint_ingredients'));
  const dis = edgeSig(await edges('blueprint_dismantle_returns'));
  const locs = await client.query(
    `select uuid, name, slug, classification, designation, system, parent_uuid,
            has_resources, has_storage, image_url
       from locations where game_version_id = $1`,
    [versionId],
  );
  const amenityRows = await client.query(
    `select location_uuid, name from location_amenities where game_version_id = $1`,
    [versionId],
  );
  const amenitiesByLoc = new Map<string, string[]>();
  for (const r of amenityRows.rows) {
    const list = amenitiesByLoc.get(r.location_uuid) ?? [];
    list.push(r.name);
    amenitiesByLoc.set(r.location_uuid, list);
  }
  const tierRows = await client.query(
    `select material_uuid, tier_index, quality_value, kind
       from material_quality_tiers where game_version_id = $1`,
    [versionId],
  );
  const tiers = tierSig(tierRows.rows);
  const vehicles = await client.query(
    `select uuid, name, slug, class_name, manufacturer_name, manufacturer_code,
            role, career, size_label, size_class, production_status, is_spaceship,
            cargo_capacity, personal_inventory_scu, crew_min, crew_max, health,
            shield_hp, speed_scm, speed_max, mass, insurance_claim_time,
            insurance_expedite_time, insurance_expedite_cost, msrp, image_url
       from vehicles where game_version_id = $1`,
    [versionId],
  );
  const vportRows = await client.query(
    `select vehicle_uuid, ordinal, parent_ordinal, depth, name, port_type, sub_type, size_min, size_max,
            editable, equipped_item_uuid, equipped_item_name
       from vehicle_ports where game_version_id = $1`,
    [versionId],
  );
  const vstatRows = await client.query(
    `select vehicle_uuid, grp, key, value_num, value_text
       from vehicle_stats where game_version_id = $1`,
    [versionId],
  );
  const vports = portSig(vportRows.rows as VehiclePortRow[]);
  const vstats = vehicleStatSig(
    vstatRows.rows.map((r) => ({
      vehicle_uuid: r.vehicle_uuid,
      grp: r.grp,
      key: r.key,
      num: r.value_num,
      text: r.value_text,
    })),
  );
  return {
    material: new Map(
      mats.rows.map((m) => [
        m.uuid,
        [m.name, m.kind, m.unit, m.tier, m.category, m.refines_to_uuid, m.has_ship_mineables, m.has_ground_vehicle_mineables, m.has_harvestables, m.has_fps_mineables, m.density_g_per_cc, m.instability, m.resistance, m.volatility, m.volatility_health_decay, m.signature, m.image_url, tiers.get(m.uuid) ?? ''].join(FP_SEP),
      ]),
    ),
    item: new Map(
      items.rows.map((i) => [
        i.uuid,
        [i.name, i.class, i.type, i.sub_type, i.grade, i.rarity, i.commodity_uuid, i.size, i.classifier, i.type_label, i.sub_type_label, i.image_url, i.image_width, i.image_height, i.image_mime].join(FP_SEP),
      ]),
    ),
    location: new Map(
      locs.rows.map((l) => [
        l.uuid,
        locationFp({
          ...l,
          amenities: (amenitiesByLoc.get(l.uuid) ?? []).sort(),
        } as LocationRow),
      ]),
    ),
    vehicle: new Map(
      vehicles.rows.map((v) => [
        v.uuid,
        vehicleFp(v, vports.get(v.uuid) ?? '', vstats.get(v.uuid) ?? ''),
      ]),
    ),
    blueprint: new Map(
      bps.rows.map((b) => [
        b.uuid,
        [
          b.key,
          b.output_item_uuid,
          b.craft_time_seconds,
          b.is_available_by_default,
          b.unlocking_missions_count,
          b.fab_type,
          b.fab_subtype,
          ing.get(b.uuid) ?? '',
          dis.get(b.uuid) ?? '',
        ].join(FP_SEP),
      ]),
    ),
  };
}

function diff(prev: Fingerprints, next: Fingerprints): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  for (const type of ['material', 'item', 'blueprint', 'location', 'vehicle'] as const) {
    const a = prev[type];
    const b = next[type];
    for (const [uuid, fp] of b) {
      if (!a.has(uuid)) out.push({ record_type: type, record_uuid: uuid, change: 'added' });
      else if (a.get(uuid) !== fp)
        out.push({ record_type: type, record_uuid: uuid, change: 'changed' });
    }
    for (const uuid of a.keys()) {
      if (!b.has(uuid)) out.push({ record_type: type, record_uuid: uuid, change: 'removed' });
    }
  }
  return out;
}

/**
 * Early no-op: the build id is known ~20s into a run (the blueprint
 * pull), while enrichment burns ~17 minutes of throttled detail
 * fetches. A LIVE build changes a few times a month, so the 6-hourly
 * schedule would otherwise spend ~1,400 CI minutes/month discovering
 * there is nothing to write. Records the same sync_runs 'noop' row the
 * late check in writeSnapshot does (which stays as the race net).
 * Returns the existing version id, or null when a sync is due.
 */
export async function noopIfComplete(
  pool: pg.Pool,
  channel: Channel,
  build: string,
  trigger: Trigger,
): Promise<number | null> {
  const existing = await pool.query(
    `select id from game_versions where channel = $1 and build = $2 and status = 'complete'`,
    [channel, build],
  );
  if (!existing.rows[0]) return null;
  const id: number = existing.rows[0].id;
  await pool.query(
    `insert into sync_runs (trigger, status, finished_at, game_version_id)
     values ($1, 'noop', now(), $2)`,
    [trigger, id],
  );
  return id;
}

/**
 * The crafting tables for one version, from the scmdb source (004).
 * Shared by the full snapshot write and by the in-place crafting
 * refresh (the dumps 403 datacenter ranges, so CI carries the previous
 * build's crafting forward and a home-side job replaces it).
 */
export async function writeCraftingTables(
  client: pg.PoolClient,
  versionId: number,
  snapshot: Snapshot,
): Promise<void> {
  await writeSlotTables(client, versionId, snapshot);
  await writeCraftingMeta(client, versionId, snapshot);
  await writeDismantleBlacklist(client, versionId, snapshot);
  await writeRewardPools(client, versionId, snapshot);
}

const EDGE_COLS = ['game_version_id', 'blueprint_uuid', 'ordinal', 'kind', 'material_uuid', 'item_uuid', 'quantity', 'unit'];
const BLUEPRINT_COLS = ['game_version_id', 'uuid', 'key', 'output_item_uuid', 'craft_time_seconds', 'is_available_by_default', 'unlocking_missions_count', 'fab_type', 'fab_subtype', 'source_state', 'incomplete', 'source', 'fetched_at'];
const blueprintVals = (versionId: number, b: BlueprintRow, source: string, fetchedAt: Date) => [
  versionId, b.uuid, b.key, b.output_item_uuid, b.craft_time_seconds,
  b.is_available_by_default, b.unlocking_missions_count, b.fab_type, b.fab_subtype,
  // before any crafting source spoke, the wiki's flags are all there is
  b.source_state ?? (b.is_available_by_default || b.unlocking_missions_count > 0 ? 'now' : 'none'),
  b.incomplete ?? false, b.source ?? source, fetchedAt,
];

/** Where each blueprint comes from (073). */
async function writeRewardPools(client: pg.PoolClient, versionId: number, snapshot: Snapshot): Promise<void> {
  await insertRows(
    client,
    'blueprint_reward_pools',
    ['game_version_id', 'blueprint_uuid', 'pool_name', 'pool_source', 'current'],
    snapshot.rewardPools.map((r) => [versionId, r.blueprint_uuid, r.pool_name, r.pool_source, r.current]),
  );
}

async function writeCraftingMeta(client: pg.PoolClient, versionId: number, snapshot: Snapshot): Promise<void> {
  const m = snapshot.craftingMeta;
  if (!m) return;
  await insertRows(
    client,
    'crafting_meta',
    ['game_version_id', 'scmdb_version', 'dismantle_efficiency', 'dismantle_time_seconds', 'crafting_build', 'crafting_source', 'refreshed_at'],
    [[versionId, m.scmdb_version, m.dismantle_efficiency, m.dismantle_time_seconds, m.crafting_build ?? m.scmdb_version, m.crafting_source ?? (m.scmdb_version ? 'scmdb' : null), new Date()]],
  );
}

async function writeDismantleBlacklist(client: pg.PoolClient, versionId: number, snapshot: Snapshot): Promise<void> {
  await insertRows(
    client,
    'dismantle_blacklist',
    ['game_version_id', 'material_uuid'],
    snapshot.dismantleBlacklist.map((uuid) => [versionId, uuid]),
  );
}

/** Slots, options, curves, the property vocabulary and product stats. */
async function writeSlotTables(
  client: pg.PoolClient,
  versionId: number,
  snapshot: Snapshot,
): Promise<void> {
  await insertRows(
    client,
    'crafting_properties',
    ['game_version_id', 'key', 'name', 'unit', 'category'],
    snapshot.craftingProperties.map((p) => [versionId, p.key, p.name, p.unit, p.category]),
  );
  await insertRows(
    client,
    'blueprint_slots',
    ['game_version_id', 'blueprint_uuid', 'ordinal', 'name'],
    snapshot.blueprintSlots.map((s) => [versionId, s.blueprint_uuid, s.ordinal, s.name]),
  );
  await insertRows(
    client,
    'blueprint_slot_options',
    ['game_version_id', 'blueprint_uuid', 'slot_ordinal', 'ordinal', 'kind', 'material_uuid', 'item_uuid', 'quantity', 'min_quality'],
    snapshot.slotOptions.map((o) => [
      versionId, o.blueprint_uuid, o.slot_ordinal, o.ordinal, o.kind,
      o.material_uuid, o.item_uuid, o.quantity, o.min_quality,
    ]),
  );
  await insertRows(
    client,
    'blueprint_slot_modifiers',
    ['game_version_id', 'blueprint_uuid', 'slot_ordinal', 'ordinal', 'property_key', 'start_quality', 'end_quality', 'modifier_at_start', 'modifier_at_end'],
    snapshot.slotModifiers.map((m) => [
      versionId, m.blueprint_uuid, m.slot_ordinal, m.ordinal, m.property_key,
      m.start_quality, m.end_quality, m.modifier_at_start, m.modifier_at_end,
    ]),
  );
  await insertRows(
    client,
    'item_stats',
    ['game_version_id', 'item_uuid', 'grp', 'key', 'value_num', 'value_text'],
    snapshot.itemStats.map((s) => [versionId, s.item_uuid, s.grp, s.key, s.num, s.text]),
  );
}

export async function writeSnapshot(
  pool: pg.Pool,
  snapshot: Snapshot,
  channel: Channel,
  trigger: Trigger,
  source = 'sc-wiki-api',
  force = false,
  carryForwardCraftingFrom: number | null = null,
): Promise<SyncResult> {
  const client = await pool.connect();
  const fetchedAt = new Date();
  try {
    await client.query('begin');
    const run = await client.query(
      `insert into sync_runs (trigger, status) values ($1, 'running') returning id`,
      [trigger],
    );
    const runId: number = run.rows[0].id;

    const existing = await client.query(
      'select id, status from game_versions where channel = $1 and build = $2',
      [channel, snapshot.build],
    );
    if (existing.rows[0]?.status === 'complete' && !force) {
      await client.query(
        `update sync_runs set status = 'noop', finished_at = now(), game_version_id = $2 where id = $1`,
        [runId, existing.rows[0].id],
      );
      await client.query('commit');
      return { status: 'noop', gameVersionId: existing.rows[0].id, runId, changes: [] };
    }
    // A stale 'syncing' version (crashed run) — or any version under
    // --force — is replaced wholesale.
    if (existing.rows[0]) {
      await client.query('delete from game_versions where id = $1', [existing.rows[0].id]);
    }

    const version = await client.query(
      `insert into game_versions (channel, build, status) values ($1, $2, 'syncing') returning id`,
      [channel, snapshot.build],
    );
    const versionId: number = version.rows[0].id;

    await insertRows(
      client,
      'materials',
      ['game_version_id', 'uuid', 'name', 'kind', 'unit', 'tier', 'category', 'refines_to_uuid', 'has_ship_mineables', 'has_ground_vehicle_mineables', 'has_harvestables', 'has_fps_mineables', 'density_g_per_cc', 'instability', 'resistance', 'volatility', 'volatility_health_decay', 'signature', 'image_url', 'source', 'fetched_at'],
      [...snapshot.materials.values()].map((m) => [
        versionId, m.uuid, m.name, m.kind, m.unit, m.tier, m.category, m.refines_to_uuid, m.has_ship_mineables, m.has_ground_vehicle_mineables, m.has_harvestables, m.has_fps_mineables, m.density_g_per_cc, m.instability, m.resistance, m.volatility, m.volatility_health_decay, m.signature, m.image_url, source, fetchedAt,
      ]),
    );
    await insertRows(
      client,
      'items',
      ['game_version_id', 'uuid', 'name', 'class', 'type', 'sub_type', 'grade', 'rarity', 'commodity_uuid', 'size', 'classifier', 'type_label', 'sub_type_label', 'image_url', 'image_width', 'image_height', 'image_mime', 'source', 'fetched_at'],
      [...snapshot.items.values()].map((i) => [
        versionId, i.uuid, i.name, i.class, i.type, i.sub_type, i.grade, i.rarity, i.commodity_uuid, i.size, i.classifier, i.type_label, i.sub_type_label, i.image_url, i.image_width, i.image_height, i.image_mime, i.source ?? source, fetchedAt,
      ]),
    );
    await insertRows(
      client,
      'blueprints',
      BLUEPRINT_COLS,
      snapshot.blueprints.map((b) => blueprintVals(versionId, b, source, fetchedAt)),
    );
    const edgeCols = EDGE_COLS;
    const edgeVals = (e: EdgeRow) => [
      versionId, e.blueprint_uuid, e.ordinal, e.kind, e.material_uuid, e.item_uuid, e.quantity, e.unit,
    ];
    await insertRows(client, 'blueprint_ingredients', edgeCols, snapshot.ingredients.map(edgeVals));
    await insertRows(client, 'blueprint_dismantle_returns', edgeCols, snapshot.dismantles.map(edgeVals));
    await insertRows(
      client,
      'material_quality_tiers',
      ['game_version_id', 'material_uuid', 'tier_index', 'quality_value', 'bracket_min', 'bracket_max', 'kind'],
      snapshot.qualityTiers
        .filter((t) => snapshot.materials.has(t.material_uuid))
        .map((t) => [
          versionId, t.material_uuid, t.tier_index, t.quality_value, t.bracket_min, t.bracket_max, t.kind,
        ]),
    );
    await insertRows(
      client,
      'locations',
      ['game_version_id', 'uuid', 'name', 'slug', 'classification', 'designation', 'system', 'parent_uuid', 'parent_name', 'has_resources', 'has_storage', 'image_url', 'source', 'fetched_at'],
      snapshot.locations.map((l) => [
        versionId, l.uuid, l.name, l.slug, l.classification, l.designation, l.system,
        l.parent_uuid, l.parent_name, l.has_resources, l.has_storage, l.image_url, source, fetchedAt,
      ]),
    );
    await insertRows(
      client,
      'location_amenities',
      ['game_version_id', 'location_uuid', 'name'],
      snapshot.locations.flatMap((l) =>
        l.amenities.map((name) => [versionId, l.uuid, name]),
      ),
    );

    // Vehicles (013) — catalog + banked ports + flattened stats
    await insertRows(
      client,
      'vehicles',
      ['game_version_id', 'uuid', 'name', 'slug', 'class_name', 'manufacturer_name', 'manufacturer_code', 'role', 'career', 'size_label', 'size_class', 'production_status', 'is_spaceship', 'cargo_capacity', 'personal_inventory_scu', 'crew_min', 'crew_max', 'health', 'shield_hp', 'speed_scm', 'speed_max', 'mass', 'insurance_claim_time', 'insurance_expedite_time', 'insurance_expedite_cost', 'msrp', 'image_url', 'source', 'fetched_at'],
      snapshot.vehicles.map((v) => [
        versionId, v.uuid, v.name, v.slug, v.class_name, v.manufacturer_name,
        v.manufacturer_code, v.role, v.career, v.size_label, v.size_class,
        v.production_status, v.is_spaceship, v.cargo_capacity,
        v.personal_inventory_scu, v.crew_min, v.crew_max, v.health, v.shield_hp,
        v.speed_scm, v.speed_max, v.mass, v.insurance_claim_time,
        v.insurance_expedite_time, v.insurance_expedite_cost, v.msrp,
        v.image_url, source, fetchedAt,
      ]),
    );
    await insertRows(
      client,
      'vehicle_ports',
      ['game_version_id', 'vehicle_uuid', 'ordinal', 'parent_ordinal', 'depth', 'name', 'port_type', 'sub_type', 'size_min', 'size_max', 'editable', 'equipped_item_uuid', 'equipped_item_name'],
      snapshot.vehiclePorts.map((p) => [
        versionId, p.vehicle_uuid, p.ordinal, p.parent_ordinal, p.depth, p.name, p.port_type, p.sub_type,
        p.size_min, p.size_max, p.editable, p.equipped_item_uuid, p.equipped_item_name,
      ]),
    );
    await insertRows(
      client,
      'item_ports',
      ['game_version_id', 'item_uuid', 'ordinal', 'name', 'port_type', 'sub_type', 'size_min', 'size_max', 'editable'],
      snapshot.itemPorts
        .filter((p) => snapshot.items.has(p.item_uuid))
        .map((p) => [
          versionId, p.item_uuid, p.ordinal, p.name, p.port_type, p.sub_type, p.size_min, p.size_max, p.editable,
        ]),
    );
    await insertRows(
      client,
      'vehicle_stats',
      ['game_version_id', 'vehicle_uuid', 'grp', 'key', 'value_num', 'value_text'],
      snapshot.vehicleStats.map((r) => [versionId, r.vehicle_uuid, r.grp, r.key, r.num, r.text]),
    );

    // Mining data (003) — after materials & locations (FK targets)
    await insertRows(
      client,
      'material_location_odds',
      ['game_version_id', 'material_uuid', 'location_uuid', 'group_probability', 'relative_probability', 'quality_min', 'quality_max'],
      snapshot.odds.map((o) => [
        versionId, o.material_uuid, o.location_uuid, o.group_probability,
        o.relative_probability, o.quality_min, o.quality_max,
      ]),
    );
    await insertRows(
      client,
      'deposits',
      ['game_version_id', 'key', 'label', 'signature', 'cluster_min_size', 'cluster_max_size', 'cluster_min_proximity', 'cluster_max_proximity', 'cluster_probability'],
      snapshot.deposits.map((d) => [
        versionId, d.key, d.label, d.signature, d.cluster_min_size, d.cluster_max_size,
        d.cluster_min_proximity, d.cluster_max_proximity, d.cluster_probability,
      ]),
    );
    await insertRows(
      client,
      'deposit_materials',
      ['game_version_id', 'deposit_key', 'ordinal', 'material_uuid', 'quality_min', 'quality_max', 'quality_mean', 'quality_stddev', 'min_percentage', 'max_percentage', 'instability', 'resistance'],
      snapshot.depositMaterials.map((m) => [
        versionId, m.deposit_key, m.ordinal, m.material_uuid, m.quality_min, m.quality_max,
        m.quality_mean, m.quality_stddev, m.min_percentage, m.max_percentage,
        m.instability, m.resistance,
      ]),
    );
    await insertRows(
      client,
      'deposit_locations',
      ['game_version_id', 'deposit_key', 'location_uuid'],
      snapshot.depositLocations.map((d) => [versionId, d.deposit_key, d.location_uuid]),
    );

    await writeCraftingTables(client, versionId, snapshot);

    // scmdb was unreachable: clone the previous version's crafting
    // tables, filtered to blueprints/items/materials that still exist
    // in THIS snapshot (the FKs are composite per-version). Stale
    // beats gutted; crafting_meta keeps the old scmdb_version as
    // provenance of what the carried data was built from.
    if (carryForwardCraftingFrom !== null) {
      const copies: Array<[table: string, cols: string, keep: string]> = [
        ['crafting_properties', 'key, name, unit, category', 'true'],
        ['blueprint_slots', 'blueprint_uuid, ordinal, name',
         'exists (select 1 from blueprints b where b.game_version_id = $1 and b.uuid = t.blueprint_uuid)'],
        ['blueprint_slot_options',
         'blueprint_uuid, slot_ordinal, ordinal, kind, material_uuid, item_uuid, quantity, min_quality',
         'exists (select 1 from blueprints b where b.game_version_id = $1 and b.uuid = t.blueprint_uuid)'],
        ['blueprint_slot_modifiers',
         'blueprint_uuid, slot_ordinal, ordinal, property_key, start_quality, end_quality, modifier_at_start, modifier_at_end',
         'exists (select 1 from blueprints b where b.game_version_id = $1 and b.uuid = t.blueprint_uuid)'],
        ['crafting_meta', 'scmdb_version, dismantle_efficiency, dismantle_time_seconds, crafting_build, crafting_source, refreshed_at', 'true'],
        ['blueprint_reward_pools', 'blueprint_uuid, pool_name, pool_source, current',
         'exists (select 1 from blueprints b where b.game_version_id = $1 and b.uuid = t.blueprint_uuid)'],
        ['dismantle_blacklist', 'material_uuid',
         'exists (select 1 from materials m where m.game_version_id = $1 and m.uuid = t.material_uuid)'],
        ['item_stats', 'item_uuid, grp, key, value_num, value_text',
         'exists (select 1 from items i where i.game_version_id = $1 and i.uuid = t.item_uuid)'],
      ];
      for (const [table, cols, keep] of copies) {
        const res = await client.query(
          `insert into ${table} (game_version_id, ${cols})
             select $1, ${cols} from ${table} t
            where t.game_version_id = $2 and ${keep}`,
          [versionId, carryForwardCraftingFrom],
        );
        console.log(`[sync] carried forward ${table}: ${res.rowCount} rows`);
      }
      // fab_type / fab_subtype live ON blueprints (wiki rows, scmdb
      // columns) — the table copies above cannot bring them along
      const fab = await client.query(
        `update blueprints b set fab_type = p.fab_type, fab_subtype = p.fab_subtype
           from blueprints p
          where b.game_version_id = $1 and p.game_version_id = $2 and p.uuid = b.uuid
            and (p.fab_type is not null or p.fab_subtype is not null)`,
        [versionId, carryForwardCraftingFrom],
      );
      console.log(`[sync] carried forward blueprint fab types: ${fab.rowCount} rows`);
      // where a blueprint comes from was the crafting source's word too;
      // the wiki's flags of THIS build can still lift one to "now"
      await client.query(
        `update blueprints b
            set source_state = case when b.source_state = 'now' then 'now' else p.source_state end,
                incomplete = p.incomplete
           from blueprints p
          where b.game_version_id = $1 and p.game_version_id = $2 and p.uuid = b.uuid`,
        [versionId, carryForwardCraftingFrom],
      );
    }

    const prevVersion = await client.query(
      `select id from game_versions
        where channel = $1 and status = 'complete' and id <> $2
        order by id desc limit 1`,
      [channel, versionId],
    );
    let changes: ChangeEntry[] = [];
    if (prevVersion.rows[0]) {
      const prev = await dbFingerprints(client, prevVersion.rows[0].id);
      changes = diff(prev, snapshotFingerprints(snapshot));
      await insertRows(
        client,
        'sync_changes',
        ['run_id', 'record_type', 'record_uuid', 'change'],
        changes.map((c) => [runId, c.record_type, c.record_uuid, c.change]),
      );
    }

    await client.query(`update game_versions set status = 'complete' where id = $1`, [versionId]);
    await client.query(
      `update sync_runs set status = 'completed', finished_at = now(), game_version_id = $2 where id = $1`,
      [runId, versionId],
    );
    await client.query('commit');
    return { status: 'completed', gameVersionId: versionId, runId, changes };
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Merge catalog items into an existing complete version in place — the
 * 035 retrofit for newly cataloged types (FPS gear). Items the version
 * already has keep their rows untouched; missing ones are inserted
 * (classified, image-measured by the caller), and item_ports are
 * replaced per-item for EVERY record given, since catalog list
 * payloads are authoritative for ports. One transaction.
 */
export async function mergeCatalogItemsInPlace(
  pool: pg.Pool,
  versionId: number,
  snapshot: Snapshot,
): Promise<{ itemsAdded: number; portsBefore: number; portsAfter: number }> {
  const client = await pool.connect();
  try {
    const existing = new Set(
      (
        await client.query('select uuid from items where game_version_id = $1', [versionId])
      ).rows.map((r: { uuid: string }) => r.uuid),
    );
    const fresh = [...snapshot.items.values()].filter((i) => !existing.has(i.uuid));
    const count = async () =>
      Number(
        (
          await client.query('select count(*) from item_ports where game_version_id = $1', [
            versionId,
          ])
        ).rows[0].count,
      );
    const portsBefore = await count();
    await client.query('begin');
    try {
      await insertRows(
        client,
        'items',
        ['game_version_id', 'uuid', 'name', 'class', 'type', 'sub_type', 'grade', 'rarity', 'commodity_uuid', 'size', 'classifier', 'type_label', 'sub_type_label', 'image_url', 'image_width', 'image_height', 'image_mime', 'source', 'fetched_at'],
        fresh.map((i) => [
          versionId, i.uuid, i.name, i.class, i.type, i.sub_type, i.grade, i.rarity,
          i.commodity_uuid, i.size, i.classifier, i.type_label, i.sub_type_label,
          i.image_url, i.image_width, i.image_height, i.image_mime,
          'sc-wiki-api', new Date(),
        ]),
      );
      await client.query(
        'delete from item_ports where game_version_id = $1 and item_uuid = any($2::uuid[])',
        [versionId, [...snapshot.items.keys()]],
      );
      await insertRows(
        client,
        'item_ports',
        ['game_version_id', 'item_uuid', 'ordinal', 'name', 'port_type', 'sub_type', 'size_min', 'size_max', 'editable'],
        snapshot.itemPorts.map((p) => [
          versionId, p.item_uuid, p.ordinal, p.name, p.port_type, p.sub_type,
          p.size_min, p.size_max, p.editable,
        ]),
      );
      await client.query('commit');
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
    return { itemsAdded: fresh.length, portsBefore, portsAfter: await count() };
  } finally {
    client.release();
  }
}

/**
 * Replace item_ports rows for the given item details in place — the
 * gear-port backfill (034). Only items whose detail was actually
 * fetched are touched: a failed fetch keeps its existing rows instead
 * of losing them to a blanket delete.
 */
export async function refreshItemPorts(
  pool: pg.Pool,
  versionId: number,
  details: Map<string, ItemDetail>,
): Promise<{ before: number; after: number }> {
  const client = await pool.connect();
  try {
    const ports = extractItemPorts([...details.values()]);
    const count = async () =>
      Number(
        (
          await client.query('select count(*) from item_ports where game_version_id = $1', [
            versionId,
          ])
        ).rows[0].count,
      );
    const before = await count();
    await client.query('begin');
    try {
      await client.query(
        'delete from item_ports where game_version_id = $1 and item_uuid = any($2::uuid[])',
        [versionId, [...details.keys()]],
      );
      await insertRows(
        client,
        'item_ports',
        ['game_version_id', 'item_uuid', 'ordinal', 'name', 'port_type', 'sub_type', 'size_min', 'size_max', 'editable'],
        ports.map((p) => [
          versionId, p.item_uuid, p.ordinal, p.name, p.port_type, p.sub_type,
          p.size_min, p.size_max, p.editable,
        ]),
      );
      await client.query('commit');
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
    return { before, after: await count() };
  } finally {
    client.release();
  }
}

/** Tables the in-place refresh reports before/after counts of. */
export const CRAFTING_TABLES = [
  'blueprints',
  'blueprint_ingredients',
  'blueprint_dismantle_returns',
  'crafting_properties',
  'blueprint_slots',
  'blueprint_slot_options',
  'blueprint_slot_modifiers',
  'crafting_meta',
  'dismantle_blacklist',
  'item_stats',
  'blueprint_reward_pools',
] as const;

export interface RefreshCraftingResult {
  versionId: number;
  /** the snapshot's own build (the wiki's) */
  build: string;
  /** the build the crafting described before, and describes now */
  craftingBefore: string | null;
  craftingAfter: string;
  counts: Record<string, { before: number; after: number }>;
  applied: ApplyCraftingResult;
}

/**
 * Replace the crafting of the latest complete version in place with
 * what a crafting source gave (073), resolved against that version's
 * own materials and items. The snapshot stays pinned to its wiki
 * build; crafting_meta.crafting_build records which build its crafting
 * describes, which may be newer. Blueprints the source lists and the
 * snapshot lacks are added (with their product item); blueprints on
 * the filter list are removed. One transaction: a failure leaves the
 * previous crafting intact.
 */
export async function refreshCrafting(
  pool: pg.Pool,
  channel: Channel,
  data: CraftingData,
): Promise<RefreshCraftingResult | null> {
  const client = await pool.connect();
  try {
    const v = await client.query(
      `select id, build from game_versions
        where channel = $1 and status = 'complete' order by id desc limit 1`,
      [channel],
    );
    if (!v.rows[0]) return null;
    const versionId: number = Number(v.rows[0].id);
    const build: string = v.rows[0].build;
    const q = (sql: string) => client.query(sql, [versionId]);

    const snapshot = normalize(build, []);
    for (const m of (await q('select * from materials where game_version_id = $1')).rows) {
      snapshot.materials.set(m.uuid, m as MaterialRow);
    }
    for (const i of (await q('select * from items where game_version_id = $1')).rows) {
      snapshot.items.set(i.uuid, i as ItemRow);
    }
    const bps = await q('select * from blueprints where game_version_id = $1');
    snapshot.blueprints = bps.rows.map((b) =>
      // a source with slots owns the fab categories: start them clean
      data.hasSlots ? { ...(b as BlueprintRow), fab_type: null, fab_subtype: null } : (b as BlueprintRow),
    );
    const edgeSql = (table: string) =>
      `select blueprint_uuid, ordinal, kind, material_uuid, item_uuid, quantity, unit
         from ${table} where game_version_id = $1 order by blueprint_uuid, ordinal`;
    snapshot.ingredients = (await q(edgeSql('blueprint_ingredients'))).rows as EdgeRow[];
    snapshot.dismantles = (await q(edgeSql('blueprint_dismantle_returns'))).rows as EdgeRow[];
    snapshot.rewardPools = (
      await q('select blueprint_uuid, pool_name, pool_source, current from blueprint_reward_pools where game_version_id = $1')
    ).rows;
    const meta = await q('select * from crafting_meta where game_version_id = $1');
    snapshot.craftingMeta = meta.rows[0] ?? null;
    const craftingBefore: string | null = meta.rows[0]?.crafting_build ?? meta.rows[0]?.scmdb_version ?? null;
    const had = new Set(snapshot.blueprints.map((b) => b.uuid));

    const applied = applyCrafting(snapshot, data);

    const count = async (table: string) =>
      Number((await client.query(`select count(*) from ${table} where game_version_id = $1`, [versionId])).rows[0].count);
    const before: Record<string, number> = {};
    for (const t of CRAFTING_TABLES) before[t] = await count(t);

    const fetchedAt = new Date();
    await client.query('begin');
    try {
      // blueprints no longer wanted (the filter list, or dropped by the
      // source that listed them); their edges, slots and pools cascade
      const keep = new Set(snapshot.blueprints.map((b) => b.uuid));
      const gone = [...had].filter((u) => !keep.has(u));
      if (gone.length > 0) {
        await client.query(
          'delete from blueprints where game_version_id = $1 and uuid = any($2::uuid[])',
          [versionId, gone],
        );
      }
      // the edge and slot tables are rewritten whole
      const rewritten = ['blueprint_ingredients', 'blueprint_dismantle_returns', 'blueprint_reward_pools', 'crafting_meta'];
      if (data.hasSlots) {
        rewritten.push('blueprint_slot_modifiers', 'blueprint_slot_options', 'blueprint_slots', 'crafting_properties', 'item_stats');
      }
      if (data.dismantle) rewritten.push('dismantle_blacklist');
      for (const t of rewritten) {
        await client.query(`delete from ${t} where game_version_id = $1`, [versionId]);
      }

      const addedItems = new Set(applied.addedItems);
      await insertRows(
        client,
        'items',
        ['game_version_id', 'uuid', 'name', 'class', 'type', 'sub_type', 'grade', 'rarity', 'commodity_uuid', 'size', 'classifier', 'type_label', 'sub_type_label', 'image_url', 'image_width', 'image_height', 'image_mime', 'source', 'fetched_at'],
        [...snapshot.items.values()].filter((i) => addedItems.has(i.uuid)).map((i) => [
          versionId, i.uuid, i.name, i.class, i.type, i.sub_type, i.grade, i.rarity, i.commodity_uuid, i.size, i.classifier, i.type_label, i.sub_type_label, i.image_url, i.image_width, i.image_height, i.image_mime, i.source ?? ROW_SOURCE[data.source], fetchedAt,
        ]),
      );
      const addedBps = new Set(applied.addedBlueprints);
      await insertRows(
        client,
        'blueprints',
        BLUEPRINT_COLS,
        snapshot.blueprints.filter((b) => addedBps.has(b.uuid)).map((b) => blueprintVals(versionId, b, ROW_SOURCE[data.source], fetchedAt)),
      );
      const old = snapshot.blueprints.filter((b) => !addedBps.has(b.uuid));
      await client.query(
        `update blueprints b
            set key = x.key, craft_time_seconds = x.ct, is_available_by_default = x.def,
                unlocking_missions_count = x.missions, fab_type = x.ft, fab_subtype = x.fs,
                source_state = x.state, incomplete = x.inc
           from unnest($2::uuid[], $3::text[], $4::int[], $5::bool[], $6::int[], $7::text[], $8::text[], $9::text[], $10::bool[])
                as x(uuid, key, ct, def, missions, ft, fs, state, inc)
          where b.game_version_id = $1 and b.uuid = x.uuid`,
        [
          versionId,
          old.map((b) => b.uuid),
          old.map((b) => b.key),
          old.map((b) => b.craft_time_seconds),
          old.map((b) => b.is_available_by_default),
          old.map((b) => b.unlocking_missions_count),
          old.map((b) => b.fab_type),
          old.map((b) => b.fab_subtype),
          old.map((b) => b.source_state ?? 'none'),
          old.map((b) => b.incomplete ?? false),
        ],
      );
      const edgeVals = (e: EdgeRow) => [
        versionId, e.blueprint_uuid, e.ordinal, e.kind, e.material_uuid, e.item_uuid, e.quantity, e.unit,
      ];
      await insertRows(client, 'blueprint_ingredients', EDGE_COLS, snapshot.ingredients.map(edgeVals));
      await insertRows(client, 'blueprint_dismantle_returns', EDGE_COLS, snapshot.dismantles.map(edgeVals));
      if (data.hasSlots) await writeSlotTables(client, versionId, snapshot);
      if (data.dismantle) await writeDismantleBlacklist(client, versionId, snapshot);
      await writeCraftingMeta(client, versionId, snapshot);
      await writeRewardPools(client, versionId, snapshot);
      await client.query('commit');
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
    const counts: Record<string, { before: number; after: number }> = {};
    for (const t of CRAFTING_TABLES) counts[t] = { before: before[t], after: await count(t) };
    return { versionId, build, craftingBefore, craftingAfter: data.build, counts, applied };
  } finally {
    client.release();
  }
}
