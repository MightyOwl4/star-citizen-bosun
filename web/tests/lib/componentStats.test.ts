import { componentStatLines, craftedText } from '@/lib/componentStats';
import type { ItemStatRow } from '@/types/crafting';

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
  it('delta-only armor mitigation shows no base; unmapped or missing stats produce no line', () => {
    const torso = new Map([stat('damage_resistance', 'physical.multiplier', 0.8)]);
    const lines = componentStatLines('Char_Armor_Torso', ['armor_damagemitigation', 'armor_temperaturemax', 'weapon_damage'], torso,
      deltas({ armor_damagemitigation: [0.05, 0.05] }), new Map());
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: 'armor_damagemitigation', base: '—', delta: { min: 0.05, max: 0.05 } });
    expect(lines[0].crafted).toBeUndefined();
  });
  it('craftedText collapses equal bounds', () => {
    expect(craftedText(100, { min: 0.1, max: 0.1 }, (v) => String(v))).toBe('110.00000000000001');
    expect(craftedText(100, { min: 0, max: 0.5 }, (v) => String(Math.round(v)))).toBe('100 – 150');
  });
});
