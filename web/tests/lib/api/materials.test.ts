import { aggregateCraftingMaterials, computeHaveNeed } from '@/lib/api/materials';
import type { HoldingRow, QualityTierRow } from '@/types/materials';
import type { EdgeRow, ItemRow, MaterialRow } from '@/types/crafting';

const REFINED = 'aaaaaaaa-0000-4000-8000-000000000001';
const RAW = 'aaaaaaaa-0000-4000-8000-000000000002';
const GEM = 'bbbbbbbb-0000-4000-8000-000000000001';
const LOC_A = 'cccccccc-0000-4000-8000-000000000001';
const LOC_B = 'cccccccc-0000-4000-8000-000000000002';

const GEM_MAT = 'dddddddd-0000-4000-8000-000000000001';
const SADARYX = 'dddddddd-0000-4000-8000-000000000002';
const BERYL_RAW = 'dddddddd-0000-4000-8000-000000000003';
const BERYL_REF = 'dddddddd-0000-4000-8000-000000000004';
const JACLIUM = 'dddddddd-0000-4000-8000-000000000005';
const INERT = 'dddddddd-0000-4000-8000-000000000006';
const CONSTRUCTION = 'dddddddd-0000-4000-8000-000000000007';
const SCRAP = 'dddddddd-0000-4000-8000-000000000008';

const noFlags = {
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
};

const materials: MaterialRow[] = [
  { uuid: REFINED, name: 'Agricium (Metal)', kind: 'refined', unit: 'scu', tier: null, category: 'Metal', refines_to_uuid: null, ...noFlags, image_url: null },
  { uuid: RAW, name: 'Agricium (Ore)', kind: 'raw_resource', unit: 'scu', tier: 'uncommon', category: 'Ore', refines_to_uuid: REFINED, ...noFlags, has_ship_mineables: true, image_url: null },
  { uuid: GEM_MAT, name: 'Hadanite (Mineral)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Mineral', refines_to_uuid: null, ...noFlags, has_fps_mineables: true, image_url: null },
  // Sadaryx case: mineable gem with NO method flags and no refined form —
  // Mineral that neither refines nor is a refine-target → harvestable
  { uuid: SADARYX, name: 'Sadaryx (Mineral)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Mineral', refines_to_uuid: null, ...noFlags, image_url: null },
  // Beryl pair: (Raw)(Raw_Minerals) ship-mined form refines into the
  // (Mineral) commodity — the refined output must appear in NEITHER group
  { uuid: BERYL_RAW, name: 'Beryl (Raw) (Raw_Minerals)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Raw_Minerals', refines_to_uuid: BERYL_REF, ...noFlags, image_url: null },
  { uuid: BERYL_REF, name: 'Beryl (Mineral)', kind: 'refined', unit: 'scu', tier: null, category: 'Mineral', refines_to_uuid: null, ...noFlags, image_url: null },
  // Jaclium case: (Ore) category but upstream lacks BOTH the
  // refined_version link and the ship flag — category keeps it ship-mined
  { uuid: JACLIUM, name: 'Jaclium (Ore) (UnrefinedOres)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Ore', refines_to_uuid: null, ...noFlags, image_url: null },
  // pseudo-mineral byproduct — explicitly excluded from the view
  { uuid: INERT, name: 'Inert Materials (Mineral)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Mineral', refines_to_uuid: null, ...noFlags, image_url: null },
  // refine-target OUTSIDE the mineral families (salvage output) — not a mineral
  { uuid: CONSTRUCTION, name: 'Construction Materials (ProcessedGoods)', kind: 'refined', unit: 'scu', tier: null, category: 'ProcessedGoods', refines_to_uuid: null, ...noFlags, image_url: null },
  { uuid: SCRAP, name: 'Scrap (Waste)', kind: 'raw_resource', unit: 'scu', tier: null, category: 'Waste', refines_to_uuid: CONSTRUCTION, ...noFlags, image_url: null },
];

const gemItem: ItemRow = {
  uuid: GEM, name: 'Hadanite', class: null, type: null, sub_type: null,
  grade: null, rarity: 'Epic', commodity_uuid: GEM_MAT, image_url: null,
  size: null, classifier: null, type_label: null, sub_type_label: null,
  image_width: null, image_height: null,
};

const tiers: QualityTierRow[] = [
  { material_uuid: RAW, tier_index: 1, quality_value: 588, bracket_min: 400, bracket_max: 599, kind: 'gradation' },
  { material_uuid: RAW, tier_index: 4, quality_value: 852, bracket_min: 800, bracket_max: 899, kind: 'gradation' },
];

