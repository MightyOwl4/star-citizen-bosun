import { beforeEach, describe, expect, it } from 'vitest';
import { Catalog } from '../../src/catalog.ts';
import { fittingImpls, loadoutPorts } from '../../src/fitting.ts';
import { fixtureFetch } from '../helpers.ts';
import { C, world } from '../fixtures.ts';

const env = { supabaseUrl: 'https://db.example', anonKey: 'anon' };

let catalog: Catalog;
beforeEach(() => {
  catalog = new Catalog(env, fixtureFetch(world()));
});

const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe('ship_ports', () => {
  it('groups a hull\'s component ports with size and stock item, stamped with the build', async () => {
    const out = await fittingImpls.ship_ports(catalog, { ship: 'Cutter' });
    if (!('components' in out)) throw new Error(JSON.stringify(out));
    expect(out.build.build).toBe('4.10.1-LIVE.9999999');
    expect(out.components.map((c) => c.type)).toEqual(['PowerPlant', 'Cooler', 'Radar']);
    const coolers = out.components.find((c) => c.type === 'Cooler');
    expect(coolers).toMatchObject({ count: 2, size_min: 2, size_max: 2, stock: 'Snowpack', editable: true });
  });

  it('drops a locked port when an editable sibling exists, and never lists a fixed gun', () => {
    const p = (ordinal: number, port_type: string, editable: boolean) => ({
      ordinal, name: `p${ordinal}`, port_type, sub_type: null, size_min: 1, size_max: 1,
      editable, equipped_item_uuid: null, equipped_item_name: null,
    });
    const kept = loadoutPorts([p(1, 'Radar', true), p(2, 'Radar', false), p(3, 'WeaponGun', false), p(4, 'Shield', false), p(5, 'Seat', true)]);
    // the lone locked shield is a capital core worth listing; the locked radar is a dummy
    expect(kept.map((x) => x.ordinal)).toEqual([1, 4]);
  });

  it('lists mounts for orientation', async () => {
    const out = await fittingImpls.ship_ports(catalog, { ship: 'Cutter' });
    if (!('mounts' in out)) throw new Error('no mounts');
    expect(out.mounts).toEqual([
      { port: 'hardpoint_gun_mount', type: 'Turret', size: 3, editable: true, stock: 'Gimbal Mount' },
    ]);
  });

  it('answers an unknown ship with an error, not a throw', async () => {
    const out = await fittingImpls.ship_ports(catalog, { ship: 'Nonesuch' });
    expect(out).toHaveProperty('error');
  });
});

describe('fitting_candidates', () => {
  it('limits to the sizes the ship takes and marks the stock item', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'Cooler', ship: 'Cutter' });
    if (!('total' in out)) throw new Error(JSON.stringify(out));
    expect(names(out.candidates)).toEqual(['Snowpack', 'Frost-Star']); // the S4 Algid does not fit
    expect(out.candidates[0]).toMatchObject({ stock_on_this_ship: true, craftable: false, class: 'Industrial' });
    expect(out.candidates[0].stats).toMatchObject({ cooling_rate: 46, em_signature: 1980, power_draw: 4 });
  });

  it('sorts by the asked stat in its own direction, and never claims a best', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'Cooler', size: 2, sort_by: 'em_signature' });
    if (!('total' in out)) throw new Error(JSON.stringify(out));
    expect(names(out.candidates)).toEqual(['Frost-Star', 'Snowpack']); // lower EM first
    expect(out.sorted_by).toMatch(/not a ranking of "best"/);
    expect(out.stat_legend.em_signature).toMatch(/lower is better/);
  });

  it('gives crafted values per asked quality: slot deltas add, base scales', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'Cooler', size: 2, qualities: [500, 1000] });
    if (!('total' in out)) throw new Error(JSON.stringify(out));
    const frost = out.candidates.find((c) => c.name === 'Frost-Star') as Record<string, unknown>;
    // +10% and +20% at q1000 → +30% of 40
    expect(frost.crafted_at_q1000).toEqual({ cooling_rate: 52, integrity: 600 });
    expect(frost.crafted_at_q500).toEqual({ cooling_rate: 46, integrity: 500 });
    const snow = out.candidates.find((c) => c.name === 'Snowpack') as Record<string, unknown>;
    expect(snow.crafted_at_q1000).toBeUndefined(); // not craftable: base only
  });

  it('adds pips as a whole number instead of scaling', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'PowerPlant', size: 2, qualities: [600] });
    if (!('total' in out)) throw new Error(JSON.stringify(out));
    const genoa = out.candidates.find((c) => c.name === 'Genoa') as Record<string, unknown>;
    expect(genoa.crafted_at_q600).toEqual({ power_output: 22 }); // 20 + round(2.4)
  });

  it('craftable_only keeps the craftable ones', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'Cooler', craftable_only: true });
    if (!('total' in out)) throw new Error(JSON.stringify(out));
    expect(names(out.candidates)).toEqual(['Frost-Star']);
  });

  it('says so when the ship has no port of the type', async () => {
    const out = await fittingImpls.fitting_candidates(catalog, { type: 'Shield', ship: 'Cutter' });
    expect(out).toHaveProperty('error');
  });
});

describe('get_component', () => {
  it('returns the named stats, what it fits and the crafted rungs', async () => {
    const out = await fittingImpls.get_component(catalog, { item: C.frost });
    if (!('stats' in out)) throw new Error(JSON.stringify(out));
    expect(out).toMatchObject({ name: 'Frost-Star', craftable: true, class: 'Stealth', fits: { port_type: 'Cooler', size: 2 } });
    expect(out.stats).toMatchObject({ cooling_rate: 40, em_signature: 900 });
    expect(Object.keys(out)).toEqual(expect.arrayContaining(['crafted_at_q750', 'crafted_at_q950']));
  });
});

describe('quantum fuel', () => {
  it('answers what a jump costs in SCU per Gm, and keeps the kiosk figure apart', async () => {
    const out = await fittingImpls.get_component(catalog, { item: C.spectre });
    if (!('stats' in out)) throw new Error(JSON.stringify(out));
    expect(out.stats).toMatchObject({ quantum_fuel_burn: 0.004, fabricator_fuel_figure: 18.62 });
    expect(out.stat_legend.quantum_fuel_burn).toMatch(/^SCU\/Gm/);
    expect(out.stat_legend.fabricator_fuel_figure).toMatch(/NOT consumption/);
  });
});

describe('ship_ports power and shields', () => {
  it('gives the stock power total, and no shields block at two or fewer', async () => {
    const out = await fittingImpls.ship_ports(catalog, { ship: 'Cutter' });
    if (!('components' in out)) throw new Error(JSON.stringify(out));
    expect(out.power).toMatchObject({ plants: 1, stock_each: [20], stock_total_pips: 20 });
    expect('shields' in out).toBe(false);
  });
  it('tells a plant or shield comparison that parts do not add up', async () => {
    const plants = await fittingImpls.fitting_candidates(catalog, { type: 'PowerPlant' });
    expect(JSON.stringify(plants)).toContain('do NOT add up');
    const shields = await fittingImpls.fitting_candidates(catalog, { type: 'Shield' });
    expect(JSON.stringify(shields)).toContain('at most 2 shield generators');
  });
});
