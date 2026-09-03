import { describe, expect, it } from 'vitest';
import { buildKindContext, holdingKindOf, KINDS, materialKindOf } from '@/lib/holdingKind';
import { rawForMap } from '@/lib/materialFamily';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import type { ItemRow, MaterialRow } from '@/types/crafting';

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

const mat = (
  uuid: string,
  name: string,
  kind: MaterialRow['kind'],
  category: string | null,
  refines_to_uuid: string | null = null,
): MaterialRow => ({
  uuid, name, kind, unit: 'scu', tier: null, category, refines_to_uuid,
  ...noFlags, image_url: null,
});

const item = (uuid: string, commodity_uuid: string | null = null): ItemRow =>
  ({ uuid, name: uuid, commodity_uuid }) as ItemRow;

// the ore pipeline: raw → refined (the refined side is what shops also sell at q0)
const AGRI_REF = mat('m-agri-ref', 'Agricium (Metal)', 'refined', 'Metal');
const AGRI_RAW = mat('m-agri-raw', 'Agricium (Ore)', 'raw_resource', 'Ore', 'm-agri-ref');
// flat commodity
const WIDOW = mat('m-widow', 'WiDoW (Vice)', 'raw_resource', 'Vice');
// harvestable gem — 'hand' crafting family, displayed under Materials
const HADANITE = mat('m-hada', 'Hadanite (Mineral)', 'raw_resource', 'Mineral');

const ctx = buildKindContext(
  [AGRI_REF, AGRI_RAW, WIDOW, HADANITE],
  [item('i-rifle'), item('i-hada-gem', 'm-hada')],
);

const of = (material_uuid: string | null, item_uuid: string | null, quality: number | null) =>
  holdingKindOf({ material_uuid, item_uuid, quality }, ctx);

describe('holdingKindOf', () => {
  it('splits the three shelves: pipeline material, item stash, flat commodity', () => {
    expect(of('m-agri-ref', null, 700)).toBe('material');
    expect(of('m-agri-raw', null, 314)).toBe('material');
    expect(of(null, 'i-rifle', 500)).toBe('stash');
    expect(of('m-widow', null, SHOP_QUALITY)).toBe('commodity');
  });

  it('q0 shop-refined metals are commodity ONLY (no dual, user call 2026-09-02)', () => {
    expect(of('m-agri-ref', null, SHOP_QUALITY)).toBe('commodity');
    expect(of('m-agri-ref', null, 950)).toBe('material');
    // the RAW side is not shop stock — q0 raw ore stays a material
    expect(of('m-agri-raw', null, SHOP_QUALITY)).toBe('material');
  });

  it('gem item rows resolve through their commodity material (Materials is their shelf)', () => {
    expect(of(null, 'i-hada-gem', null)).toBe('material');
    expect(of('m-hada', null, null)).toBe('material');
  });

  it('materialKindOf splits the buy pools: crafting shelf vs flat commodity (033)', () => {
    const rawFor = rawForMap([AGRI_REF, AGRI_RAW, WIDOW, HADANITE]);
    expect(materialKindOf(AGRI_REF, rawFor)).toBe('material');
    expect(materialKindOf(AGRI_RAW, rawFor)).toBe('material');
    expect(materialKindOf(HADANITE, rawFor)).toBe('material');
    expect(materialKindOf(WIDOW, rawFor)).toBe('commodity');
  });

  it('an unknown material uuid degrades to material, and KINDS keeps the tab order', () => {
    expect(of('m-ghost', null, null)).toBe('material');
    expect(KINDS).toEqual(['material', 'stash', 'commodity']);
  });
});
