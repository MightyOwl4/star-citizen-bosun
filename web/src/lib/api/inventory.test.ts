import { aggregateCraftingMaterials, computeHaveNeed } from './inventory';
import type { HoldingRow, QualityTierRow } from '@/types/inventory';
import type { EdgeRow, ItemRow, MaterialRow } from '@/types/crafting';

const REFINED = 'aaaaaaaa-0000-4000-8000-000000000001';
const RAW = 'aaaaaaaa-0000-4000-8000-000000000002';
const GEM = 'bbbbbbbb-0000-4000-8000-000000000001';
const LOC_A = 'cccccccc-0000-4000-8000-000000000001';
const LOC_B = 'cccccccc-0000-4000-8000-000000000002';

const GEM_MAT = 'dddddddd-0000-4000-8000-000000000001';
const SADARYX = 'dddddddd-0000-4000-8000-000000000002';

const noFlags = {
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
};

const materials: MaterialRow[] = [
  { uuid: REFINED, name: 'Agricium (Metal)', kind: 'refined', unit: 'scu', tier: null, refines_to_uuid: null, ...noFlags, image_url: null },
  { uuid: RAW, name: 'Agricium (Ore)', kind: 'raw_resource', unit: 'scu', tier: 'uncommon', refines_to_uuid: REFINED, ...noFlags, has_ship_mineables: true, image_url: null },
  { uuid: GEM_MAT, name: 'Hadanite (Mineral)', kind: 'raw_resource', unit: 'scu', tier: null, refines_to_uuid: null, ...noFlags, has_fps_mineables: true, image_url: null },
  // Sadaryx case: mineable gem with NO method flags and no refined form —
  // classification falls back to refinability
  { uuid: SADARYX, name: 'Sadaryx (Mineral)', kind: 'raw_resource', unit: 'scu', tier: null, refines_to_uuid: null, ...noFlags, image_url: null },
];

const gemItem: ItemRow = {
  uuid: GEM, name: 'Hadanite', class: null, type: null, sub_type: null,
  grade: null, rarity: 'Epic', commodity_uuid: GEM_MAT, image_url: null,
};

const tiers: QualityTierRow[] = [
  { material_uuid: RAW, tier_index: 1, quality_value: 588, bracket_min: 400, bracket_max: 599 },
  { material_uuid: RAW, tier_index: 4, quality_value: 852, bracket_min: 800, bracket_max: 899 },
];

const edges: EdgeRow[] = [
  { blueprint_uuid: 'bp', ordinal: 0, kind: 'resource', material_uuid: REFINED, item_uuid: null, quantity: 0.36, unit: 'scu' },
  { blueprint_uuid: 'bp', ordinal: 1, kind: 'item', material_uuid: null, item_uuid: GEM, quantity: 7, unit: 'count' },
];

function holding(partial: Partial<HoldingRow>): HoldingRow {
  return {
    id: 1, user_id: 'u', material_uuid: null, item_uuid: null, location_uuid: LOC_A,
    quality: null, quantity: 0, unit: 'scu', recorded_build: 'b', updated_at: '',
    ...partial,
  };
}

describe('computeHaveNeed', () => {
  it('sums holdings across qualities and locations; raw never counts as refined', () => {
    const holdings = [
      holding({ id: 1, material_uuid: REFINED, quality: 588, quantity: 0.2 }),
      holding({ id: 2, material_uuid: REFINED, quality: 852, quantity: 0.1, location_uuid: LOC_B }),
      holding({ id: 3, material_uuid: RAW, quantity: 5 }),
      holding({ id: 4, item_uuid: GEM, unit: 'count', quantity: 3 }),
    ];
    const [agricium, gem] = computeHaveNeed(edges, holdings, materials);
    expect(agricium.have).toBeCloseTo(0.3);
    expect(agricium.refinableRaw).toBe(5);
    expect(agricium.missing).toBeCloseTo(0.06);
    expect(gem.have).toBe(3);
    expect(gem.missing).toBe(4);
    expect(gem.refinableRaw).toBe(0);
  });

  it('scopes to a single location when given', () => {
    const holdings = [
      holding({ id: 1, material_uuid: REFINED, quantity: 0.2 }),
      holding({ id: 2, material_uuid: REFINED, quantity: 0.5, location_uuid: LOC_B }),
    ];
    const [atA] = computeHaveNeed(edges, holdings, materials, LOC_A);
    expect(atA.have).toBeCloseTo(0.2);
    expect(atA.missing).toBeCloseTo(0.16);
  });

  it('reports zero missing when covered', () => {
    const holdings = [holding({ id: 1, material_uuid: REFINED, quantity: 1 })];
    const [agricium] = computeHaveNeed(edges, holdings, materials);
    expect(agricium.missing).toBe(0);
  });
});

describe('aggregateCraftingMaterials', () => {
  it('lists every mineable, groups ship vs hand, buckets by tier', () => {
    const holdings = [
      holding({ id: 1, material_uuid: RAW, quality: 588, quantity: 3 }),
      holding({ id: 2, material_uuid: RAW, quality: 588, quantity: 2, location_uuid: LOC_B }),
      holding({ id: 3, material_uuid: RAW, quality: 852, quantity: 1 }),
      holding({ id: 4, material_uuid: RAW, quality: null, quantity: 0.5 }),
      // gems held as ITEM-kind, joined via items.commodity_uuid
      holding({ id: 5, item_uuid: GEM, unit: 'count', quality: 965, quantity: 20 }),
    ];
    const rows = aggregateCraftingMaterials(holdings, materials, [gemItem], tiers);

    // every catalog mineable appears (incl. zero rows); refined excluded
    expect(rows.map((r) => r.material.uuid).sort()).toEqual([GEM_MAT, RAW, SADARYX].sort());
    // Sadaryx (no flags, no refined form) lands in harvestables
    expect(rows.find((r) => r.material.uuid === SADARYX)!.group).toBe('hand');

    const ore = rows.find((r) => r.material.uuid === RAW)!;
    expect(ore.group).toBe('ship');
    expect(ore.unit).toBe('scu');
    expect(ore.perTier[1]).toEqual({ quantity: 5, qualityValue: 588 });
    expect(ore.perTier[4]).toEqual({ quantity: 1, qualityValue: 852 });
    expect(ore.perTier[0]).toBeNull();
    expect(ore.unspecified).toBe(0.5);
    expect(ore.total).toBeCloseTo(6.5);
    expect(ore.entries).toHaveLength(4); // per-location detail rides along

    const gem = rows.find((r) => r.material.uuid === GEM_MAT)!;
    expect(gem.group).toBe('hand');
    expect(gem.unit).toBe('count');
    // no tier table for gems: observed holding value fills the cell
    expect(gem.perTier[6]).toEqual({ quantity: 20, qualityValue: 965 });
    expect(gem.total).toBe(20);
  });

  it('returns zero rows for mineables with no holdings', () => {
    const rows = aggregateCraftingMaterials([], materials, [gemItem], tiers);
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.total).toBe(0);
      expect(r.entries).toHaveLength(0);
      expect(r.perTier.every((c) => c === null)).toBe(true);
    }
  });
});
