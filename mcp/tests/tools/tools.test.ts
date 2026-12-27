import { beforeEach, describe, expect, it } from 'vitest';
import { Catalog } from '../../src/catalog.ts';
import { blueprintSource, toolImpls } from '../../src/tools.ts';
import { fixtureFetch } from '../helpers.ts';
import { GV, I, M, world } from '../fixtures.ts';

const env = { supabaseUrl: 'https://db.example', anonKey: 'anon' };

let catalog: Catalog;
beforeEach(() => {
  catalog = new Catalog(env, fixtureFetch(world()));
});

describe('list_builds', () => {
  it('reports the current complete build per channel and the PU patch', async () => {
    const out = await toolImpls.list_builds(catalog);
    expect(out.current_per_channel.LIVE).toBe('4.10.1-LIVE.9999999'); // id 43 is syncing
    expect(out.current_per_channel.PTU).toBe('4.11.0-PTU.1');
    expect(out.current_pu_patch).toBe('4.10');
  });
});

describe('build resolution', () => {
  it('keys the snapshot on id AND scmdb_version', async () => {
    const build = await catalog.resolveBuild('LIVE');
    expect(build.id).toBe(GV);
    expect(build.key).toBe(`${GV}:v7`);
    expect(build.dismantleEfficiency).toBe(0.5);
  });
});

describe('find_entity', () => {
  it('finds materials, items and vehicles, stamped with the build', async () => {
    const out = await toolImpls.find_entity(catalog, { query: 'copper' });
    expect(out.build.build).toBe('4.10.1-LIVE.9999999');
    expect(out.build.crafting_data_version).toBe('v7');
    expect(out.matches[0]).toMatchObject({ kind: 'material', name: 'Copper' });
  });

  it('collapses ship variants to the base hull', async () => {
    const out = await toolImpls.find_entity(catalog, { query: 'cutter', kinds: ['vehicle'] });
    const names = out.matches.map((m) => (m as { name: string }).name);
    expect(names).toEqual(['Cutter']);
  });

  it('hides placeholder and gem-duplicate items', async () => {
    const placeholder = await toolImpls.find_entity(catalog, { query: 'placeholder', kinds: ['item'] });
    expect(placeholder.matches).toHaveLength(0);
    const hadanite = await toolImpls.find_entity(catalog, { query: 'hadanite' });
    expect(hadanite.matches.map((m) => (m as { kind: string }).kind)).toEqual(['material']);
  });
});

describe('list_materials', () => {
  it('answers set-level obtainability in one call, blacklist-aware', async () => {
    const out = await toolImpls.list_materials(catalog);
    expect(out.count).toBe(4);
    const byName = Object.fromEntries(out.materials.map((m) => [m.name, m]));
    // Steel is in the pistol's dismantle returns and not blacklisted.
    expect(byName['Steel'].dismantle).toBe('yes');
    // Copper is in returns BUT blacklisted — never recovered.
    expect(byName['Copper'].dismantle).toBe('blacklisted');
    expect(byName['Copper'].mined).toBe(true);
    expect(byName['Copper'].shop_q0).toBe(true);
    expect(byName['Sadaryx (Gem)'].dismantle).toBe('none');
    expect(byName['Sadaryx (Gem)'].has_field_notes).toBe(true);
    expect(out.legend).toMatch(/KNOWN DATA GAPS/);
  });

  it('filters by kind', async () => {
    const out = await toolImpls.list_materials(catalog, { kind: 'gem' });
    expect(out.materials.map((m) => m.name).sort()).toEqual(['Hadanite', 'Sadaryx (Gem)']);
  });
});

describe('material_sources', () => {
  it('builds the inverse dismantle index with quantities', async () => {
    const out = (await toolImpls.material_sources(catalog, { material: 'steel' })) as Record<string, unknown>;
    const s = out.sources as { dismantling: { obtainable: boolean; from_items: { item: string; quantity: number }[] }; refining: { refined_from: string[] } };
    expect(s.dismantling.obtainable).toBe(true);
    expect(s.dismantling.from_items).toEqual([{ item: 'Scourge Pistol', quantity: 1, unit: 'scu' }]);
    expect(s.refining.refined_from).toEqual(['Copper']);
  });

  it('a blacklisted material reads as not obtainable by dismantling', async () => {
    const out = (await toolImpls.material_sources(catalog, { material: 'copper' })) as Record<string, unknown>;
    const s = out.sources as { dismantling: { obtainable: boolean; note: string }; mining: { locations: number; top: string[] } };
    expect(s.dismantling.obtainable).toBe(false);
    expect(s.dismantling.note).toMatch(/blacklist/);
    expect(s.mining.top[0]).toBe('Daymar');
  });
});

