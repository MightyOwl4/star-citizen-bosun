import { componentStatLines, craftedText, primaryReadout, statTextAt, MAPPED_STAT_KEYS } from '@/lib/componentStats';
import type { ItemStatRow, SlotModifierRow } from '@/types/crafting';

const stat = (grp: string, key: string, value_num: number): [string, ItemStatRow] => [
  `${grp}|${key}`,
  { item_uuid: 'u', grp, key, value_num, value_text: null },
];
const fr66 = new Map([stat('base', 'health', 270), stat('base', 'shieldHealth', 3168), stat('base', 'mass', 120)]);
const propName = new Map([['shield_maxhealth', 'Max. Shield Strength'], ['health_maxhealth', 'Integrity']]);
const deltas = (d: Record<string, [number, number]>) => ({
  min: new Map(Object.entries(d).map(([k, v]) => [k, v[0]])),
  max: new Map(Object.entries(d).map(([k, v]) => [k, v[1]])),
});

describe('componentStatLines', () => {
  it('FR-66: shield strength leads, integrity trails, crafted values follow the deltas', () => {
    const lines = componentStatLines('Shield', ['health_maxhealth', 'shield_maxhealth'], fr66,
      deltas({ health_maxhealth: [0.2, 0.2], shield_maxhealth: [0.1, 0.1] }), propName);
    expect(lines.map((l) => [l.tier, l.label, l.base, l.crafted])).toEqual([
      ['primary', 'Max. Shield Strength', '3,168', '3,485'],
      ['secondary', 'Integrity', '270', '324'],
    ]);
  });
  it('range mode renders a crafted range; lower-is-better keys carry goodDown', () => {
    const qd = new Map([stat('base', 'driveSpeed', 38_000), stat('base', 'quantumFuelRequirement', 1.5)]);
    const lines = componentStatLines('QuantumDrive', ['quantum_fuelrequirement', 'quantum_speed'], qd,
      deltas({ quantum_speed: [0, 0.1], quantum_fuelrequirement: [-0.05, 0] }), new Map());
    expect(lines[0]).toMatchObject({ key: 'quantum_speed', label: 'Quantum Speed', base: '38,000 m/s', crafted: '38,000 m/s – 41,800 m/s' });
    expect(lines[1]).toMatchObject({ key: 'quantum_fuelrequirement', goodDown: true, base: '1.5', crafted: '1.42 – 1.5' });
  });
  it('armor mitigation reads as resistance (1 − multiplier) and the % scales it; unmapped or missing stats produce no line', () => {
    const torso = new Map([stat('damage_resistance', 'physical.multiplier', 0.6)]);
    const lines = componentStatLines('Char_Armor_Torso', ['armor_damagemitigation', 'armor_temperaturemax', 'weapon_spread'], torso,
      deltas({ armor_damagemitigation: [0.1, 0.15] }), new Map());
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: 'armor_damagemitigation', base: '40%', crafted: '44% – 46%', delta: { min: 0.1, max: 0.15 } });
  });
  it('craftedText collapses equal bounds', () => {
    expect(craftedText(100, { min: 0.1, max: 0.1 }, (v) => String(v))).toBe('110.00000000000001');
    expect(craftedText(100, { min: 0, max: 0.5 }, (v) => String(Math.round(v)))).toBe('100 – 150');
  });
});

describe('primaryReadout', () => {
  const mod = (slot: number, key: string, atEnd: number, atStart = 0.85): SlotModifierRow => ({
    blueprint_uuid: 'bp', slot_ordinal: slot, ordinal: 0, property_key: key,
    start_quality: 0, end_quality: 1000, modifier_at_start: atStart, modifier_at_end: atEnd,
  });
  const heavy = new Map([stat('damage_resistance', 'physical.multiplier', 0.6)]);

  it('heavy armor: realistic q950 and theoretical q1000, and where they land', () => {
    const mods = [mod(1, 'armor_temperaturemax', 1.2), mod(0, 'armor_damagemitigation', 1.15)];
    expect(primaryReadout('Char_Armor_Torso', mods, heavy)).toEqual({
      key: 'armor_damagemitigation',
      realistic: '+13.5%',
      theoretical: '+15%',
      crafted: { realistic: '45%', theoretical: '46%' },
    });
  });
  it('slots add up; without a base stat the %s stand alone; no primary → nothing', () => {
    const rifle = [mod(0, 'weapon_damage', 1.05), mod(1, 'weapon_damage', 1.05), mod(2, 'weapon_firerate', 1.1)];
    expect(primaryReadout('WeaponPersonal', rifle, undefined)).toEqual({
      key: 'weapon_damage', realistic: '+8%', theoretical: '+10%',
    });
    expect(primaryReadout('Char_Armor_Torso', [mod(0, 'armor_damagemitigation', 1.025)], undefined))
      .toMatchObject({ realistic: '+1.6%', theoretical: '+2.5%' });
    expect(primaryReadout('Char_Armor_Torso', [mod(0, 'armor_temperaturemax', 1.2)], heavy)).toBeNull();
    expect(primaryReadout('Unknown_Type', [mod(0, 'armor_damagemitigation', 1.1)], heavy)).toBeNull();
  });
  it('rounding never erases a real difference: one more decimal instead of a lone value', () => {
    // Aril-style medium core: 30% base, x1.09 vs x1.10 both round to 33%
    const aril = new Map([stat('damage_resistance', 'physical.multiplier', 0.7)]);
    expect(primaryReadout('Char_Armor_Torso', [mod(0, 'armor_damagemitigation', 1.1, 0.9)], aril)).toEqual({
      key: 'armor_damagemitigation',
      realistic: '+9%',
      theoretical: '+10%',
      crafted: { realistic: '32.7%', theoretical: '33%' },
    });
  });
  it('additive primaries land in pips; the finer decimal applies to them too', () => {
    const plant = new Map([stat('base', 'powerOutput', 10)]);
    expect(primaryReadout('PowerPlant', [mod(0, 'itemresource_powergeneration', 2, -2)], plant)).toEqual({
      key: 'itemresource_powergeneration',
      realistic: '+2 pips',
      theoretical: '+2 pips',
      crafted: { realistic: '11.8', theoretical: '12' },
    });
  });
});

describe('statTextAt — the wishlist’s absolute value (2026-09-08)', () => {
  it('damage mitigation derives resistance from the multiplier and scales it', () => {
    // 0.6 damage taken = 40% resistance; +15% crafts to 46% (in-game verified rule)
    const armor = new Map([stat('damage_resistance', 'physical.multiplier', 0.6)]);
    expect(statTextAt('armor_damagemitigation', armor, 0.15)).toBe('46%');
    expect(statTextAt('armor_damagemitigation', armor, 0)).toBe('40%');
  });
  it('temperature lands in degrees; unknown keys and missing stats fall back to null', () => {
    const armor = new Map([stat('base', 'temperatureResistance.max', 105)]);
    expect(statTextAt('armor_temperaturemax', armor, 0.1)).toBe('116 °C');
    expect(statTextAt('armor_temperaturemax', new Map(), 0.1)).toBeNull();
    expect(statTextAt('weapon_damage', armor, 0.1)).toBeNull(); // deltaOnly by design
    expect(statTextAt('no_such_prop', armor, 0.1)).toBeNull();
  });
  it('every mapped stat key is exported for the by-key fetch', () => {
    expect(MAPPED_STAT_KEYS).toContain('physical.multiplier');
    expect(MAPPED_STAT_KEYS).toContain('temperatureResistance.max');
    expect(new Set(MAPPED_STAT_KEYS).size).toBe(MAPPED_STAT_KEYS.length);
  });
});
