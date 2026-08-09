import { describe, expect, it } from 'vitest';

import { aggregateStash } from '../../src/lib/stash';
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
      { slotOrdinal: 0, propName: 'Impact Force', quality: 500, valuePct: '+5.0%' },
      { slotOrdinal: 1, propName: 'Range', quality: 500, valuePct: '+5.0%' },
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
      { slotOrdinal: 0, propName: 'Impact Force', quality: 1000, valuePct: '+10.0%' },
      { slotOrdinal: 1, propName: 'Range', quality: 500, valuePct: '+5.0%' },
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