describe('get_material', () => {
  it('returns tiers with outlier notes and the refining target', async () => {
    const out = await toolImpls.get_material(catalog, { material: 'copper' });
    expect(out).toMatchObject({ name: 'Copper', refines_to: 'Steel' });
    const kinds = (out as { quality_tiers: { kind: string }[] }).quality_tiers.map((t) => t.kind);
    expect(kinds).toEqual(['shop', 'dismantle', 'gradation']);
  });

  it('offers candidates when ambiguous instead of failing', async () => {
    const out = await toolImpls.get_material(catalog, { material: 'xyzzy' });
    expect(out).toHaveProperty('error');
  });

  it('attaches curated field notes where the wiki data has gaps', async () => {
    const out = (await toolImpls.get_material(catalog, { material: 'sadaryx' })) as Record<string, unknown>;
    const fn = out.field_notes as { curated: string; notes: string[] };
    expect(fn.notes.join(' ')).toMatch(/Rockbreaker/);
    const wtf = (await toolImpls.where_to_find(catalog, { material: 'sadaryx' })) as Record<string, unknown>;
    expect(wtf.field_notes).toBeDefined();
  });
});

describe('get_blueprint', () => {
  it('returns the slot model with default inputs, modifiers and dismantle preview', async () => {
    const out = (await toolImpls.get_blueprint(catalog, { item: 'scourge pistol' })) as Record<string, unknown>;
    expect(out.item).toBe('Scourge Pistol');
    expect(out.craft_time_seconds).toBe(60);
    const slots = out.slots as {
      slot: string;
      inputs: { name: string; default?: boolean }[];
      quality_modifiers: { property: string }[];
    }[];
    expect(slots.map((s) => s.slot)).toEqual(['Casing', 'Core']);
    expect(slots[0].inputs[0]).toMatchObject({ name: 'Steel', default: true, min_quality: 100 });
    expect(slots[1].inputs.map((i) => i.name)).toEqual(['Pistol Frame', 'Copper']);
    expect(slots[0].quality_modifiers[0].property).toBe('Damage');
    const returns = out.dismantle_returns as { name: string; blacklisted?: boolean }[];
    expect(returns.find((r) => r.name === 'Copper')?.blacklisted).toBe(true);
    expect(returns.find((r) => r.name === 'Steel')?.blacklisted).toBeUndefined();
    // 073: where the blueprint comes from rides the same answer
    expect(out.source).toMatchObject({ state: 'now', given_by: ['default'] });
  });
});

describe('blueprintSource (073)', () => {
  const bp = (source_state: 'now' | 'earlier' | 'none' | null, missions = 0, byDefault = false) => ({
    source_state,
    unlocking_missions_count: missions,
    is_available_by_default: byDefault,
  });

  it('names what gives a blueprint today', () => {
    expect(blueprintSource(bp('now', 2), [{ pool_source: 'blueprintmissionpools', current: true }])).toMatchObject({
      state: 'now',
      given_by: ['missions'],
    });
    expect(blueprintSource(bp('now'), [{ pool_source: 'collectorwikelo', current: true }]).given_by).toEqual([
      "Wikelo's trades",
    ]);
  });

  it('says plainly that an earlier reward cannot be earned today', () => {
    const s = blueprintSource(bp('earlier'), [{ pool_source: 'xenothreat2rewards', current: false }]);
    expect(s.state).toBe('earlier');
    expect(s.given_by).toEqual(['the XenoThreat event']);
    expect(s.note).toMatch(/nobody can earn it today/);
  });

  it('no known source is not something to earn; an unnamed grouping is not guessed', () => {
    expect(blueprintSource(bp('none')).note).toMatch(/NO KNOWN SOURCE/);
    expect(blueprintSource(bp('earlier'), [{ pool_source: 'ors', current: false }]).given_by).toEqual([]);
  });

  it('a snapshot written before the state existed falls back to the mission count', () => {
    expect(blueprintSource(bp(null, 3)).state).toBe('now');
    expect(blueprintSource(bp(null, 0)).state).toBe('none');
  });
});

describe('crafting_cost', () => {
  it('recurses through intermediate crafts using default slot options', async () => {
    const out = (await toolImpls.crafting_cost(catalog, { item: 'scourge pistol' })) as Record<string, unknown>;
    // Pistol = 2 Steel + 1 Frame; Frame = 1.5 Copper. Alternate copper option ignored.
    expect(out.raw_materials_scu).toEqual([
      { name: 'Copper', quantity: 1.5 },
      { name: 'Steel', quantity: 2 },
    ]);
    expect(out.intermediate_crafts).toEqual([{ name: 'Pistol Frame', quantity: 1 }]);
    expect(out.total_craft_time_seconds).toBe(90);
  });

  it('scales by quantity', async () => {
    const out = (await toolImpls.crafting_cost(catalog, { item: I.pistol, quantity: 4 })) as Record<string, unknown>;
    expect(out.raw_materials_scu).toEqual([
      { name: 'Copper', quantity: 6 },
      { name: 'Steel', quantity: 8 },
    ]);
    expect(out.total_craft_time_seconds).toBe(360);
  });

  it('reports an uncraftable item plainly', async () => {
    const out = await toolImpls.crafting_cost(catalog, { item: 'hadanite' });
    expect(out).toHaveProperty('error');
  });
});

