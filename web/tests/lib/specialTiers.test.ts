import { describe, expect, it } from 'vitest';
import {
  makeQualityChoicesFor,
  specialsByMaterial,
  versionHasSpecialTiers,
} from '@/lib/specialTiers';
import type { MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';

const RAW = 'mat-raw';
const REFINED = 'mat-refined';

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

const MATERIALS = [
  material({ uuid: RAW, name: 'Agricium (Ore)', kind: 'raw_resource', refines_to_uuid: REFINED }),
  material({ uuid: REFINED, name: 'Agricium' }),
];

const gradation = (uuid: string, index: number, value: number): QualityTierRow => ({
  material_uuid: uuid, tier_index: index, quality_value: value,
  bracket_min: value, bracket_max: value, kind: 'gradation',
});
const dismantle = (uuid: string): QualityTierRow => ({
  material_uuid: uuid, tier_index: -1, quality_value: 500,
  bracket_min: 500, bracket_max: 500, kind: 'dismantle',
});
const shop = (uuid: string): QualityTierRow => ({
  material_uuid: uuid, tier_index: -2, quality_value: 0,
  bracket_min: 0, bracket_max: 0, kind: 'shop',
});

const AGRICIUM = [346, 588, 667, 796, 852, 943, 971, 1000];
const ladderRows = AGRICIUM.map((v, i) => gradation(RAW, i, v));

describe('versionHasSpecialTiers', () => {
  it('any non-gradation row marks a modern (018) snapshot', () => {
    expect(versionHasSpecialTiers(ladderRows)).toBe(false);
    expect(versionHasSpecialTiers([...ladderRows, shop(RAW)])).toBe(true);
    expect(versionHasSpecialTiers([])).toBe(false);
  });
});

describe('specialsByMaterial', () => {
  it('collects the special flags per material, ignoring gradation', () => {
    const map = specialsByMaterial([...ladderRows, dismantle(RAW), shop('mat-other')], MATERIALS);
    expect(map.get(RAW)).toEqual({ dismantle: true, shop: false });
    expect(map.get('mat-other')).toEqual({ dismantle: false, shop: true });
    expect(map.has('mat-none')).toBe(false);
  });

  it('polyfills curated dismantle (Sadaryx) on 018-aware versions only', () => {
    const sadaryx = material({ uuid: 'mat-sad', name: 'Sadaryx (Mineral)' });
    // modern (a special row exists): the wiki gap is papered over
    const modern = specialsByMaterial([shop('mat-sad')], [sadaryx]);
    expect(modern.get('mat-sad')).toEqual({ dismantle: true, shop: true });
    // legacy (gradation only): no q500 anywhere, polyfill stays off
    const legacy = specialsByMaterial(ladderRows, [sadaryx]);
    expect(legacy.has('mat-sad')).toBe(false);
  });
});

describe('makeQualityChoicesFor', () => {
  it('modern tiered material with both specials: full ladder + 500 + 0, desc', () => {
    const choices = makeQualityChoicesFor(
      [...ladderRows, dismantle(RAW), shop(RAW)],
      MATERIALS,
    );
    // the refined pick follows its raw ore for ladder AND specials
    expect(choices(REFINED, 'Agricium')).toEqual([
      1000, 971, 943, 852, 796, 667, 588, 500, 346, 0,
    ]);
  });

  it('modern shop-only material: 0 appended, never 500', () => {
    const choices = makeQualityChoicesFor([...ladderRows, shop(RAW)], MATERIALS);
    expect(choices(REFINED, 'Agricium')).toEqual([
      1000, 971, 943, 852, 796, 667, 588, 346, 0,
    ]);
  });

  it('shop opt-out (the Materials bulk-add): no q0 on modern or legacy snapshots', () => {
    const modern = makeQualityChoicesFor([...ladderRows, shop(RAW)], MATERIALS, { shop: false });
    expect(modern(REFINED, 'Agricium')).toEqual([1000, 971, 943, 852, 796, 667, 588, 346]);
    const legacy = makeQualityChoicesFor(ladderRows, MATERIALS, { shop: false });
    expect(legacy(REFINED, 'Agricium')).toEqual([1000, 971, 943, 852, 796, 667, 588, 346]);
  });

  it('legacy snapshot: the old ad-hoc q0 append, never 500', () => {
    const choices = makeQualityChoicesFor(ladderRows, MATERIALS);
    expect(choices(REFINED, 'Agricium')).toEqual([
      1000, 971, 943, 852, 796, 667, 588, 346, 0,
    ]);
  });

  it('curated polyfill still applies when only special rows are synced', () => {
    // Carinite: no synced gradation, curated vocab ladder, 018 shop row
    const carinite = material({ uuid: 'mat-car', name: 'Carinite (Mineral)' });
    const choices = makeQualityChoicesFor([shop('mat-car')], [carinite]);
    const out = choices('mat-car', 'Carinite (Mineral)');
    expect(out.length).toBeGreaterThan(1);
    expect(out[out.length - 1]).toBe(0); // shop row honored
    expect(out).toEqual([...out].sort((a, b) => b - a));
  });

  it('gradation-less, uncurated material keeps free entry ([])', () => {
    // a strict [0] picker would break recording odd-quality stock
    const dung = material({ uuid: 'mat-dung', name: 'Ranta Dung (Organic)' });
    const choices = makeQualityChoicesFor([shop('mat-dung')], [dung]);
    expect(choices('mat-dung', 'Ranta Dung (Organic)')).toEqual([]);
  });

  it('Sadaryx: curated ladder + curated dismantle 500 + synced shop 0', () => {
    const sadaryx = material({ uuid: 'mat-sad', name: 'Sadaryx (Mineral)' });
    const choices = makeQualityChoicesFor([shop('mat-sad')], [sadaryx]);
    expect(choices('mat-sad', 'Sadaryx (Mineral)')).toEqual([
      1000, 971, 940, 865, 797, 688, 510, 500, 258, 0,
    ]);
  });

  it('dedupes when a gradation constant is exactly 500', () => {
    const rows = [
      gradation('mat-x', 0, 300),
      gradation('mat-x', 1, 500),
      dismantle('mat-x'),
      shop('mat-x'),
    ];
    const choices = makeQualityChoicesFor(rows, [material({ uuid: 'mat-x', name: 'X' })]);
    expect(choices('mat-x', 'X')).toEqual([500, 300, 0]);
  });
});