// special tiers (018) beside the gradation — the aggregate must be
// blind to them (their sentinel indices are no per-tier columns)
const tiersWithSpecials: QualityTierRow[] = [
  ...tiers,
  { material_uuid: RAW, tier_index: -1, quality_value: 500, bracket_min: 500, bracket_max: 500, kind: 'dismantle' },
  { material_uuid: RAW, tier_index: -2, quality_value: 0, bracket_min: 0, bracket_max: 0, kind: 'shop' },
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
  it('rows are refined forms (what the player manages); tiers map via the raw ore', () => {
    const holdings = [
      // refined Agricium held at ore-derived qualities (refining
      // preserves quality)
      holding({ id: 1, material_uuid: REFINED, quality: 588, quantity: 3 }),
      holding({ id: 2, material_uuid: REFINED, quality: 588, quantity: 2, location_uuid: LOC_B }),
      holding({ id: 3, material_uuid: REFINED, quality: 852, quantity: 1 }),
      holding({ id: 4, material_uuid: REFINED, quality: null, quantity: 0.5 }),
      // gems held as ITEM-kind, joined via items.commodity_uuid
      holding({ id: 5, item_uuid: GEM, unit: 'count', quality: 965, quantity: 20 }),
      // q0 shop-bought metal is the Commodities shelf's row (023b):
      // not a fake T0 here, not in the total either
      holding({ id: 6, material_uuid: REFINED, quality: 0, quantity: 40 }),
    ];
    const rows = aggregateCraftingMaterials(holdings, materials, [gemItem], tiers);

    // rows: refined forms + orphan raws + gems; raw forms with refined
    // counterparts and the excluded pseudo-minerals are absent
    expect(rows.map((r) => r.material.uuid).sort()).toEqual(
      [REFINED, BERYL_REF, JACLIUM, GEM_MAT, SADARYX].sort(),
    );
    expect(rows.find((r) => r.material.uuid === RAW)).toBeUndefined();
    expect(rows.find((r) => r.material.uuid === BERYL_RAW)).toBeUndefined();
    expect(rows.find((r) => r.material.uuid === INERT)).toBeUndefined();
    // salvage chain stays out of the minerals view entirely
    expect(rows.find((r) => r.material.uuid === CONSTRUCTION)).toBeUndefined();
    expect(rows.find((r) => r.material.uuid === SCRAP)).toBeUndefined();
    // orphan ore (no refined counterpart upstream) stands in as itself
    expect(rows.find((r) => r.material.uuid === JACLIUM)!.group).toBe('mineral');
    expect(rows.find((r) => r.material.uuid === SADARYX)!.group).toBe('hand');

    const agricium = rows.find((r) => r.material.uuid === REFINED)!;
    expect(agricium.group).toBe('mineral');
    expect(agricium.unit).toBe('scu');
    // tier constants keyed by the RAW ore resolve for the refined row
    expect(agricium.perTier[1]).toEqual({ quantity: 5, qualityValue: 588 });
    expect(agricium.perTier[4]).toEqual({ quantity: 1, qualityValue: 852 });
    expect(agricium.perTier[0]).toBeNull();
    expect(agricium.unspecified).toBe(0.5);
    expect(agricium.total).toBeCloseTo(6.5);
    expect(agricium.entries).toHaveLength(4);

    const gem = rows.find((r) => r.material.uuid === GEM_MAT)!;
    expect(gem.group).toBe('hand');
    expect(gem.unit).toBe('count');
    expect(gem.perTier[6]).toEqual({ quantity: 20, qualityValue: 965 });
    expect(gem.total).toBe(20);
  });

  it('returns zero rows for materials with no holdings', () => {
    const rows = aggregateCraftingMaterials([], materials, [gemItem], tiers);
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.total).toBe(0);
      expect(r.entries).toHaveLength(0);
      expect(r.perTier.every((c) => c === null)).toBe(true);
    }
  });

  it('special tier rows never disturb the per-tier constants (018)', () => {
    const holdings = [
      holding({ id: 1, material_uuid: REFINED, quality: 588, quantity: 3 }),
      // q500 stock buckets into the T1 column this round (known
      // limitation, display fix rides the future q500 column) — but
      // the cell's constant must stay the T1 value, sourced from the
      // gradation, never overwritten by the dismantle row
      holding({ id: 2, material_uuid: REFINED, quality: 500, quantity: 1 }),
    ];
    const plain = aggregateCraftingMaterials(holdings, materials, [gemItem], tiers);
    const specials = aggregateCraftingMaterials(holdings, materials, [gemItem], tiersWithSpecials);
    expect(specials).toEqual(plain);
    const agricium = specials.find((r) => r.material.uuid === REFINED)!;
    expect(agricium.perTier[1]).toEqual({ quantity: 4, qualityValue: 588 });
  });
});
