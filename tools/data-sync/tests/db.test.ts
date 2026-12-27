import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  blueprintPageSchema,
  commodityDetailResponseSchema,
  itemDetailSchema,
  locationPageSchema,
} from '../src/source.ts';
import {
  applyCommodityCatalog,
  classifyItems,
  extractItemPorts,
  extractMiningData,
  extractQualityTiers,
  extractSpecialQualityTiers,
  mergeCatalogItems,
  normalize,
  normalizeLocations,
  type Snapshot,
} from '../src/normalize.ts';
import { applyMigrations, makePool, mergeCatalogItemsInPlace, noopIfComplete, refreshCrafting, refreshItemPorts, writeSnapshot } from '../src/db.ts';
import {
  extractCrafting,
  poolsOf,
  scmdbBlueprintsSchema,
  scmdbItemsSchema,
  scmdbMergedSchema,
  toCraftingData,
} from '../src/scmdb.ts';
import { FILTERED_UUIDS } from '../src/sources/craftingFilter.ts';
import { scmdbFixture } from './scmdb.test.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));

// Tests run in their own database so they never collide with real
// synced data living in the compose db's default database.
const TEST_DB = 'bosun_test';
let pool: ReturnType<typeof makePool>;

async function fixtureSnapshot(build?: string): Promise<Snapshot> {
  const raw = JSON.parse(
    await readFile(new URL('../fixtures/blueprints-page1.json', import.meta.url), 'utf8'),
  );
  const page = blueprintPageSchema.parse(raw);
  const snapshot = normalize(build ?? page.data[0].game_version, page.data);
  const locRaw = JSON.parse(
    await readFile(new URL('../fixtures/locations-page1.json', import.meta.url), 'utf8'),
  );
  snapshot.locations = normalizeLocations(locationPageSchema.parse(locRaw).data);
  const ore = commodityDetailResponseSchema.parse(
    JSON.parse(
      await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
    ),
  ).data;
  applyCommodityCatalog(snapshot, [ore]);
  snapshot.qualityTiers = extractQualityTiers([ore]);
  extractMiningData(snapshot, [ore]);
  const agricium = [...snapshot.materials.values()].find((m) => m.name.startsWith('Agricium'))!;
  extractCrafting(snapshot, scmdbFixture(agricium.uuid));
  // 018 specials ride the same chain; the scmdb fixture blacklists a
  // material that may also be a dismantle return — that overlap warning
  // is the cross-check working, silenced here to keep test output clean
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    extractSpecialQualityTiers(snapshot, [ore.uuid]);
  } finally {
    warn.mockRestore();
  }
  return snapshot;
}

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

