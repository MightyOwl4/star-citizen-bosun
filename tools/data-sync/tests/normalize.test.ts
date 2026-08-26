import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import {
  blueprintPageSchema,
  commodityDetailResponseSchema,
  commodityPageSchema,
  itemPageSchema,
  locationPageSchema,
  vehiclePageSchema,
} from '../src/source.ts';
import {
  applyCommodityCatalog,
  classifyItems,
  enrich,
  extractMiningData,
  extractQualityTiers,
  extractSpecialQualityTiers,
  materialCategory,
  extractItemPorts,
  mergeCatalogItems,
  normalize,
  normalizeLocations,
  normalizeVehicles,
  type ItemRow,
  type Snapshot,
} from '../src/normalize.ts';

async function fixturePage() {
  const raw = JSON.parse(
    await readFile(new URL('../fixtures/blueprints-page1.json', import.meta.url), 'utf8'),
  );
  return blueprintPageSchema.parse(raw);
}

describe('source schema', () => {
  it('parses the real page-1 fixture', async () => {
    const page = await fixturePage();
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.meta.total).toBeGreaterThan(1000);
  });
});

describe('normalize', () => {
  it('builds a consistent snapshot from the fixture', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);

    expect(snap.blueprints.length).toBe(page.data.length);
    // Every ingredient references a stubbed material or item of the snapshot
    for (const e of snap.ingredients) {
      if (e.kind === 'resource') {
        expect(e.material_uuid && snap.materials.has(e.material_uuid)).toBe(true);
        expect(e.unit).toBe('scu');
      } else {
        expect(e.item_uuid && snap.items.has(e.item_uuid)).toBe(true);
        expect(e.unit).toBe('count');
      }
      expect(e.quantity).toBeGreaterThan(0);
    }
    // Known record: Omnisky III Cannon = 0.36 SCU Agricium + 7 Hadanite + 7 Dolivine
    const omnisky = page.data.find((b) => b.output_name === 'Omnisky III Cannon');
    if (omnisky) {
      const edges = snap.ingredients.filter((e) => e.blueprint_uuid === omnisky.uuid);
      expect(edges).toHaveLength(3);
      expect(edges.filter((e) => e.kind === 'resource')).toHaveLength(1);
      expect(edges.find((e) => e.kind === 'resource')?.quantity).toBeCloseTo(0.36);
    }
  });

  it('normalizes locations, scrubbing placeholder parents', async () => {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/locations-page1.json', import.meta.url), 'utf8'),
    );
    const page = locationPageSchema.parse(raw);
    // source lists contain duplicates — feeding the page twice must
    // still yield unique rows
    const rows = normalizeLocations([...page.data, ...page.data]);
    expect(rows.length).toBe(new Set(page.data.map((d) => d.uuid)).size);
    for (const row of rows) {
      expect(row.name).toBeTruthy();
      expect(row.parent_name ?? '').not.toContain('UNINITIALIZED');
    }
    const aberdeen = rows.find((r) => r.name === 'Aberdeen');
    expect(aberdeen?.classification).toBe('Moon');
    expect(aberdeen?.system).toBe('Stanton System');
    // list payloads carry no amenities → no storage flags yet
    expect(rows.every((r) => !r.has_storage && r.amenities.length === 0)).toBe(true);
  });

  it('derives has_storage from the QT feature list (amenities)', async () => {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/locations-page1.json', import.meta.url), 'utf8'),
    );
    const [a, b, c] = locationPageSchema.parse(raw).data;
    const rows = normalizeLocations([
      // station-like: freight elevator + hangar → storage
      { ...a, amenities: [{ name: 'Commodity Trading - Freight Elevator' }, { name: 'Hangar L' }] },
      // clinic-like: shops/medical only → no storage
      { ...b, amenities: [{ name: 'Clinic' }, { name: 'Buy Armor' }] },
      // outpost with just a pad → storage
      { ...c, amenities: [{ name: 'Landing Pad M' }] },
    ]);
    const by = new Map(rows.map((r) => [r.uuid, r]));
    expect(by.get(a.uuid)?.has_storage).toBe(true);
    expect(by.get(a.uuid)?.amenities).toEqual([
      'Commodity Trading - Freight Elevator',
      'Hangar L',
    ]);
    expect(by.get(b.uuid)?.has_storage).toBe(false);
    expect(by.get(c.uuid)?.has_storage).toBe(true);
  });

  it('a primary residence is storage even with an empty amenity list (vocab override)', async () => {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/locations-page1.json', import.meta.url), 'utf8'),
    );
    const [a, b] = locationPageSchema.parse(raw).data;
    const rows = normalizeLocations([
      // the wiki has no amenities for the Nyx service stations
      { ...a, name: "People's Service Station Alpha", amenities: [] },
      // a look-alike name is not on the list
      { ...b, name: "People's Service Station Omega", amenities: [] },
    ]);
    const by = new Map(rows.map((r) => [r.uuid, r]));
    expect(by.get(a.uuid)?.has_storage).toBe(true);
    expect(by.get(b.uuid)?.has_storage).toBe(false);
  });

  it('applyCommodityCatalog adds raw+refined forms with links', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/commodities-page1.json', import.meta.url), 'utf8'),
    );
    const list = commodityPageSchema.parse(raw).data;
    // Detail fixtures: the real Agricium ore↔metal pair
    const ore = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
      ),
    ).data;
    const refined = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(
          new URL('../fixtures/commodity-refined-sample.json', import.meta.url),
          'utf8',
        ),
      ),
    ).data;
    applyCommodityCatalog(snap, [...list, refined, ore]);

    const oreRow = snap.materials.get(ore.uuid)!;
    expect(oreRow.kind).toBe('raw_resource');
    expect(oreRow.tier).toBe('uncommon');
    expect(oreRow.refines_to_uuid).toBe(refined.uuid);
    // ship-vs-hand mineable flags carried through from the source
    expect(oreRow.has_ship_mineables).toBe(ore.has_ship_mineables);
    // category taxonomy from the display-name suffix
    expect(oreRow.category).toBe('Ore'); // "Agricium (Ore) (UnrefinedOres)"
    expect(snap.materials.get(refined.uuid)!.category).toBe('Metal');
    const refinedRow = snap.materials.get(refined.uuid)!;
    expect(refinedRow.kind).toBe('refined'); // has raw_versions
    // Every catalog entry landed; all materials measured in SCU
    for (const c of list) expect(snap.materials.has(c.uuid)).toBe(true);
    for (const m of snap.materials.values()) expect(m.unit).toBe('scu');
    // List-page mineables classify as raw resources
    for (const c of list.filter((x) => x.is_mineable)) {
      expect(snap.materials.get(c.uuid)!.kind).toBe('raw_resource');
    }
  });

  it('materialCategory reads the display-name suffix taxonomy', () => {
    expect(materialCategory('Aphorite (Mineral)')).toBe('Mineral');
    expect(materialCategory('Carinite (Pure) (Mineral)')).toBe('Mineral');
    expect(materialCategory('Agricium (Ore) (UnrefinedOres)')).toBe('Ore');
    expect(materialCategory('Bluemoon Fungus (Organic)')).toBe('Organic');
    expect(materialCategory('Plain Name')).toBeNull();
    expect(materialCategory(null)).toBeNull();
  });

  it('extracts per-ore quality tiers matching the 8-bracket model', async () => {
    const ore = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
      ),
    ).data;
    const tiers = extractQualityTiers([ore]);
    // Agricium (Ore) union across all its deposit locations: the eight
    // per-bracket constants (user-supplied model, source-verified)
    const agricium = tiers.filter((t) => t.material_uuid === ore.uuid);
    expect(agricium.map((t) => t.quality_value)).toEqual([
      346, 588, 667, 796, 852, 943, 971, 1000,
    ]);
    expect(agricium.map((t) => t.tier_index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(agricium[0].bracket_min).toBe(0);
    expect(agricium[0].bracket_max).toBe(399);
    expect(agricium[7].bracket_min).toBe(999);
    // every extracted value sits inside its bracket
    for (const t of tiers) {
      expect(t.quality_value).toBeGreaterThanOrEqual(t.bracket_min);
      expect(t.quality_value).toBeLessThanOrEqual(t.bracket_max);
    }
  });

  it('extractMiningData: scalars, odds, deposits; unknown refs dropped', async () => {
    const ore = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
      ),
    ).data;
    const snap = normalize('t', []);
    applyCommodityCatalog(snap, [ore]);

    const loc0 = ore.locations.find((l) => l.uuid)!;
    snap.locations = [
      {
        uuid: loc0.uuid!,
        name: 'known location',
        slug: null,
        classification: null,
        designation: null,
        system: null,
        parent_uuid: null,
        parent_name: null,
        has_resources: true,
        has_storage: false,
        amenities: [],
        image_url: null,
      },
    ];
    const dropped = extractMiningData(snap, [ore]);

    // exactly the one known location produced an odds row
    expect(snap.odds).toHaveLength(1);
    expect(snap.odds[0]).toMatchObject({
      material_uuid: ore.uuid,
      location_uuid: loc0.uuid,
      group_probability: loc0.group_probability,
      quality_min: loc0.quality_min,
      quality_max: loc0.quality_max,
    });
    // its rock archetypes landed, and every constituent row references a
    // material known to the snapshot (FR-025)
    expect(snap.deposits.length).toBeGreaterThan(0);
    expect(snap.depositLocations.every((d) => d.location_uuid === loc0.uuid)).toBe(true);
    for (const dm of snap.depositMaterials) {
      expect(snap.materials.has(dm.material_uuid)).toBe(true);
    }
    // the other ~dozens of source locations were dropped as unknown
    expect(dropped.droppedLocations).toBeGreaterThan(0);
  });

  it('enrich layers item details onto stubs', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const someItem = [...snap.items.keys()][0];
    enrich(
      snap,
      new Map([
        [
          someItem,
          {
            uuid: someItem,
            name: 'X',
            class_name: 'cls',
            class: 'Competition',
            grade: 'A',
            size: 2,
            type_label: 'Power Plant',
            sub_type_label: 'Power',
            type: null,
            sub_type: null,
            rarity: 'Rare',
            personal_weapon: null,
            vehicle_weapon: null,
            ports: [],
            resource_container: {
              default_composition: [
                { weight: 1, commodity: { uuid: '3e5fdc37-cb59-4fd3-8168-e3c538ab9722' } },
              ],
            },
            images: [{ original_url: 'http://o', thumbnail_url: 'http://t' }],
          },
        ],
      ]),
    );
    const row = snap.items.get(someItem)!;
    expect(row.rarity).toBe('Rare');
    expect(row.image_url).toBe('http://t');
    expect(row.commodity_uuid).toBe('3e5fdc37-cb59-4fd3-8168-e3c538ab9722');
    // identity fields (004): detail values win over blueprint stubs
    expect(row.classifier).toBe('Competition');
    expect(row.grade).toBe('A');
    expect(row.size).toBe(2);
    expect(row.type_label).toBe('Power Plant');
  });

  it('classifyItems re-derives the {type, subtype, class} taxonomy', () => {
    const item = (uuid: string, over: Partial<ItemRow>): [string, ItemRow] => [
      uuid,
      {
        uuid,
        name: uuid,
        class: null,
        type: null,
        sub_type: null,
        grade: null,
        rarity: null,
        commodity_uuid: null,
        size: null,
        classifier: null,
        type_label: null,
        sub_type_label: null,
        image_url: null,
        image_width: null,
        image_height: null,
        image_mime: null,
        ...over,
      },
    ];
    const snap = {
      items: new Map([
        item('torso', { type: 'Char_Armor_Torso', sub_type: 'Heavy', type_label: 'Torso (Armor)', sub_type_label: 'Heavy', grade: '1' }),
        item('pack', { type: 'Char_Armor_Backpack', sub_type: 'LightArmor' }),
        item('helmet', { type: 'Char_Armor_Helmet', sub_type: 'Helmet' }),
        item('shirt', { type: 'Char_Clothing_Torso_0', sub_type: 'UNDEFINED' }),
        item('rifle', {
          type: 'WeaponPersonal',
          sub_type: 'Large',
          weapon_type: 'Sniper Rifle',
          weapon_class: 'Ballistic',
        }),
        item('pistol', { type: 'WeaponPersonal', sub_type: 'Small' }),
        item('lasgun', {
          type: 'WeaponPersonal',
          weapon_type: 'SMG',
          weapon_class: 'Energy (Laser)',
        }),
        item('mag', { type: 'WeaponAttachment', sub_type: 'Magazine' }),
        item('shipgun', { type: 'WeaponGun', sub_type: 'Gun', weapon_type: 'Ballistic Cannon' }),
        item('miner', { type: 'WeaponMining', sub_type: 'Gun', weapon_type: 'Mining Laser' }),
        item('qdrive', { type: 'QuantumDrive', sub_type: 'UNDEFINED', classifier: 'Stealth', grade: 'B' }),
        item('mystery', { type: 'HoverQuad', type_label: 'Hover Quad' }),
      ]),
    } as unknown as Snapshot;

    const unmapped = classifyItems(snap);

    const get = (uuid: string) => {
      const r = snap.items.get(uuid)!;
      return [r.type_label, r.sub_type_label, r.classifier];
    };
    expect(get('torso')).toEqual(['Armor', 'Torso', 'Heavy']);
    expect(get('pack')).toEqual(['Armor', 'Backpack', 'Light']);
    // "Helmet" as an armor sub_type is upstream noise, not a class
    expect(get('helmet')).toEqual(['Armor', 'Helmet', null]);
    expect(get('shirt')).toEqual(['Clothing', 'Shirt', null]);
    // Weapon = FPS only, identified by the wiki's personal_weapon section
    expect(get('rifle')).toEqual(['Weapon', 'Sniper Rifle', 'Ballistic']);
    // no detail fetched → still a Weapon, identity honestly unknown
    expect(get('pistol')).toEqual(['Weapon', null, null]);
    // "Energy (Laser)" and bare "Laser" are the same upstream flavor
    expect(get('lasgun')).toEqual(['Weapon', 'SMG', 'Laser']);
    expect(get('mag')).toEqual(['Weapon', 'Magazine', null]);
    // ship-mounted weapons live under Ship Component; "Ballistic Cannon"
    // splits into class + kind
    expect(get('shipgun')).toEqual(['Ship Component', 'Cannon', 'Ballistic']);
    expect(get('miner')).toEqual(['Ship Component', 'Mining Laser', null]);
    expect(get('qdrive')).toEqual(['Ship Component', 'Quantum Drive', 'Stealth']);
    // numeric blueprint-stub grades are junk; letter grades survive
    expect(snap.items.get('torso')!.grade).toBeNull();
    expect(snap.items.get('qdrive')!.grade).toBe('B');
    // unknown raw types keep their wiki labels and get reported
    expect(get('mystery')).toEqual(['Hover Quad', null, null]);
    expect([...unmapped]).toEqual([['HoverQuad', 1]]);
  });
});

