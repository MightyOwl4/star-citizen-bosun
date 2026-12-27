import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { applyCrafting } from '../src/crafting.ts';
import { normalize, type MaterialRow, type Snapshot } from '../src/normalize.ts';
import {
  poolsOf,
  scmdbBlueprintsSchema,
  scmdbItemsSchema,
  scmdbMergedSchema,
  toCraftingData,
} from '../src/scmdb.ts';
import { blueprintPageSchema } from '../src/source.ts';
import { CRAFTING_FILTER, FILTERED_UUIDS } from '../src/sources/craftingFilter.ts';
import {
  craftingSourceOrder,
  readCrafting,
  type CraftingData,
  type CraftingSource,
} from '../src/sources/craftingSource.ts';
import { wikiToCraftingData } from '../src/sources/wikiCrafting.ts';

// the cut of SCMDB's real 5.0.0 files (see the fixture's "about")
const FR66 = 'db3f4c97-8d40-4b36-b397-452dea1594fc'; // an event pool no contract uses
const STOIC = 'bc79d07a-0752-4aae-a4f3-a04763c1e12d'; // no curves, no floors
const PARAMED = '9273312a-6572-4b09-97b7-8d885078bb4d'; // a current contract gives it
const ICEPLUNGE = '604a5d56-7fc1-4770-969f-5b35a459c32e'; // in no pool
const METAMATERIAL = '8bdcdcfb-105f-40f6-9807-4609be3e31b9'; // a mission item, filtered

async function cut(): Promise<CraftingData> {
  const raw = JSON.parse(
    await readFile(new URL('../fixtures/scmdb-5.0.0-cut.json', import.meta.url), 'utf8'),
  );
  return toCraftingData({
    blueprints: scmdbBlueprintsSchema.parse(raw.crafting_blueprints),
    items: scmdbItemsSchema.parse(raw.crafting_items),
    pools: poolsOf(scmdbMergedSchema.parse(raw.merged)),
  });
}

function material(snap: Snapshot, n: number, name: string): MaterialRow {
  const uuid = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const row: MaterialRow = {
    uuid,
    name,
    kind: 'refined',
    unit: 'scu',
    tier: null,
    category: null,
    refines_to_uuid: null,
    has_ship_mineables: false,
    has_ground_vehicle_mineables: false,
    has_harvestables: false,
    has_fps_mineables: false,
    density_g_per_cc: null,
    instability: null,
    resistance: null,
    volatility: null,
    volatility_health_decay: null,
    signature: null,
    image_url: null,
  };
  snap.materials.set(uuid, row);
  return row;
}

/** A 4.x snapshot that knows the materials and none of the blueprints. */
function olderSnapshot(): Snapshot {
  const snap = normalize('4.10.3-LIVE.1', []);
  [
    'Degnous Root', 'Feynmaline', 'Iron', 'Pressurized Ice', 'Recycled Material Composite',
    'Savrilium', 'Stileron', 'Tin', 'Tungsten', 'WiDoW',
  ].forEach((name, i) => material(snap, i + 1, name));
  return snap;
}

