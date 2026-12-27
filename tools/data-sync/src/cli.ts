/**
 * Sync CLI. Usage (inside the tools container):
 *   npm run sync -- --channel LIVE [--trigger schedule] [--no-enrich] [--dry-run]
 */
import { parseArgs } from 'node:util';
import {
  fetchAllBlueprints,
  fetchAllCommodities,
  fetchAllLocations,
  fetchAllVehicles,
  fetchCatalogItems,
  fetchCommodityDetail,
  fetchDetails,
  fetchItemDetail,
  fetchLocationDetail,
  fetchVehicleDetail,
} from './fetch.ts';
import {
  applyCommodityCatalog,
  classifyItems,
  enrich,
  extractMiningData,
  extractQualityTiers,
  extractSpecialQualityTiers,
  isAmenityCandidate,
  normalize,
  normalizeLocations,
  normalizeVehicles,
  CATALOG_ITEM_TYPES,
  extractItemPorts,
  mergeCatalogItems,
} from './normalize.ts';
import { applyMigrations, makePool, noopIfComplete, type Channel, type Trigger } from './db.ts';
import {
  carryForwardImages,
  loadKnownImageDims,
  loadKnownImages,
  measureImages,
} from './images.ts';
import { writeSnapshot } from './db.ts';
import { applyCrafting } from './crafting.ts';
import { craftingSourceOrder, readCrafting } from './sources/craftingSource.ts';
import { scmdbCraftingSource } from './sources/scmdbCrafting.ts';
import { wikiCraftingSource, wikiToCraftingData } from './sources/wikiCrafting.ts';

