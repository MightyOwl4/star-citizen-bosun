import { describe, expect, it } from 'vitest';

import {
  allocateWishlist,
  type AllocEntry,
  type AllocSlot,
  type StockRow,
} from '../../src/lib/wishlistAllocation';
import { buildAllocEntries, makeStopsFor, reservedByHolding } from '../../src/lib/wishlistResolve';
import type { MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';

const IRON = 'mat-iron';
const TIN = 'mat-tin';

let id = 1;
const row = (subjectUuid: string, quality: number, quantity: number): StockRow => ({
  id: id++,
  subjectUuid,
  quality,
  quantity,
});

const slot = (over: Partial<AllocSlot>): AllocSlot => ({
  ordinal: 0,
  subjectUuid: IRON,
  name: 'Iron',
  qtyPerUnit: 1,
  unit: 'scu',
  min: 907,
  max: 907,
  stops: [747, 907, 1000],
  offset: 0,
  ...over,
});

describe('reservedByHolding', () => {
  it('sums reservations per holding row across entries and slots', () => {
    const iron = row(IRON, 907, 3);
    const tin = row(TIN, 800, 1);
    const entries: AllocEntry[] = [
      { id: 1, tier: 0, position: 0, count: 1, slots: [slot({})] },
      {
        id: 2, tier: 1, position: 0, count: 1,
        slots: [
          slot({ subjectUuid: TIN, name: 'Tin', min: 800, max: 800, stops: [800] }),
          slot({ ordinal: 1 }),
        ],
      },
    ];
    const reserved = reservedByHolding(allocateWishlist(entries, [iron, tin]));
    // iron: 1 SCU for entry 1 + 1 SCU for entry 2's second slot
    expect(reserved.get(iron.id)).toBe(2);
    expect(reserved.get(tin.id)).toBe(1);
  });
});

describe('buildAllocEntries — fulfilment (00037)', () => {
  const wishlistWith = (count: number, crafted: number) => ({
    entries: [{
      id: 1, blueprint_uuid: 'bp', preset_id: null,
      count, crafted_count: crafted, last_crafted_at: null, archived_at: null,
      tier: 0, position: 0, set_group: null, note: null, uex: false, uex_min_stock: null,
    }],
    offsets: [],
  });
  const BLUEPRINTS = [{ uuid: 'bp', output_item_uuid: 'item-x' }] as never[];
  const SLOTS = [{ blueprint_uuid: 'bp', ordinal: 0, name: 'Frame' }] as never[];
  const OPTIONS = [{
    blueprint_uuid: 'bp', slot_ordinal: 0, ordinal: 0, kind: 'resource',
    material_uuid: IRON, item_uuid: null, quantity: 1, min_quality: null,
  }] as never[];

  it('allocates only the remaining wish', () => {
    const [e] = buildAllocEntries(
      wishlistWith(3, 1), [], BLUEPRINTS, SLOTS, OPTIONS, [], [],
      () => ({ stops: [747, 907, 1000], t3: null }),
    );
    expect(e.alloc.count).toBe(2);
  });

  it('drops closed entries — they reserve nothing', () => {
    expect(
      buildAllocEntries(
        wishlistWith(3, 3), [], BLUEPRINTS, SLOTS, OPTIONS, [], [],
        () => ({ stops: [], t3: null }),
      ),
    ).toHaveLength(0);
  });

  it('preset-less baseline is the carried T3 constant, not stops[3] (018)', () => {
    // a q500 stop below T3 would have shifted a positional stops[3]
    const [e] = buildAllocEntries(
      wishlistWith(1, 0), [], BLUEPRINTS, SLOTS, OPTIONS, [], [],
      () => ({ stops: [346, 500, 588, 667, 796, 852, 943, 971, 1000], t3: 796 }),
    );
    expect(e.alloc.slots[0].min).toBe(796);
  });
});

describe('makeStopsFor — gradation + special stops (018)', () => {
  const material = (over: Partial<MaterialRow>): MaterialRow => ({
    uuid: 'm', name: 'M', kind: 'refined', unit: 'scu',
    tier: null, category: null, refines_to_uuid: null,
    has_ship_mineables: false, has_ground_vehicle_mineables: false,
    has_harvestables: false, has_fps_mineables: false,
    density_g_per_cc: null, instability: null, resistance: null,
    volatility: null, volatility_health_decay: null, signature: null,
    image_url: null,
    ...over,
  });
  const gradation = (uuid: string, index: number, value: number): QualityTierRow => ({
    material_uuid: uuid, tier_index: index, quality_value: value,
    bracket_min: value, bracket_max: value, kind: 'gradation',
  });
  const dismantle = (uuid: string): QualityTierRow => ({
    material_uuid: uuid, tier_index: -1, quality_value: 500,
    bracket_min: 500, bracket_max: 500, kind: 'dismantle',
  });
  const AGRICIUM_LADDER = [346, 588, 667, 796, 852, 943, 971, 1000];
  const RAW_ORE = 'mat-raw';
  const MATERIALS = [
    material({ uuid: RAW_ORE, name: 'Agricium (Ore)', kind: 'raw_resource', refines_to_uuid: IRON }),
    material({ uuid: IRON, name: 'Agricium' }),
  ];

  it('weaves the q500 stop in, sorted, and keeps t3 the index-3 constant', () => {
    const allTiers = [
      ...AGRICIUM_LADDER.map((v, i) => gradation(RAW_ORE, i, v)),
      dismantle(RAW_ORE),
    ];
    const { stops, t3 } = makeStopsFor(allTiers, MATERIALS, [])(IRON, false);
    expect(stops).toEqual([346, 500, 588, 667, 796, 852, 943, 971, 1000]);
    expect(t3).toBe(796);
  });

  it('legacy snapshot (no special rows anywhere): no 500 stop', () => {
    const allTiers = AGRICIUM_LADDER.map((v, i) => gradation(RAW_ORE, i, v));
    const { stops, t3 } = makeStopsFor(allTiers, MATERIALS, [])(IRON, false);
    expect(stops).toEqual(AGRICIUM_LADDER);
    expect(t3).toBe(796);
  });

  it('special rows alone never suppress the curated polyfill', () => {
    // Carinite: synced gradation absent, curated ladder exists, and
    // 018 gives it a shop row — the polyfill must still kick in
    const carinite = material({ uuid: 'mat-car', name: 'Carinite (Mineral)' });
    const allTiers: QualityTierRow[] = [{
      material_uuid: 'mat-car', tier_index: -2, quality_value: 0,
      bracket_min: 0, bracket_max: 0, kind: 'shop',
    }];
    const { stops } = makeStopsFor(allTiers, [carinite], [])('mat-car', false);
    expect(stops.length).toBeGreaterThan(0); // curated ladder, not []
    expect(stops).not.toContain(0);
  });
});
