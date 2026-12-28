import { productSpecs } from '@/lib/productStats';
import type { ItemStatRow } from '@/types/crafting';

const row = (grp: string, key: string, v: number | string): [string, ItemStatRow] => [
  `${grp}|${key}`,
  { item_uuid: 'u', grp, key, value_num: typeof v === 'number' ? v : null, value_text: typeof v === 'string' ? v : null },
];

it('shows only curated stats: engine internals and unknown keys never surface', () => {
  const cooler = new Map([
    row('base', 'tags', 'ACOM flightReady'), row('base', 'cgItemType', 'Cooler'), row('base', 'somethingNew', 7),
    row('base', 'health', 210), row('base', 'selfRepairTime', 67.1), row('base', 'powerDraw', 3),
    row('base', 'coolingRate', 46), row('base', 'emSignature', 2700), row('base', 'irSignature', 9500),
    row('base', 'manufacturer', 'ACOM'), row('base', 'mass', 180),
  ]);
  // the crafted panel already prints Integrity and Cooling Rate
  const groups = productSpecs(cooler, { shown: new Set(['base|health', 'base|coolingRate']) });
  expect(groups).toEqual([
    { title: 'Durability', rows: [{ label: 'Self-Repair Time', value: '67.1 s' }] },
    {
      title: 'Power & signatures',
      rows: [
        { label: 'Power Draw', value: '3' },
        { label: 'EM Signature', value: '2,700' },
        { label: 'IR Signature', value: '9,500' },
      ],
    },
  ]);
});

it('an item with no crafted panel carries manufacturer and mass here', () => {
  const mag = new Map([row('base', 'manufacturer', 'Gemini'), row('base', 'mass', 0.3), row('base', 'tags', 'x')]);
  expect(productSpecs(mag, { general: true })).toEqual([
    { title: 'General', rows: [{ label: 'Manufacturer', value: 'Gemini' }, { label: 'Mass', value: '0.3 kg' }] },
  ]);
  expect(productSpecs(mag)).toEqual([]);
});

it('armor: multipliers read as resistance, zero signature reductions stay out', () => {
  const torso = new Map([
    row('damage_resistance', 'physical.multiplier', 0.6), row('damage_resistance', 'stun.multiplier', 0.4),
    row('damage_resistance', 'physical.threshold', 0), row('damage_resistance', 'impactForce', 0.65),
    row('signatures', '0.type', 'Electromagnetic'), row('signatures', '0.emission', 30),
    row('signatures', '0.reductionAbsolute', 0),
  ]);
  expect(productSpecs(torso)).toEqual([
    {
      title: 'Damage resistance',
      rows: [
        { label: 'Physical', value: '40%' },
        { label: 'Stun', value: '60%' },
        { label: 'Impact Force', value: '35%' },
      ],
    },
    { title: 'Signature', rows: [{ label: 'EM Emission', value: '30' }] },
  ]);
});

it('mining lasers list each beam by what it does', () => {
  const laser = new Map([
    row('base', 'beams.0.hitType', 'ElectricArc'), row('base', 'beams.0.dps', 2600),
    row('base', 'beams.0.fullDamageRange', 45), row('base', 'beams.0.zeroDamageRange', 135),
  ]);
  expect(productSpecs(laser)[0]).toEqual({
    title: 'Mining beams',
    rows: [
      { label: 'Electric Arc — Power', value: '2,600' },
      { label: 'Electric Arc — Full Power To', value: '45 m' },
      { label: 'Electric Arc — Fades Out At', value: '135 m' },
    ],
  });
});

it('a quantum drive says what a jump costs, and names the kiosk figure for what it is', () => {
  // the Spectre, 5.0: the kiosk prints 18.62 per Km, a jump costs 0.004 SCU per Gm
  const spectre = new Map([
    row('base', 'driveSpeed', 217_605_800), row('base', 'quantumFuelRequirement', 0.01862), row('base', 'quantumFuelRate', 4),
  ]);
  expect(productSpecs(spectre, { shown: new Set() }).find((g) => g.title === 'Fuel')?.rows).toEqual([
    { label: 'Quantum Fuel Use', value: '0.004 SCU/Gm' },
    { label: 'Fuel Burn (fabricator figure)', value: '18.62 per Km' },
  ]);
  // a docking collar carries the same key with a meaning nobody has pinned down
  const collar = new Map([row('base', 'quantumFuelRate', 0.29)]);
  expect(productSpecs(collar).find((g) => g.title === 'Fuel')?.rows).toEqual([{ label: 'Quantum Fuel Rate', value: '0.29' }]);
});
