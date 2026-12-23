import { describe, expect, it } from 'vitest';

import { aggregateStash, planCraftDeductions, tradableItems } from '../../src/lib/stash';
import type {
  BlueprintRow,
  CraftingPropertyRow,
  ItemRow,
  SlotModifierRow,
  SlotRow,
} from '../../src/types/crafting';
import type { HoldingRow, HoldingSlotQualityRow } from '../../src/types/materials';

const RIFLE = 'item-rifle';
const HELMET = 'item-helmet';
const GEM = 'item-hadanite';
const BP_RIFLE = 'bp-rifle';

const item = (over: Partial<ItemRow>): ItemRow =>
  ({
    uuid: RIFLE,
    name: 'FR-76',
    class: 'weapon',
    type: 'rifle',
    sub_type: 'sniper',
    grade: 'A',
    rarity: null,
    commodity_uuid: null,
    size: 4,
    classifier: 'military',
    type_label: 'Rifle',
    sub_type_label: 'Sniper',
    image_url: null,
    image_width: null,
    image_height: null,
    ...over,
  }) as ItemRow;

const ITEMS: ItemRow[] = [
  item({}),
  item({ uuid: HELMET, name: 'Balor Helmet', type_label: 'Helmet' }),
  // gem — a 1:1 commodity bridge keeps it a Materials concern
  item({ uuid: GEM, name: 'Hadanite', commodity_uuid: 'commodity-hadanite' }),
];

const BLUEPRINTS = [
  {
    uuid: BP_RIFLE,
    output_item_uuid: RIFLE,
    craft_time_seconds: 60,
    is_available_by_default: true,
    unlocking_missions_count: 0,
    fab_type: null,
    fab_subtype: null,
  } as BlueprintRow,
];

const SLOTS: SlotRow[] = [
  { blueprint_uuid: BP_RIFLE, ordinal: 0, name: 'Frame' } as SlotRow,
  { blueprint_uuid: BP_RIFLE, ordinal: 1, name: 'Coil' } as SlotRow,
];

// linear 1.0 → 1.1 over q0..q1000: at q500 → +5.0%
const mod = (ordinal: number, key: string): SlotModifierRow =>
  ({
    blueprint_uuid: BP_RIFLE,
    slot_ordinal: ordinal,
    ordinal: 0,
    property_key: key,
    start_quality: 0,
    end_quality: 1000,
    modifier_at_start: 1,
    modifier_at_end: 1.1,
  }) as SlotModifierRow;

const MODIFIERS = [mod(0, 'impact'), mod(1, 'range')];

const PROPERTIES: CraftingPropertyRow[] = [
  { key: 'impact', name: 'Impact Force', unit: '%', category: null } as CraftingPropertyRow,
  { key: 'range', name: 'Range', unit: '%', category: null } as CraftingPropertyRow,
];

let holdingId = 1;
const holding = (
  itemUuid: string | null,
  quality: number | null,
  quantity: number,
  location = 'loc-a',
): HoldingRow =>
  ({
    id: holdingId++,
    user_id: 'u1',
    material_uuid: itemUuid === null ? 'mat-iron' : null,
    item_uuid: itemUuid,
    location_uuid: location,
    quality,
    quantity,
    unit: itemUuid === null ? 'scu' : 'count',
    recorded_build: '4.9',
    updated_at: '',
  }) as HoldingRow;

const aggregate = (holdings: HoldingRow[], slotQ: HoldingSlotQualityRow[] = []) =>
  aggregateStash(holdings, ITEMS, BLUEPRINTS, SLOTS, MODIFIERS, PROPERTIES, slotQ);

