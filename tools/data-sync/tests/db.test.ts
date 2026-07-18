import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  blueprintPageSchema,
  commodityDetailResponseSchema,
  locationPageSchema,
} from '../src/source.ts';
import {
  applyCommodityCatalog,
  extractMiningData,
  extractQualityTiers,
  normalize,
  normalizeLocations,
  type Snapshot,
} from '../src/normalize.ts';
import { applyMigrations, makePool, writeSnapshot } from '../src/db.ts';
import { extractCrafting } from '../src/scmdb.ts';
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
    // fixture overlap (Agricium ore spawns at fixture locations) means
    // the mining tables are actually exercised, not vacuously zero
    expect(snap.odds.length).toBeGreaterThan(0);
    // First snapshot of the channel: nothing to diff against
    expect(result.changes).toHaveLength(0);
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

  it('diffs a new build against the previous one of the channel', async () => {
    const snap = await fixtureSnapshot('9.9.9-LIVE.TEST');
    // mutate one blueprint + drop one material consumer-free change
    snap.blueprints[0].craft_time_seconds += 60;
    const result = await writeSnapshot(pool, snap, 'LIVE', 'manual');
    expect(result.status).toBe('completed');
    const changed = result.changes.filter((c) => c.change === 'changed');
    expect(changed).toEqual([
      { record_type: 'blueprint', record_uuid: snap.blueprints[0].uuid, change: 'changed' },
    ]);
    // prior version untouched (FR-012)
    const prior = await pool.query(
      `select count(*) as n from game_versions where status = 'complete'`,
    );
    expect(Number(prior.rows[0].n)).toBe(2);
  });

  it('keeps channels independent', async () => {
    const snap = await fixtureSnapshot('9.9.9-PTU.TEST');
    const result = await writeSnapshot(pool, snap, 'PTU', 'manual');
    expect(result.status).toBe('completed');
    // First PTU snapshot: no previous PTU build, so no changes reported
    expect(result.changes).toHaveLength(0);
  });
});