const { values: args } = parseArgs({
  options: {
    channel: { type: 'string', default: 'LIVE' },
    trigger: { type: 'string', default: 'manual' },
    'dry-run': { type: 'boolean', default: false },
    'no-enrich': { type: 'boolean', default: false },
    'apply-migrations': { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
  },
});

const channel = args.channel as Channel;
const trigger = args.trigger as Trigger;

console.log(`[sync] pulling blueprints (channel param: ${channel})…`);
const { build, records } = await fetchAllBlueprints();
console.log(`[sync] got ${records.length} blueprints @ ${build}`);

// Bail before the expensive stages when this build is already
// snapshotted — the common case for a scheduled run (see noopIfComplete).
const pool = args['dry-run'] ? null : makePool();
if (pool && args['apply-migrations']) {
  await applyMigrations(pool, new URL('../../../supabase/migrations', import.meta.url).pathname);
}
if (pool && !args.force) {
  const existingId = await noopIfComplete(pool, channel, build, trigger);
  if (existingId !== null) {
    await pool.end();
    console.log(`[sync] ${channel} ${build} already complete (version ${existingId}) — no-op, skipping enrichment`);
    process.exit(0);
  }
}

const snapshot = normalize(build, records);
console.log(`[sync] pulling locations…`);
const locationRecords = await fetchAllLocations(build);
snapshot.locations = normalizeLocations(locationRecords);
// vehicles (013): list payload is complete — no enrich stage, so the
// fleet catalog rides the --no-enrich fast path too
console.log(`[sync] pulling vehicles…`);
const vehicleList = await fetchAllVehicles(build);
// the port tree lives on the detail endpoint (027b); a hull whose
// detail fails keeps its shallow list ports
console.log(`[sync] pulling vehicle port trees (throttled)…`);
const vehicleDetails = await fetchDetails(
  vehicleList.map((v) => v.uuid),
  fetchVehicleDetail,
);
const vehicleRecords = vehicleList.map((v) => vehicleDetails.get(v.uuid) ?? v);
const veh = normalizeVehicles(vehicleRecords);
snapshot.vehicles = veh.vehicles;
snapshot.vehiclePorts = veh.ports;
snapshot.vehicleStats = veh.stats;
console.log(
  `[sync] vehicles: ${veh.vehicles.length} (${veh.ports.length} ports, ${veh.stats.length} stat rows)`,
);
// ship-component catalog (027): the loadout's "game library" — list
// payloads are complete, so these skip the enrich stage
console.log(`[sync] pulling component catalog (${CATALOG_ITEM_TYPES.join(', ')})…`);
const catalogRecords = await fetchCatalogItems(CATALOG_ITEM_TYPES);
const catalogItemUuids = mergeCatalogItems(snapshot, catalogRecords);
snapshot.itemPorts = extractItemPorts(catalogRecords);
console.log(
  `[sync] component catalog: ${catalogItemUuids.size} items added, ${snapshot.itemPorts.length} item ports`,
);
console.log(`[sync] pulling commodity catalog…`);
const commodityList = await fetchAllCommodities();
console.log(
  `[sync] normalized: ${snapshot.materials.size} materials, ${snapshot.items.size} items, ` +
    `${snapshot.blueprints.length} blueprints, ${snapshot.ingredients.length} ingredients, ` +
    `${snapshot.locations.length} locations`,
);

let scmdbUnavailable = false;
let catalogUuids: string[] = [];

if (args['no-enrich']) {
  // Fast path: base catalog only (no raw-variant expansion, no images)
  applyCommodityCatalog(snapshot, commodityList);
  catalogUuids = commodityList.map((c) => c.uuid);
  // no crafting source is read here, but the filter list and the
  // wiki's own word on where blueprints come from still apply
  applyCrafting(snapshot, wikiToCraftingData(build, records));
} else {
  console.log(`[sync] expanding commodity details (raw ore variants, links)…`);
  const details = await fetchDetails(
    commodityList.map((c) => c.uuid),
    fetchCommodityDetail,
  );
  // Follow raw_versions to the ore-variant records the list omits
  const rawUuids = new Set<string>();
  for (const d of details.values()) {
    for (const rv of d.raw_versions) {
      if (!details.has(rv.uuid)) rawUuids.add(rv.uuid);
    }
  }
  const rawDetails = await fetchDetails(rawUuids, fetchCommodityDetail);
  const fullCatalog = [...details.values(), ...rawDetails.values()];
  applyCommodityCatalog(snapshot, fullCatalog);
  catalogUuids = fullCatalog.map((c) => c.uuid);
  snapshot.qualityTiers = extractQualityTiers(fullCatalog);
  console.log(
    `[sync] commodity catalog: ${details.size} base + ${rawDetails.size} raw variants; ` +
      `${snapshot.qualityTiers.length} quality-tier rows`,
  );

  const dropped = extractMiningData(snapshot, fullCatalog);
  console.log(
    `[sync] mining data: ${snapshot.odds.length} odds, ${snapshot.deposits.length} deposits, ` +
      `${snapshot.depositMaterials.length} deposit materials, ` +
      `${snapshot.depositLocations.length} placements ` +
      `(dropped: ${dropped.droppedLocations} unknown-location, ` +
      `${dropped.droppedMaterials} unknown-material rows)`,
  );

  console.log(`[sync] enriching items from detail endpoints (throttled)…`);
  const items = await fetchDetails(
    [...snapshot.items.keys()].filter((u) => !catalogItemUuids.has(u)),
    fetchItemDetail,
  );
  enrich(snapshot, items);
  // gear ports (034): armor mounts, weapon rails, backpack slots — the
  // detail payloads carry ports for every item, not just ship
  // components. Catalog-covered uuids are excluded: their list payloads
  // contributed ports above and (item, ordinal) is a primary key.
  const portCovered = new Set(catalogRecords.map((r) => r.uuid));
  const gearPorts = extractItemPorts(
    [...items.values()].filter((d) => !portCovered.has(d.uuid)),
  );
  snapshot.itemPorts.push(...gearPorts);
  console.log(`[sync] enriched: ${items.size} items (+${gearPorts.length} gear ports)`);

  // Amenities (→ has_storage) only exist on detail payloads; asteroids
  // and nav points never have them, so only real places get fetched.
  console.log(`[sync] enriching locations (amenities → storage flags)…`);
  const candidates = locationRecords.filter(isAmenityCandidate);
  const locationDetails = await fetchDetails(
    candidates.map((l) => l.uuid),
    fetchLocationDetail,
  );
  snapshot.locations = normalizeLocations(
    locationRecords.map((l) => locationDetails.get(l.uuid) ?? l),
  );
  const storageCount = snapshot.locations.filter((l) => l.has_storage).length;
  console.log(
    `[sync] location details: ${locationDetails.size} of ${candidates.length} candidates; ` +
      `${storageCount} storage locations`,
  );

  // Crafting comes from the first source that answers (073). The wiki's
  // list is in hand already, so as a source it costs nothing here.
  const order = craftingSourceOrder();
  console.log(`[sync] reading crafting (sources in order: ${order.join(', ')})…`);
  const wiki = wikiCraftingSource({ build, records });
  const crafting = await readCrafting(
    channel,
    order.map((n) => (n === 'scmdb' ? scmdbCraftingSource : wiki)),
  );
  // SCMDB was asked first and did not answer: the previous version's
  // slots and curves are carried forward below, which beats none
  if (order[0] === 'scmdb' && crafting?.source !== 'scmdb') scmdbUnavailable = true;
  if (crafting) {
    const r = applyCrafting(snapshot, crafting);
    console.log(
      `[sync] crafting (${r.source} ${r.build}): ${snapshot.blueprints.length} blueprints ` +
        `(+${r.addedBlueprints.length} the wiki lacks, +${r.addedItems.length} items, ` +
        `${r.filtered} filtered out), ` +
        `${snapshot.blueprintSlots.length} slots, ${snapshot.slotOptions.length} options, ` +
        `${snapshot.slotModifiers.length} modifiers, ${snapshot.craftingProperties.length} properties, ` +
        `${snapshot.itemStats.length} item-stat rows, ${snapshot.dismantleBlacklist.length} blacklisted, ` +
        `${snapshot.rewardPools.length} pool rows; ` +
        `given now ${r.states.now}, earlier ${r.states.earlier}, no known source ${r.states.none} ` +
        `(dropped: ${r.droppedBlueprints} bps, ${r.droppedOptions} options → ${r.incomplete} incomplete, ` +
        `${r.droppedItemStats} item stats, ${r.droppedBlacklist} blacklist)`,
    );
  }
}
// Special tiers (018) ride both paths: dismantle returns come from the
// blueprint list payload, q0 from whichever catalog shape was pulled.
// Runs after extractCrafting so the blacklist cross-check sees data.
const specials = extractSpecialQualityTiers(snapshot, catalogUuids);
console.log(
  `[sync] special quality tiers: ${specials.dismantle} dismantle (q500), ` +
    `${specials.shop} shop (q0)` +
    (specials.blacklistOverlap > 0
      ? `, ${specials.blacklistOverlap} blacklist overlaps (kept)`
      : ''),
);
console.log(`[sync] materials total: ${snapshot.materials.size}`);

const unmappedTypes = classifyItems(snapshot);
if (unmappedTypes.size) {
  const list = [...unmappedTypes].map(([t, n]) => `${t}×${n}`).join(', ');
  console.log(`[sync] taxonomy: unmapped item types kept as-is: ${list}`);
}

if (args['dry-run']) {
  console.log('[sync] dry run — not writing');
  process.exit(0);
}

// pool is non-null past the dry-run exit above
if (!pool) throw new Error('unreachable: no pool outside dry-run');

// Guard against silently gutting crafting data: the scmdb dumps 403
// GH-runner IPs (Cloudflare blocks datacenter ranges), which used to
// ABORT the whole sync — hotfix builds then piled up unsnapshotted.
// A snapshot with EMPTY crafting where the previous had it is still
// never written; instead the previous version's crafting data is
// carried forward verbatim, one source-build stale, and the log says
// so loudly.
let carryForwardCraftingFrom: number | null = null;
if (scmdbUnavailable) {
  const prev = await pool.query(
    `select gv.id, gv.build,
            (select count(*) from blueprint_slots bs
              where bs.game_version_id = gv.id) as n
       from game_versions gv
      where gv.channel = $1 and gv.status = 'complete'
      order by gv.id desc limit 1`,
    [channel],
  );
  if (prev.rows[0] && Number(prev.rows[0].n) > 0) {
    carryForwardCraftingFrom = Number(prev.rows[0].id);
    // the carried rows bring their own record of what they describe
    snapshot.craftingMeta = null;
    snapshot.rewardPools = [];
    console.warn(
      `[sync] WARNING: scmdb unavailable — carrying crafting data forward ` +
        `from version ${prev.rows[0].id} (${prev.rows[0].build})`,
    );
  }
}

// The wiki's image data comes and goes per record between builds
// (4.10.3 lost 19 ship images that 4.10.2 had); a record the wiki shows
// imageless keeps the previous complete version's image.
const carried = carryForwardImages(snapshot, await loadKnownImages(pool, channel));
const carriedTotal = Object.values(carried).reduce((a, b) => a + b, 0);
if (carriedTotal > 0) {
  console.warn(
    `[sync] WARNING: the wiki returned no image for ${carriedTotal} records that had one — ` +
      `carried forward from the previous version (materials ${carried.materials}, ` +
      `items ${carried.items}, locations ${carried.locations}, vehicles ${carried.vehicles})`,
  );
}

// image mime + dimensions: previous version's measurements are
// reused, only new URLs cost a header-bytes request (a carried
// image is a known URL, so it costs nothing)
const knownDims = await loadKnownImageDims(pool, channel);
const measured = await measureImages(snapshot, knownDims);
console.log(
  `[sync] image dims: ${measured.reused} reused, ${measured.fetched} fetched` +
    (measured.failed > 0 ? `, ${measured.failed} failed (left null)` : ''),
);

const result = await writeSnapshot(
  pool, snapshot, channel, trigger, 'sc-wiki-api', args.force,
  carryForwardCraftingFrom,
);
await pool.end();

if (result.status === 'noop') {
  console.log(`[sync] ${channel} ${build} already complete — no-op`);
} else {
  const counts = { added: 0, changed: 0, removed: 0 };
  for (const c of result.changes) counts[c.change] += 1;
  console.log(
    `[sync] wrote version ${result.gameVersionId} (${channel} ${build}); ` +
      `changes vs previous build: +${counts.added} ~${counts.changed} -${counts.removed}`,
  );
  for (const c of result.changes.slice(0, 40)) {
    console.log(`  ${c.change.padEnd(7)} ${c.record_type.padEnd(9)} ${c.record_uuid}`);
  }
  if (result.changes.length > 40) console.log(`  … and ${result.changes.length - 40} more`);
}