describe('aggregateStash', () => {
  it('groups by item × quality across locations, keeping entries', () => {
    const h1 = holding(RIFLE, 500, 2, 'loc-a');
    const h2 = holding(RIFLE, 500, 1, 'loc-b');
    const h3 = holding(RIFLE, 700, 1, 'loc-a');
    const rows = aggregate([h1, h2, h3]);
    expect(rows.map((r) => [r.name, r.quality, r.count])).toEqual([
      ['FR-76', 700, 1],
      ['FR-76', 500, 3],
    ]);
    expect(rows[1].entries).toEqual([
      { holdingId: h1.id, locationUuid: 'loc-a', quantity: 2 },
      { holdingId: h2.id, locationUuid: 'loc-b', quantity: 1 },
    ]);
  });

  it('ignores material holdings and gem items', () => {
    const rows = aggregate([
      holding(null, 907, 5),
      holding(GEM, 959, 5),
      holding(HELMET, null, 1),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Balor Helmet']);
  });

  it('falls back to uniform slot quality = the row quality', () => {
    const [r] = aggregate([holding(RIFLE, 500, 1)]);
    expect(r.bpUuid).toBe(BP_RIFLE);
    expect(r.ingredients).toEqual([
      { slotOrdinal: 0, propName: 'Impact Force', tier: 'tertiary', quality: 500, valuePct: '+5.0%' },
      { slotOrdinal: 1, propName: 'Range', tier: 'tertiary', quality: 500, valuePct: '+5.0%' },
    ]);
  });

  it('stored slot qualities override the uniform assumption', () => {
    const h = holding(RIFLE, 750, 1);
    const [r] = aggregate(
      [h],
      [
        { holding_id: h.id, slot_ordinal: 0, quality: 1000 },
        { holding_id: h.id, slot_ordinal: 1, quality: 500 },
      ],
    );
    expect(r.ingredients).toEqual([
      { slotOrdinal: 0, propName: 'Impact Force', tier: 'tertiary', quality: 1000, valuePct: '+10.0%' },
      { slotOrdinal: 1, propName: 'Range', tier: 'tertiary', quality: 500, valuePct: '+5.0%' },
    ]);
  });

  it('unknown quality yields unvalued ingredients; no blueprint yields none', () => {
    const rows = aggregate([holding(RIFLE, null, 1), holding(HELMET, 500, 1)]);
    const rifle = rows.find((r) => r.itemUuid === RIFLE)!;
    expect(rifle.quality).toBeNull();
    expect(rifle.ingredients.map((i) => [i.quality, i.valuePct])).toEqual([
      [null, null],
      [null, null],
    ]);
    const helmet = rows.find((r) => r.itemUuid === HELMET)!;
    expect(helmet.bpUuid).toBeNull();
    expect(helmet.ingredients).toEqual([]);
  });
});

describe('planCraftDeductions', () => {
  const matHolding = (
    materialUuid: string,
    quality: number,
    quantity: number,
  ): HoldingRow =>
    ({ ...holding(null, quality, quantity), material_uuid: materialUuid }) as HoldingRow;

  it('matches exact quality only and drains smallest holdings first', () => {
    const a = matHolding('mat-iron', 907, 0.5);
    const b = matHolding('mat-iron', 907, 2);
    const wrongQ = matHolding('mat-iron', 874, 10);
    const [plan] = planCraftDeductions(
      [{ ordinal: 0, subjectUuid: 'mat-iron', quality: 907, required: 1 }],
      [b, a, wrongQ],
      new Map(),
    );
    expect(plan).toMatchObject({ available: 2.5, enough: true });
    expect(plan.takes).toEqual([
      { holdingId: a.id, take: 0.5, remaining: 0 },
      { holdingId: b.id, take: 0.5, remaining: 1.5 },
    ]);
  });

  it('reports shortfalls without inventing stock', () => {
    const a = matHolding('mat-iron', 907, 0.25);
    const [plan] = planCraftDeductions(
      [{ ordinal: 0, subjectUuid: 'mat-iron', quality: 907, required: 1 }],
      [a],
      new Map(),
    );
    expect(plan).toMatchObject({ available: 0.25, enough: false });
    expect(plan.takes).toEqual([{ holdingId: a.id, take: 0.25, remaining: 0 }]);
  });

  it('crafting is location-specific: mats elsewhere count as non-existent', () => {
    const here = matHolding('mat-iron', 907, 0.5);
    const away = { ...matHolding('mat-iron', 907, 5), location_uuid: 'loc-b' } as HoldingRow;
    const [plan] = planCraftDeductions(
      [{ ordinal: 0, subjectUuid: 'mat-iron', quality: 907, required: 1 }],
      [here, away],
      new Map(),
      'loc-a',
    );
    expect(plan).toMatchObject({ available: 0.5, enough: false });
    expect(plan.takes).toEqual([{ holdingId: here.id, take: 0.5, remaining: 0 }]);
  });

  it('bridges gem holdings stored under the commodity uuid', () => {
    const gem = matHolding('commodity-hadanite', 959, 5);
    const [plan] = planCraftDeductions(
      [{ ordinal: 0, subjectUuid: GEM, quality: 959, required: 1 }],
      [gem],
      new Map([['commodity-hadanite', GEM]]),
    );
    expect(plan).toMatchObject({ available: 5, enough: true });
    expect(plan.takes).toEqual([{ holdingId: gem.id, take: 1, remaining: 4 }]);
  });
});

describe('primary stat (026)', () => {
  it('sums the primary property over the slots, in tier order, and names it', () => {
    const SNIPER = 'cccccccc-0000-4000-8000-00000000000a';
    const BP = 'bbbbbbbb-0000-4000-8000-00000000000a';
    const items = [...ITEMS, item({ uuid: SNIPER, name: 'A03 Sniper Rifle', type: 'WeaponPersonal', type_label: 'Rifle' })];
    const bps = [...BLUEPRINTS, { ...BLUEPRINTS[0], uuid: BP, output_item_uuid: SNIPER } as BlueprintRow];
    const slots = [
      ...SLOTS,
      { blueprint_uuid: BP, ordinal: 0, name: 'Barrel' } as SlotRow,
      { blueprint_uuid: BP, ordinal: 1, name: 'Stock' } as SlotRow,
    ];
    const m = (ordinal: number, key: string) => ({ ...mod(ordinal, key), blueprint_uuid: BP }) as SlotModifierRow;
    const mods = [...MODIFIERS, m(0, 'weapon_recoil_kick'), m(0, 'weapon_damage'), m(1, 'weapon_damage')];
    const props = [...PROPERTIES, { key: 'weapon_damage', name: 'Impact Force', unit: null, category: null }, { key: 'weapon_recoil_kick', name: 'Recoil Kick', unit: null, category: null }] as typeof PROPERTIES;
    const [r] = aggregateStash([holding(SNIPER, 1000, 1)], items, bps, slots, mods, props, []);
    // two slots × +10% at q1000
    expect(r.primeStat).toEqual({ name: 'Impact Force', pct: '+20.0%' });
    // the barrel's headline is the primary (damage), not its first key (recoil)
    expect(r.ingredients.map((i) => [i.propName, i.tier])).toEqual([
      ['Impact Force', 'primary'], ['Impact Force', 'primary'],
    ]);
  });
});

describe('tradableItems', () => {
  it('033: keeps real gear, drops dev artifacts and gem twins', () => {
    const pool = tradableItems([
      item({}),
      item({ uuid: 'i-unnamed', name: '(unnamed)' }),
      item({ uuid: 'i-ph', name: '<= PLACEHOLDER => Helmet' }),
      item({ uuid: GEM, name: 'Hadanite', commodity_uuid: 'mat-hadanite' }),
    ]);
    expect(pool.map((i) => i.uuid)).toEqual([RIFLE]);
  });

  it('same-name variants collapse to one: image wins, else the shortest class', () => {
    const pool = tradableItems([
      item({ uuid: 'mt-cutter', name: 'Pyro RYT Multi-Tool', class: 'grin_multitool_01_default_cutter' }),
      item({ uuid: 'mt-base', name: 'Pyro RYT Multi-Tool', class: 'grin_multitool_01' }),
      item({ uuid: 'mt-heal', name: 'Pyro RYT Multi-Tool', class: 'grin_multitool_01_default_healing', image_url: 'https://x/ryt.webp' }),
      // named variants differ — they stay their own entries
      item({ uuid: 'mt-qv', name: 'Pyro RYT "QV" Multi-Tool', class: 'grin_multitool_01_qv' }),
    ]);
    expect(pool.map((i) => i.uuid)).toEqual(['mt-heal', 'mt-qv']);
    const noImage = tradableItems([
      item({ uuid: 'mt-cutter', name: 'Pyro RYT Multi-Tool', class: 'grin_multitool_01_default_cutter' }),
      item({ uuid: 'mt-base', name: 'Pyro RYT Multi-Tool', class: 'grin_multitool_01' }),
    ]);
    expect(noImage.map((i) => i.uuid)).toEqual(['mt-base']);
  });
});

describe('showsCraftStats', () => {
  const ing = (quality: number | null) => ({ slotOrdinal: 0, propName: 'Damage Mitigation', tier: null as never, quality, valuePct: '0.0%' });
  it('an uncrafted item — q500 loot, q0 shop — shows no ingredient stats; a craft does', async () => {
    const { showsCraftStats } = await import('@/lib/stash');
    expect(showsCraftStats({ quality: 500, ingredients: [ing(500), ing(500)] })).toBe(false);
    expect(showsCraftStats({ quality: 0, ingredients: [ing(0)] })).toBe(false);
    expect(showsCraftStats({ quality: 500, ingredients: [ing(null)] })).toBe(false);
    expect(showsCraftStats({ quality: 501, ingredients: [ing(501)] })).toBe(true);
    expect(showsCraftStats({ quality: 320, ingredients: [ing(320)] })).toBe(true);
    // a craft whose slot mix merely averages 500 is still a craft
    expect(showsCraftStats({ quality: 500, ingredients: [ing(700), ing(300)] })).toBe(true);
  });
});