describe('applyCrafting — a source ahead of the snapshot', () => {
  it('adds the blueprints and products the snapshot lacks, and leaves the filter list out', async () => {
    const snap = olderSnapshot();
    const r = applyCrafting(snap, await cut());

    expect(r.source).toBe('scmdb');
    expect(r.build).toBe('5.0.0-live.13486822');
    expect(snap.blueprints.map((b) => b.uuid).sort()).toEqual([FR66, STOIC, PARAMED, ICEPLUNGE].sort());
    expect(r.addedBlueprints).toHaveLength(4);
    expect(r.filtered).toBe(1);
    expect(r.droppedBlueprints).toBe(0);

    // the row says who listed it, under the game's own record name
    const fr66 = snap.blueprints.find((b) => b.uuid === FR66)!;
    expect(fr66.key).toBe('BP_CRAFT_SHLD_GODI_S01_FR66_SCItem');
    expect(fr66.source).toBe('scmdb');
    expect(fr66.craft_time_seconds).toBeGreaterThan(0);

    // the product comes with SCMDB's description
    const product = snap.items.get(fr66.output_item_uuid)!;
    expect(product.name).toBe('FR-66');
    expect(product.source).toBe('scmdb');
    expect(product.size).toBe(1);
    expect(r.addedItems).toHaveLength(4);
    expect(snap.itemStats.some((s) => s.item_uuid === fr66.output_item_uuid)).toBe(true);

    // nothing of the filtered blueprint is written: no slot, no edge, no pool, no product
    for (const rows of [snap.blueprintSlots, snap.slotOptions, snap.ingredients, snap.rewardPools]) {
      expect(rows.some((x) => x.blueprint_uuid === METAMATERIAL)).toBe(false);
    }
    expect([...snap.items.values()].some((i) => i.name.startsWith('Metamaterial'))).toBe(false);
    // …and with it goes the only ingredient the Catalog could not name
    expect(r.droppedOptions).toBe(0);
    expect(r.incomplete).toBe(0);
  });

  it('says where each blueprint comes from', async () => {
    const snap = olderSnapshot();
    const r = applyCrafting(snap, await cut());
    const state = (uuid: string) => snap.blueprints.find((b) => b.uuid === uuid)!.source_state;

    expect(state(PARAMED)).toBe('now');
    expect(state(STOIC)).toBe('now');
    expect(state(FR66)).toBe('earlier');
    expect(state(ICEPLUNGE)).toBe('none');
    expect(r.states).toEqual({ now: 2, earlier: 1, none: 1 });

    expect(snap.rewardPools.filter((p) => p.blueprint_uuid === FR66)).toEqual([
      {
        blueprint_uuid: FR66,
        pool_name: 'BP_REWARDS_Xenothreat2_85_01',
        pool_source: 'xenothreat2rewards',
        current: false,
      },
    ]);
    expect(snap.rewardPools.find((p) => p.blueprint_uuid === PARAMED)?.current).toBe(true);
    expect(snap.craftingMeta).toMatchObject({
      scmdb_version: '5.0.0-live.13486822',
      crafting_build: '5.0.0-live.13486822',
      crafting_source: 'scmdb',
    });
  });

  it('takes a blueprint with no curves and no quality floors as it is', async () => {
    const snap = olderSnapshot();
    applyCrafting(snap, await cut());
    const slots = snap.blueprintSlots.filter((s) => s.blueprint_uuid === STOIC);
    expect(slots).toHaveLength(2);
    expect(snap.slotModifiers.filter((m) => m.blueprint_uuid === STOIC)).toHaveLength(0);
    const options = snap.slotOptions.filter((o) => o.blueprint_uuid === STOIC);
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.every((o) => !o.min_quality)).toBe(true);
  });

  it('derives ingredients from the slots, one per material', async () => {
    const snap = olderSnapshot();
    const data = await cut();
    // the same material in two slots is one ingredient, as the game lists it
    const paramed = data.blueprints.find((b) => b.uuid === PARAMED)!;
    const first = paramed.slots![0].options[0];
    paramed.slots!.push({ name: 'Again', options: [{ ...first, quantity: 0.68 }], modifiers: [] });
    applyCrafting(snap, data);

    const edges = snap.ingredients.filter((e) => e.blueprint_uuid === PARAMED);
    const uuids = edges.map((e) => e.material_uuid ?? e.item_uuid);
    expect(new Set(uuids).size).toBe(uuids.length);
    expect(edges.map((e) => e.ordinal)).toEqual(edges.map((_, i) => i));
    const doubled = edges[0];
    expect(doubled.quantity).toBeCloseTo(first.quantity + 0.68, 6);
    expect(String(doubled.quantity).length).toBeLessThan(10); // no float dust in the table
    expect(doubled.unit).toBe(first.kind === 'resource' ? 'scu' : 'count');
    // dismantle returns have one source only: the wiki
    expect(snap.dismantles).toHaveLength(0);
  });

  it('marks a blueprint incomplete when an ingredient is not in the Catalog, and invents nothing', async () => {
    const snap = olderSnapshot();
    const tin = [...snap.materials.values()].find((m) => m.name === 'Tin')!;
    snap.materials.delete(tin.uuid);
    const before = snap.materials.size;
    const r = applyCrafting(snap, await cut());

    expect(snap.materials.size).toBe(before);
    expect(r.droppedOptions).toBeGreaterThan(0);
    expect(r.incomplete).toBeGreaterThan(0);
    const short = snap.blueprints.filter((b) => b.incomplete);
    expect(short).toHaveLength(r.incomplete);
    // the blueprint is still there, with its other slots
    expect(snap.blueprintSlots.some((s) => s.blueprint_uuid === short[0].uuid)).toBe(true);
  });

  it('the flags on the row are a second opinion that only lifts', async () => {
    const snap = olderSnapshot();
    const data = await cut();
    applyCrafting(snap, data);
    // the wiki arrives later and counts a mission for the pool-less one
    snap.blueprints.find((b) => b.uuid === ICEPLUNGE)!.unlocking_missions_count = 2;
    // and SCMDB itself says one is given by default
    data.blueprints.find((b) => b.uuid === FR66)!.isAvailableByDefault = true;
    const r = applyCrafting(snap, data);
    expect(snap.blueprints.find((b) => b.uuid === ICEPLUNGE)!.source_state).toBe('now');
    expect(snap.blueprints.find((b) => b.uuid === FR66)!.source_state).toBe('now');
    expect(r.states.none).toBe(0);
    expect(r.addedBlueprints).toHaveLength(0); // a second run adds nothing
  });

  it('removes a blueprint the same source listed before and lists no more, and takes filtered ones out', async () => {
    const snap = olderSnapshot();
    const data = await cut();
    applyCrafting(snap, data, new Set());
    expect(snap.blueprints.some((b) => b.uuid === METAMATERIAL)).toBe(true);

    data.blueprints = data.blueprints.filter((b) => b.uuid !== ICEPLUNGE);
    const r = applyCrafting(snap, data);
    expect(r.removedBlueprints).toBe(1);
    expect(r.filtered).toBe(1);
    expect(snap.blueprints.map((b) => b.uuid).sort()).toEqual([FR66, STOIC, PARAMED].sort());
    for (const rows of [snap.ingredients, snap.blueprintSlots, snap.rewardPools]) {
      expect(rows.some((x) => x.blueprint_uuid === ICEPLUNGE || x.blueprint_uuid === METAMATERIAL)).toBe(false);
    }
  });

  it('keeps what is known of the pools when the source cannot say', async () => {
    const snap = olderSnapshot();
    const data = await cut();
    applyCrafting(snap, data);
    const pools = snap.rewardPools.length;
    applyCrafting(snap, { ...data, pools: null });
    expect(snap.rewardPools).toHaveLength(pools);
    expect(snap.blueprints.find((b) => b.uuid === FR66)!.source_state).toBe('earlier');
  });
});