describe('craft_outcome', () => {
  it('predicts the item percent from per-slot qualities, defaulting q500', async () => {
    const out = (await toolImpls.craft_outcome(catalog, {
      item: 'scourge pistol',
      inputs: [{ slot: 'Casing', quality: 800 }],
    })) as Record<string, unknown>;
    expect(out.average_input_quality).toBe(650); // (800 + assumed 500) / 2
    expect(out.predicted_item_percent).toBe(26);
    expect(out.assumed_slots).toEqual(['Core']);
    const slots = out.slots as { slot: string; stat_effects: { property: string; effect: string }[] }[];
    const casing = slots.find((s) => s.slot === 'Casing')!;
    expect(casing.stat_effects[0].property).toBe('Damage');
    expect(casing.stat_effects[0].effect).toBe('+6.8%');
  });

  it('flags inputs below the slot min_quality floor', async () => {
    const out = (await toolImpls.craft_outcome(catalog, {
      item: 'scourge pistol',
      inputs: [{ slot: 'Casing', quality: 50 }],
    })) as Record<string, unknown>;
    const slots = out.slots as { slot: string; violates_min_quality?: number }[];
    expect(slots.find((s) => s.slot === 'Casing')?.violates_min_quality).toBe(100);
  });
});

describe('dismantle_returns', () => {
  it('flags blacklisted materials and carries the quality rules', async () => {
    const out = (await toolImpls.dismantle_returns(catalog, { item: 'scourge pistol' })) as Record<string, unknown>;
    expect(out.dismantle_efficiency).toBe(0.5);
    const returns = out.returns as { name: string; blacklisted?: boolean }[];
    expect(returns.find((r) => r.name === 'Copper')?.blacklisted).toBe(true);
    expect(String(out.quality_rules)).toMatch(/INPUT|q500/);
  });
});

describe('where_to_find', () => {
  it('sorts locations by probability and joins deposits with their sites', async () => {
    const out = (await toolImpls.where_to_find(catalog, { material: 'copper' })) as Record<string, unknown>;
    const locations = out.locations as { location: string; probability: number }[];
    expect(locations[0]).toMatchObject({ location: 'Daymar', probability: 0.8 });
    expect(out.shop_stock).toMatch(/q0/);
    const deposits = out.deposits as { deposit: string; found_at: string[] }[];
    expect(deposits[0]).toMatchObject({ deposit: 'Igneous Cluster', found_at: ['Daymar'] });
    expect((out.harvest as { ship_mineable: boolean }).ship_mineable).toBe(true);
  });
});

describe('price_estimate', () => {
  it('answers per exact quality, tie to the higher quality', async () => {
    const out = (await toolImpls.price_estimate(catalog, { material: 'copper', quality: 906 })) as Record<string, unknown>;
    expect(out.estimate_quality).toBe(907);
    expect(out.price_per_scu).toBe(1200);
    // 064: an estimate written before the unit columns is per SCU
    expect(out).toMatchObject({ unit: 'scu', unit_price: 1200 });
    expect(out.rules).toMatch(/aUEC per SCU/);
    expect((out.build as { build: string }).build).toBe('4.10.1-LIVE.9999999');
    expect(out.reliable).toBe(true);
    expect(out.evidence).toMatch(/listings/);
  });

  it('surfaces the unreliable flag with its reason and benchmark', async () => {
    const out = (await toolImpls.price_estimate(catalog, { material: M.copper, quality: 970 })) as Record<string, unknown>;
    expect(out.reliable).toBe(false);
    expect(out.warning).toMatch(/1 listing/);
    expect(out.based_on).toMatch(/benchmark: 40 days across 3 patches/);
    expect(out.long_term_benchmark_per_scu).toBe(1900);
    expect(out.long_term_benchmark).toBe(1900);
  });

  it('064: a piece good answers per piece and never offers a per-SCU price', async () => {
    const out = (await toolImpls.price_estimate(catalog, { material: 'copper', quality: 907, operation: 'buy' })) as Record<string, unknown>;
    expect(out).toMatchObject({ unit: 'piece', unit_price: 900, long_term_benchmark: 850 });
    expect(out.price_per_scu).toBeUndefined();
    expect(out.long_term_benchmark_per_scu).toBeUndefined();
    expect(out.rules).toMatch(/aUEC per piece/);
  });

  it('never crosses brackets: an empty bracket is an error, not a smoothed answer', async () => {
    const out = (await toolImpls.price_estimate(catalog, { material: 'copper', quality: 650 })) as Record<string, unknown>;
    expect(out.error).toMatch(/never cross brackets/);
    expect(out.available).toBeDefined();
  });
});