describe('writeSnapshot', () => {
  it('writes a complete snapshot transactionally', async () => {
    const snap = await fixtureSnapshot();
    const result = await writeSnapshot(pool, snap, 'LIVE', 'manual');
    expect(result.status).toBe('completed');

    const version = await pool.query('select * from game_versions where id = $1', [
      result.gameVersionId,
    ]);
    expect(version.rows[0].status).toBe('complete');
    expect(version.rows[0].build).toBe(snap.build);

    const counts = await pool.query(
      `select
         (select count(*) from blueprints where game_version_id = $1) as bps,
         (select count(*) from materials where game_version_id = $1) as mats,
         (select count(*) from blueprint_ingredients where game_version_id = $1) as ings,
         (select count(*) from locations where game_version_id = $1) as locs,
         (select count(*) from material_location_odds where game_version_id = $1) as odds,
         (select count(*) from deposits where game_version_id = $1) as deps,
         (select count(*) from deposit_materials where game_version_id = $1) as depmats,
         (select count(*) from deposit_locations where game_version_id = $1) as deplocs`,
      [result.gameVersionId],
    );
    expect(Number(counts.rows[0].bps)).toBe(snap.blueprints.length);
    expect(Number(counts.rows[0].mats)).toBe(snap.materials.size);
    expect(Number(counts.rows[0].ings)).toBe(snap.ingredients.length);
    expect(Number(counts.rows[0].locs)).toBe(snap.locations.length);
    expect(Number(counts.rows[0].odds)).toBe(snap.odds.length);
    expect(Number(counts.rows[0].deps)).toBe(snap.deposits.length);
    expect(Number(counts.rows[0].depmats)).toBe(snap.depositMaterials.length);
    expect(Number(counts.rows[0].deplocs)).toBe(snap.depositLocations.length);
    const crafting = await pool.query(
      `select
         (select count(*) from blueprint_slots where game_version_id = $1) as slots,
         (select count(*) from blueprint_slot_options where game_version_id = $1) as opts,
         (select count(*) from blueprint_slot_modifiers where game_version_id = $1) as mods,
         (select count(*) from item_stats where game_version_id = $1) as stats,
         (select count(*) from dismantle_blacklist where game_version_id = $1) as bl,
         (select scmdb_version from crafting_meta where game_version_id = $1) as ver`,
      [result.gameVersionId],
    );
    expect(Number(crafting.rows[0].slots)).toBe(snap.blueprintSlots.length);
    expect(Number(crafting.rows[0].opts)).toBe(snap.slotOptions.length);
    expect(Number(crafting.rows[0].mods)).toBe(snap.slotModifiers.length);
    expect(Number(crafting.rows[0].stats)).toBe(snap.itemStats.length);
    expect(Number(crafting.rows[0].bl)).toBe(snap.dismantleBlacklist.length);
    expect(crafting.rows[0].ver).toBe('4.9.0-test');
    expect(snap.blueprintSlots.length).toBeGreaterThan(0);
    expect(snap.itemStats.length).toBeGreaterThan(0);
    expect(snap.slotOptions.length).toBeGreaterThan(0);
    // special quality tiers (018): the writer keeps only rows whose
    // material survived into the snapshot, kind round-trips intact
    const tiers = await pool.query(
      `select material_uuid, tier_index, quality_value, kind from material_quality_tiers
        where game_version_id = $1`,
      [result.gameVersionId],
    );
    expect(tiers.rows.length).toBe(
      snap.qualityTiers.filter((t) => snap.materials.has(t.material_uuid)).length,
    );
    const dismantleRows = tiers.rows.filter((r: { kind: string }) => r.kind === 'dismantle');
    expect(dismantleRows.length).toBeGreaterThan(0);
    for (const r of dismantleRows) {
      expect(r).toMatchObject({ tier_index: -1, quality_value: 500 });
    }
    expect(
      tiers.rows.filter((r: { kind: string }) => r.kind === 'shop'),
    ).toEqual([expect.objectContaining({ tier_index: -2, quality_value: 0 })]);
    // the catalog ore keeps its full 8-value gradation ladder beside
    // its shop row (other constituents may add their own ladders)
    const oreUuid = tiers.rows.find((r: { kind: string }) => r.kind === 'shop')!.material_uuid;
    expect(
      tiers.rows.filter(
        (r: { kind: string; material_uuid: string }) =>
          r.kind === 'gradation' && r.material_uuid === oreUuid,
      ),
    ).toHaveLength(8);
    // fixture overlap (Agricium ore spawns at fixture locations) means
    // the mining tables are actually exercised, not vacuously zero
    expect(snap.odds.length).toBeGreaterThan(0);
    // First snapshot of the channel: nothing to diff against
    expect(result.changes).toHaveLength(0);
  });

  it('carries the previous crafting data forward when scmdb is unavailable', async () => {
    // scmdb 403s GH-runner IPs: the new build's snapshot arrives with
    // no crafting data of its own, and the previous version's rows
    // must ride along instead of the sync aborting (or worse, writing
    // an empty crafting library)
    const donorBuild = await fixtureSnapshot('9.9.8-LIVE.CARRYDONOR');
    const donor = await writeSnapshot(pool, donorBuild, 'LIVE', 'manual');
    expect(donor.status).toBe('completed');

    const snap = await fixtureSnapshot('9.9.8-LIVE.CARRYTARGET');
    snap.blueprintSlots = [];
    snap.slotOptions = [];
    snap.slotModifiers = [];
    snap.craftingProperties = [];
    snap.itemStats = [];
    snap.dismantleBlacklist = [];
    snap.craftingMeta = null;
    const result = await writeSnapshot(
      pool, snap, 'LIVE', 'manual', 'sc-wiki-api', false, donor.gameVersionId!,
    );
    expect(result.status).toBe('completed');

    const carried = await pool.query(
      `select
         (select count(*) from blueprint_slots where game_version_id = $1) as slots,
         (select count(*) from blueprint_slot_options where game_version_id = $1) as opts,
         (select count(*) from blueprint_slot_modifiers where game_version_id = $1) as mods,
         (select count(*) from crafting_properties where game_version_id = $1) as props,
         (select count(*) from item_stats where game_version_id = $1) as stats,
         (select count(*) from dismantle_blacklist where game_version_id = $1) as bl,
         (select scmdb_version from crafting_meta where game_version_id = $1) as ver`,
      [result.gameVersionId],
    );
    expect(Number(carried.rows[0].slots)).toBe(donorBuild.blueprintSlots.length);
    expect(Number(carried.rows[0].opts)).toBe(donorBuild.slotOptions.length);
    expect(Number(carried.rows[0].mods)).toBe(donorBuild.slotModifiers.length);
    expect(Number(carried.rows[0].props)).toBe(donorBuild.craftingProperties.length);
    expect(Number(carried.rows[0].stats)).toBe(donorBuild.itemStats.length);
    expect(Number(carried.rows[0].bl)).toBe(donorBuild.dismantleBlacklist.length);
    // provenance: the meta row still names the scmdb version the
    // carried data was built from
    expect(carried.rows[0].ver).toBe('4.9.0-test');
  });

  it('is a no-op for an already-complete build', async () => {
    const snap = await fixtureSnapshot();
    const result = await writeSnapshot(pool, snap, 'LIVE', 'manual');
    expect(result.status).toBe('noop');
    const versions = await pool.query(
      `select count(*) as n from game_versions where channel = 'LIVE' and build = $1`,
      [snap.build],
    );
    expect(Number(versions.rows[0].n)).toBe(1);
  });

  it('noopIfComplete short-circuits the same build before enrichment', async () => {
    const snap = await fixtureSnapshot();
    const id = await noopIfComplete(pool, 'LIVE', snap.build, 'schedule');
    expect(id).not.toBeNull();
    const after = await pool.query(
      `select count(*) as n from sync_runs where status = 'noop' and game_version_id = $1`,
      [id],
    );
    expect(Number(after.rows[0].n)).toBeGreaterThan(0);
    // an unseen build, or another channel, is due
    expect(await noopIfComplete(pool, 'LIVE', '0.0.0-NEVER', 'schedule')).toBeNull();
    expect(await noopIfComplete(pool, 'EPTU', snap.build, 'schedule')).toBeNull();
  });

  it('diffs a new build against the previous one of the channel', async () => {
    const before = await pool.query(
      `select count(*) as n from game_versions where status = 'complete'`,
    );
    const snap = await fixtureSnapshot('9.9.9-LIVE.TEST');
    // mutate one blueprint + drop one material consumer-free change
    snap.blueprints[0].craft_time_seconds += 60;
    const result = await writeSnapshot(pool, snap, 'LIVE', 'manual');
    expect(result.status).toBe('completed');
    const changed = result.changes.filter((c) => c.change === 'changed');
    expect(changed).toEqual([
      { record_type: 'blueprint', record_uuid: snap.blueprints[0].uuid, change: 'changed' },
    ]);
    // prior versions untouched (FR-012): exactly one new complete row
    const prior = await pool.query(
      `select count(*) as n from game_versions where status = 'complete'`,
    );
    expect(Number(prior.rows[0].n)).toBe(Number(before.rows[0].n) + 1);
  });

  it('keeps channels independent', async () => {
    const snap = await fixtureSnapshot('9.9.9-PTU.TEST');
    const result = await writeSnapshot(pool, snap, 'PTU', 'manual');
    expect(result.status).toBe('completed');
    // First PTU snapshot: no previous PTU build, so no changes reported
    expect(result.changes).toHaveLength(0);
  });

  it('refreshes crafting in place on the latest complete version', async () => {
    const snap = await fixtureSnapshot();
    const agricium = [...snap.materials.values()].find((m) => m.name.startsWith('Agricium'))!;
    const dump = scmdbFixture(agricium.uuid);
    dump.blueprints.version = '4.9.1-test';
    dump.blueprints.blueprints[0].tiers[0].slots[0].modifiers![0].modifierAtEnd = 1.25;
    const latest = await pool.query(
      `select id from game_versions where channel = 'LIVE' and status = 'complete' order by id desc limit 1`,
    );
    const r = (await refreshCrafting(pool, 'LIVE', toCraftingData(dump)))!;
    expect(r.versionId).toBe(Number(latest.rows[0].id));
    expect(r.craftingBefore).toBe('4.9.0-test');
    expect(r.craftingAfter).toBe('4.9.1-test');
    for (const c of Object.values(r.counts)) expect(c.after).toBe(c.before);
    const mod = await pool.query(
      `select modifier_at_end from blueprint_slot_modifiers where game_version_id = $1 and slot_ordinal = 0`,
      [r.versionId],
    );
    expect(Number(mod.rows[0].modifier_at_end)).toBe(1.25);
    const fab = await pool.query(
      `select fab_type from blueprints where game_version_id = $1 and uuid = $2`,
      [r.versionId, snap.blueprints[0].uuid],
    );
    expect(fab.rows[0].fab_type).toBe('weapon');
  });

  it('moves crafting ahead of the snapshot: new blueprints, their products, the pools (073)', async () => {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/scmdb-5.0.0-cut.json', import.meta.url), 'utf8'),
    );
    const ahead = toCraftingData({
      blueprints: scmdbBlueprintsSchema.parse(raw.crafting_blueprints),
      items: scmdbItemsSchema.parse(raw.crafting_items),
      pools: poolsOf(scmdbMergedSchema.parse(raw.merged)),
    });
    const FR66 = 'db3f4c97-8d40-4b36-b397-452dea1594fc';
    const r = (await refreshCrafting(pool, 'LIVE', ahead))!;
    const v = r.versionId;

    // the snapshot keeps its own build; its crafting says which it describes
    const meta = await pool.query(
      `select gv.build, m.crafting_build, m.crafting_source, m.refreshed_at
         from game_versions gv join crafting_meta m on m.game_version_id = gv.id where gv.id = $1`,
      [v],
    );
    expect(meta.rows[0].build).toBe(r.build);
    expect(meta.rows[0].crafting_build).toBe('5.0.0-live.13486822');
    expect(meta.rows[0].crafting_source).toBe('scmdb');
    expect(meta.rows[0].refreshed_at).not.toBeNull();

    // four blueprints the wiki's snapshot lacked, with their products
    expect(r.applied.addedBlueprints).toHaveLength(4);
    expect(r.counts.blueprints.after).toBe(r.counts.blueprints.before + 4);
    const fr66 = await pool.query(
      `select b.key, b.source, b.source_state, i.name, i.source as item_source
         from blueprints b join items i on i.game_version_id = b.game_version_id and i.uuid = b.output_item_uuid
        where b.game_version_id = $1 and b.uuid = $2`,
      [v, FR66],
    );
    expect(fr66.rows[0]).toEqual({
      key: 'BP_CRAFT_SHLD_GODI_S01_FR66_SCItem',
      source: 'scmdb',
      source_state: 'earlier',
      name: 'FR-66',
      item_source: 'scmdb',
    });
    const pools = await pool.query(
      `select pool_name, pool_source, current from blueprint_reward_pools
        where game_version_id = $1 and blueprint_uuid = $2`,
      [v, FR66],
    );
    expect(pools.rows).toEqual([
      { pool_name: 'BP_REWARDS_Xenothreat2_85_01', pool_source: 'xenothreat2rewards', current: false },
    ]);
    // the mission item on the filter list is nowhere
    const filtered = await pool.query(
      'select count(*) as n from blueprints where game_version_id = $1 and uuid = any($2::uuid[])',
      [v, [...FILTERED_UUIDS]],
    );
    expect(Number(filtered.rows[0].n)).toBe(0);
    // the wiki's own blueprints are still there, with the wiki's word on them
    const wikis = await pool.query(
      `select count(*) as n from blueprints where game_version_id = $1 and source = 'sc-wiki-api'`,
      [v],
    );
    expect(Number(wikis.rows[0].n)).toBe(r.counts.blueprints.before);

    // a second run changes nothing; a source that drops one takes it out
    const again = (await refreshCrafting(pool, 'LIVE', ahead))!;
    for (const c of Object.values(again.counts)) expect(c.after).toBe(c.before);
    ahead.blueprints = ahead.blueprints.filter((b) => b.uuid !== FR66);
    const less = (await refreshCrafting(pool, 'LIVE', ahead))!;
    expect(less.applied.removedBlueprints).toBe(1);
    expect(less.counts.blueprints.after).toBe(less.counts.blueprints.before - 1);
    expect(less.counts.blueprint_reward_pools.after).toBeLessThan(less.counts.blueprint_reward_pools.before);

    // back to the fixture's own crafting for the tests that follow
    const snap = await fixtureSnapshot();
    const agricium = [...snap.materials.values()].find((m) => m.name.startsWith('Agricium'))!;
    const back = (await refreshCrafting(pool, 'LIVE', toCraftingData(scmdbFixture(agricium.uuid))))!;
    expect(back.applied.removedBlueprints).toBe(3);
    expect(back.counts.blueprint_slots.after).toBeGreaterThan(0);
  });

  it('backfills gear ports in place, touching only fetched items', async () => {
    const v = await pool.query(
      `select id from game_versions where channel = 'LIVE' and status = 'complete'
        order by id desc limit 1`,
    );
    const versionId = Number(v.rows[0].id);
    const picked = await pool.query(
      'select uuid from items where game_version_id = $1 order by uuid limit 2',
      [versionId],
    );
    const [a, b] = picked.rows.map((r: { uuid: string }) => r.uuid);
    const detail = (uuid: string, ports: unknown[]) =>
      itemDetailSchema.parse({ data: { uuid, name: 'X', ports } }).data;
    const port = (name: string) => ({
      name, type: 'WeaponPersonal', sub_type: 'Medium', sizes: { min: 2, max: 4 },
    });

    // seed both items; the untyped port is dropped (a bone, not a slot)
    const first = await refreshItemPorts(
      pool, versionId,
      new Map([
        [a, detail(a, [port('wep_1'), { name: 'untyped_bone' }])],
        [b, detail(b, [port('wep_b')])],
      ]),
    );
    expect(first).toEqual({ before: 0, after: 2 });

    // second pass fetched only item a — b's rows must survive the swap
    const second = await refreshItemPorts(
      pool, versionId, new Map([[a, detail(a, [port('wep_2')])]]),
    );
    expect(second).toEqual({ before: 2, after: 2 });
    const rows = await pool.query(
      `select item_uuid, name, port_type, size_max, editable from item_ports
        where game_version_id = $1 order by item_uuid`,
      [versionId],
    );
    expect(rows.rows).toEqual([
      { item_uuid: a, name: 'wep_2', port_type: 'WeaponPersonal', size_max: 4, editable: false },
      { item_uuid: b, name: 'wep_b', port_type: 'WeaponPersonal', size_max: 4, editable: false },
    ]);
  });

  it('merges new catalog items in place; existing rows stay untouched', async () => {
    const v = await pool.query(
      `select id from game_versions where channel = 'LIVE' and status = 'complete'
        order by id desc limit 1`,
    );
    const versionId = Number(v.rows[0].id);
    const ex = (
      await pool.query(
        'select uuid, name from items where game_version_id = $1 order by uuid limit 1',
        [versionId],
      )
    ).rows[0];
    const NEW = '99999999-9999-4999-8999-999999999999';
    const detail = (uuid: string, name: string) =>
      itemDetailSchema.parse({
        data: {
          uuid, name, type: 'Char_Armor_Torso', sub_type: 'Heavy',
          ports: [{ name: 'gadget_attach_1', type: 'Gadget', sizes: { min: 1, max: 2 } }],
        },
      }).data;
    const records = [detail(ex.uuid, 'Imposter Rename'), detail(NEW, 'Fresh Torso')];
    const snap = normalize('merge-test', []);
    mergeCatalogItems(snap, records);
    snap.itemPorts = extractItemPorts(records);
    classifyItems(snap);

    const r = await mergeCatalogItemsInPlace(pool, versionId, snap);
    expect(r.itemsAdded).toBe(1);
    // the existing item kept its row (no rename), the new one landed classified
    const names = await pool.query(
      'select uuid, name, type_label, sub_type_label, classifier from items where game_version_id = $1 and uuid = any($2::uuid[]) order by uuid',
      [versionId, [ex.uuid, NEW]],
    );
    expect(names.rows.find((x: { uuid: string }) => x.uuid === ex.uuid)!.name).toBe(ex.name);
    expect(names.rows.find((x: { uuid: string }) => x.uuid === NEW)).toMatchObject({
      name: 'Fresh Torso', type_label: 'Armor', sub_type_label: 'Torso', classifier: 'Heavy',
    });
    // ports replaced for BOTH records (catalog payloads are authoritative)
    const ports = await pool.query(
      'select item_uuid, name from item_ports where game_version_id = $1 and item_uuid = any($2::uuid[]) order by item_uuid',
      [versionId, [ex.uuid, NEW]],
    );
    expect(ports.rows.map((x: { name: string }) => x.name)).toEqual([
      'gadget_attach_1', 'gadget_attach_1',
    ]);
    // re-running is a no-op for items and stable for ports
    const again = await mergeCatalogItemsInPlace(pool, versionId, snap);
    expect(again.itemsAdded).toBe(0);
    expect(again.portsAfter).toBe(r.portsAfter);
  });
});