describe('the filter list', () => {
  it('holds the ten mission items of 5.0.0, each once', () => {
    expect(CRAFTING_FILTER).toHaveLength(10);
    expect(FILTERED_UUIDS.size).toBe(10);
    expect(CRAFTING_FILTER.filter((f) => f.key.includes('CollectorMaterial'))).toHaveLength(8);
    expect(FILTERED_UUIDS.has(METAMATERIAL)).toBe(true);
  });
});

describe('the wiki as the crafting source (emergency setting)', () => {
  async function wikiSnapshot() {
    const page = blueprintPageSchema.parse(
      JSON.parse(await readFile(new URL('../fixtures/blueprints-page1.json', import.meta.url), 'utf8')),
    );
    return { page, snap: normalize(page.data[0].game_version, page.data) };
  }

  it('writes what the wiki sync always wrote: same blueprints, ingredients and returns', async () => {
    const { page, snap } = await wikiSnapshot();
    const before = {
      blueprints: structuredClone(snap.blueprints),
      ingredients: structuredClone(snap.ingredients),
      dismantles: structuredClone(snap.dismantles),
    };
    const byBp = (rows: typeof snap.ingredients) =>
      [...rows].sort((a, b) => a.blueprint_uuid.localeCompare(b.blueprint_uuid) || a.ordinal - b.ordinal);
    const r = applyCrafting(snap, wikiToCraftingData(snap.build, page.data));

    expect(r.addedBlueprints).toHaveLength(0);
    expect(r.addedItems).toHaveLength(0);
    expect(byBp(snap.ingredients)).toEqual(byBp(before.ingredients));
    expect(byBp(snap.dismantles)).toEqual(byBp(before.dismantles));
    expect(snap.blueprints.map(({ source_state: _s, incomplete: _i, ...b }) => b)).toEqual(before.blueprints);
    // no slots, no curves, no pools — and the state is the wiki's flags
    expect(snap.blueprintSlots).toHaveLength(0);
    expect(snap.rewardPools).toHaveLength(0);
    for (const b of snap.blueprints) {
      expect(b.source_state).toBe(b.is_available_by_default || b.unlocking_missions_count > 0 ? 'now' : 'none');
      expect(b.incomplete).toBe(false);
    }
    expect(snap.craftingMeta).toMatchObject({ scmdb_version: null, crafting_source: 'wiki', crafting_build: snap.build });
  });

  it('leaves slots and curves already in the snapshot alone', async () => {
    const { page, snap } = await wikiSnapshot();
    const bp = snap.blueprints[0].uuid;
    snap.blueprintSlots = [{ blueprint_uuid: bp, ordinal: 0, name: 'Frame' }];
    snap.craftingMeta = { scmdb_version: '4.9.0', dismantle_efficiency: 0.5, dismantle_time_seconds: 15 };
    applyCrafting(snap, wikiToCraftingData(snap.build, page.data));
    expect(snap.blueprintSlots).toHaveLength(1);
    expect(snap.craftingMeta).toMatchObject({ scmdb_version: '4.9.0', dismantle_efficiency: 0.5, crafting_source: 'wiki' });
  });
});

describe('the order of sources', () => {
  it('defaults to SCMDB, then the wiki', () => {
    expect(craftingSourceOrder(undefined)).toEqual(['scmdb', 'wiki']);
    expect(craftingSourceOrder(' Wiki ')).toEqual(['wiki']);
    expect(craftingSourceOrder('wiki,scmdb,wiki')).toEqual(['wiki', 'scmdb']);
    expect(() => craftingSourceOrder('scmdb,cstone')).toThrow(/unknown source/);
    expect(() => craftingSourceOrder(' , ')).toThrow(/no source/);
  });

  it('the first source that answers wins; none answering is null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const data = await cut();
      const down: CraftingSource = { name: 'scmdb', read: vi.fn(async () => null) };
      const up: CraftingSource = { name: 'wiki', read: vi.fn(async () => data) };
      const never: CraftingSource = { name: 'wiki', read: vi.fn(async () => data) };
      expect(await readCrafting('LIVE', [down, up, never])).toBe(data);
      expect(never.read).not.toHaveBeenCalled();
      expect(await readCrafting('LIVE', [down])).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });
});