// ---- special quality tiers (018) ------------------------------------

describe('extractSpecialQualityTiers', () => {
  it('derives the q500 set from resource-kind dismantle returns', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const counts = extractSpecialQualityTiers(snap, []);

    const rows = snap.qualityTiers.filter((t) => t.kind === 'dismantle');
    expect(rows.length).toBe(counts.dismantle);
    expect(counts.shop).toBe(0);
    expect(counts.blacklistOverlap).toBe(0);
    // fixture-verified set: the wiki's returns already exclude the
    // blacklisted mats (gems, Quantainium never come back)
    const names = rows.map((t) => snap.materials.get(t.material_uuid)!.name).sort();
    expect(names).toEqual([
      'Agricium', 'Borase', 'Copper', 'Gold', 'Iron', 'Titanium', 'Torite', 'Tungsten',
    ]);
    for (const t of rows) {
      expect(t).toMatchObject({
        tier_index: -1, quality_value: 500, bracket_min: 500, bracket_max: 500,
      });
    }
    // deterministic ordering: sorted by material uuid
    const uuids = rows.map((t) => t.material_uuid);
    expect(uuids).toEqual([...uuids].sort());
  });

  it('gives every catalog commodity a q0 shop row; stubs and unknowns none', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/commodities-page1.json', import.meta.url), 'utf8'),
    );
    const list = commodityPageSchema.parse(raw).data;
    applyCommodityCatalog(snap, list);

    // duplicated + unknown uuids: dedupe and the materials guard both hold
    const counts = extractSpecialQualityTiers(snap, [
      ...list.map((c) => c.uuid),
      ...list.map((c) => c.uuid),
      '00000000-0000-0000-0000-000000000000',
    ]);
    expect(counts.shop).toBe(list.length);
    const shopByUuid = new Map(
      snap.qualityTiers.filter((t) => t.kind === 'shop').map((t) => [t.material_uuid, t]),
    );
    expect(shopByUuid.size).toBe(list.length);
    for (const c of list) {
      expect(shopByUuid.get(c.uuid)).toMatchObject({
        tier_index: -2, quality_value: 0, bracket_min: 0, bracket_max: 0,
      });
    }
    // blueprint-stub-only materials (not in the catalog) got nothing
    for (const t of shopByUuid.values()) {
      expect(list.some((c) => c.uuid === t.material_uuid)).toBe(true);
    }
  });

  it('warns on a blacklist overlap but keeps the q500 row (wiki wins)', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const returned = snap.dismantles.find((e) => e.kind === 'resource')!.material_uuid!;
    snap.dismantleBlacklist = [returned];

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const counts = extractSpecialQualityTiers(snap, []);
      expect(counts.blacklistOverlap).toBe(1);
      expect(warn).toHaveBeenCalledOnce();
      expect(
        snap.qualityTiers.some(
          (t) => t.kind === 'dismantle' && t.material_uuid === returned,
        ),
      ).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it('coexists with the gradation ladder without touching it', async () => {
    const ore = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
      ),
    ).data;
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    applyCommodityCatalog(snap, [ore]);
    snap.qualityTiers = extractQualityTiers([ore]);
    const counts = extractSpecialQualityTiers(snap, [ore.uuid]);

    const gradation = snap.qualityTiers.filter(
      (t) => t.kind === 'gradation' && t.material_uuid === ore.uuid,
    );
    expect(gradation.map((t) => t.quality_value)).toEqual([
      346, 588, 667, 796, 852, 943, 971, 1000,
    ]);
    expect(counts.shop).toBe(1);
    const oreRows = snap.qualityTiers.filter((t) => t.material_uuid === ore.uuid);
    // tier_index stays unique per material — the PK holds
    expect(new Set(oreRows.map((t) => t.tier_index)).size).toBe(oreRows.length);
  });
});

// ---- vehicles (013) -------------------------------------------------

describe('normalizeVehicles', () => {
  async function vehiclesFixture() {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/vehicles-page1.json', import.meta.url), 'utf8'),
    );
    return vehiclePageSchema.parse(raw);
  }

  it('parses the real vehicles fixture', async () => {
    const page = await vehiclesFixture();
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.meta.last_page).toBeGreaterThan(0);
  });

  it('normalizes identity, labels, insurance, and µSCU inventory', async () => {
    const page = await vehiclesFixture();
    const { vehicles } = normalizeVehicles(page.data);
    const stalker = vehicles.find((v) => v.name === 'Avenger Stalker')!;
    expect(stalker.manufacturer_code).toBe('AEGS');
    expect(stalker.manufacturer_name).toBe('Aegis Dynamics');
    // localized objects collapse to en_EN
    expect(stalker.size_label).toBe('small');
    expect(stalker.production_status).toBe('flight-ready');
    // 710000 µSCU → 0.71 SCU
    expect(stalker.personal_inventory_scu).toBeCloseTo(0.71);
    expect(stalker.insurance_claim_time).toBeGreaterThan(0);
    expect(stalker.speed_scm).toBeGreaterThan(0);
    expect(stalker.image_url).toMatch(/^https?:/);
  });

  it('captures ports with default equipment and flattens stat blocks', async () => {
    const page = await vehiclesFixture();
    const { vehicles, ports, stats } = normalizeVehicles(page.data);
    const uuid = vehicles[0].uuid;
    const vPorts = ports.filter((p) => p.vehicle_uuid === uuid);
    expect(vPorts.length).toBeGreaterThan(0);
    expect(vPorts.some((p) => p.equipped_item_uuid !== null)).toBe(true);
    // ordinals are unique per vehicle (the PK)
    expect(new Set(vPorts.map((p) => p.ordinal)).size).toBe(vPorts.length);

    const vStats = stats.filter((s) => s.vehicle_uuid === uuid);
    expect(vStats.find((s) => s.grp === 'speed' && s.key === 'scm')?.num).toBeGreaterThan(0);
    // nested paths join with dots; arrays are skipped
    expect(vStats.some((s) => s.key.includes('.'))).toBe(true);
    expect(vStats.every((s) => s.num !== null || s.text !== null)).toBe(true);
    // stat keys are unique per (vehicle, grp) — the PK
    const keys = vStats.map((s) => `${s.grp}|${s.key}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('dedupes repeated uuids (paging overlap safety)', async () => {
    const page = await vehiclesFixture();
    const { vehicles } = normalizeVehicles([...page.data, ...page.data]);
    expect(vehicles.length).toBe(page.data.length);
  });
});

describe('mergeCatalogItems (027)', () => {
  it('adds listed components the blueprint pass never saw, without touching known rows', async () => {
    const page = itemPageSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/items-shield-page1.json', import.meta.url), 'utf8'),
      ),
    );
    const snapshot = normalize('4.9.0', (await fixturePage()).data);
    const before = snapshot.items.size;
    // pretend the first shield is already a blueprint output with its own name
    const known = page.data[0];
    snapshot.items.set(known.uuid, { ...[...snapshot.items.values()][0], uuid: known.uuid, name: 'KNOWN', type: 'Shield' });
    const added = mergeCatalogItems(snapshot, page.data);
    expect(added.size).toBe(page.data.length - 1);
    expect(added.has(known.uuid)).toBe(false);
    expect(snapshot.items.get(known.uuid)?.name).toBe('KNOWN');
    expect(snapshot.items.size).toBe(before + page.data.length);
    const akura = snapshot.items.get(page.data[1].uuid)!;
    expect(akura).toMatchObject({ type: 'Shield', size: 2, grade: 'C', classifier: 'Civilian' });
    expect(akura.image_url).toBeTruthy();
  });
});

describe('nested ports (027b)', () => {
  it('flattens the port tree pre-order with parent and depth, skipping untyped bone ports', async () => {
    const page = vehiclePageSchema.parse(
      JSON.parse(await readFile(new URL('../fixtures/vehicles-page1.json', import.meta.url), 'utf8')),
    );
    const rec = structuredClone(page.data[0]);
    rec.ports = [
      { name: 'hardpoint_mining_cab', editable: false, type: 'UtilityTurret', sub_type: 'MannedTurret', sizes: { min: 4, max: 4 }, equipped_item_uuid: null, equipped_item: { name: 'Manned Turret' },
        ports: [
          { name: 'hardpoint_weapon_mining', editable: true, type: 'WeaponMining', sub_type: 'Gun', sizes: { min: 2, max: 2 }, equipped_item_uuid: null, equipped_item: { name: 'Arbor MH2' },
            ports: [{ name: 'BONE_ItemPort_Consumable_1', editable: true, type: '', sub_type: '', sizes: null, equipped_item_uuid: null, equipped_item: null, ports: [] }] },
        ] },
      { name: 'hardpoint_shield', editable: true, type: 'Shield', sub_type: null, sizes: { min: 1, max: 1 }, equipped_item_uuid: null, equipped_item: null, ports: [] },
    ];
    const { ports } = normalizeVehicles([rec]);
    expect(ports.map((p) => [p.ordinal, p.parent_ordinal, p.depth, p.port_type])).toEqual([
      [0, null, 0, 'UtilityTurret'],
      [1, 0, 1, 'WeaponMining'],
      [2, null, 0, 'Shield'],
    ]);
  });

  it('extracts a mining laser\'s module slots as item ports', async () => {
    const page = itemPageSchema.parse(
      JSON.parse(await readFile(new URL('../fixtures/items-mininglaser-page1.json', import.meta.url), 'utf8')),
    );
    const ports = extractItemPorts(page.data);
    expect(ports.length).toBe(4);
    expect(ports[0]).toMatchObject({ item_uuid: page.data[0].uuid, ordinal: 0, port_type: 'MiningModifier', editable: true });
    expect(ports.filter((p) => p.item_uuid === page.data[0].uuid).map((p) => p.ordinal)).toEqual([0, 1]);
  });
});
