// One coherent fixture world shared by the tool tests.
import type { Dataset } from './helpers.ts';

export const M = {
  copper: '11111111-0000-4000-8000-000000000001',
  steel: '11111111-0000-4000-8000-000000000002',
  hadanite: '11111111-0000-4000-8000-000000000003',
  sadaryx: '11111111-0000-4000-8000-000000000004',
};
export const I = {
  pistol: 'aaaaaaaa-0000-4000-8000-000000000001',
  frame: 'aaaaaaaa-0000-4000-8000-000000000002',
  hadaniteGem: 'aaaaaaaa-0000-4000-8000-000000000003',
  placeholder: 'aaaaaaaa-0000-4000-8000-000000000004',
};
export const BP = {
  pistol: 'bbbbbbbb-0000-4000-8000-000000000001',
  frame: 'bbbbbbbb-0000-4000-8000-000000000002',
};
export const L = {
  daymar: 'cccccccc-0000-4000-8000-000000000001',
  area18: 'cccccccc-0000-4000-8000-000000000002',
};
export const V = {
  cutterBase: 'dddddddd-0000-4000-8000-000000000001',
  cutterBlue: 'dddddddd-0000-4000-8000-000000000002',
  cutterCollector: 'dddddddd-0000-4000-8000-000000000003',
  cutterWikelo: 'dddddddd-0000-4000-8000-000000000004',
  polaris: 'dddddddd-0000-4000-8000-000000000005',
};

export const GV = 42;

const material = (uuid: string, name: string, extra: object) => ({
  game_version_id: GV,
  uuid,
  name,
  kind: 'raw_resource',
  unit: 'scu',
  tier: 1,
  category: 'Metal',
  refines_to_uuid: null,
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
  density_g_per_cc: null,
  instability: null,
  resistance: null,
  volatility: null,
  ...extra,
});

const vehicle = (uuid: string, name: string, slug: string, status = 'flight-ready') => ({
  game_version_id: GV,
  uuid,
  name,
  slug,
  manufacturer_name: 'Drake',
  manufacturer_code: 'DRAK',
  role: 'Multi-Role',
  career: 'Starter',
  size_label: 'Small',
  production_status: status,
  cargo_capacity: 4,
  crew_min: 1,
  crew_max: 2,
});

export function world(): Dataset {
  return {
    game_versions: [
      { id: 40, channel: 'PTU', build: '4.11.0-PTU.1', status: 'complete' },
      { id: 41, channel: 'LIVE', build: '4.10.0-LIVE.1', status: 'complete' },
      { id: GV, channel: 'LIVE', build: '4.10.1-LIVE.9999999', status: 'complete' },
      { id: 43, channel: 'LIVE', build: '4.10.2-LIVE.5', status: 'syncing' },
    ],
    crafting_meta: [
      {
        game_version_id: GV,
        scmdb_version: 'v7',
        dismantle_efficiency: 0.5,
        dismantle_time_seconds: 10,
      },
    ],
    pu_versions: [{ version: '4.10', seen_at: '2026-11-01T00:00:00Z' }],
    materials: [
      material(M.copper, 'Copper', {
        has_ship_mineables: true,
        refines_to_uuid: M.steel,
        density_g_per_cc: 8.9,
      }),
      material(M.steel, 'Steel', { kind: 'refined', category: 'Metal' }),
      material(M.hadanite, 'Hadanite', { kind: 'gem', unit: 'count', category: 'Gem' }),
      material(M.sadaryx, 'Sadaryx (Gem)', { kind: 'gem', unit: 'count', category: 'Gem' }),
    ],
    material_quality_tiers: [
      { game_version_id: GV, material_uuid: M.copper, tier_index: -2, quality_value: 0, bracket_min: 0, bracket_max: 0, kind: 'shop' },
      { game_version_id: GV, material_uuid: M.copper, tier_index: -1, quality_value: 500, bracket_min: 500, bracket_max: 500, kind: 'dismantle' },
      { game_version_id: GV, material_uuid: M.copper, tier_index: 0, quality_value: 300, bracket_min: 1, bracket_max: 499, kind: 'gradation' },
    ],
    items: [
      { game_version_id: GV, uuid: I.pistol, name: 'Scourge Pistol', class: 'WeaponPersonal', type: 'Pistol', sub_type: null, grade: 'A', rarity: 'common', commodity_uuid: null, size: 1, type_label: 'Sidearm', sub_type_label: null },
      { game_version_id: GV, uuid: I.frame, name: 'Pistol Frame', class: 'Part', type: 'Component', sub_type: null, grade: null, rarity: null, commodity_uuid: null, size: 1, type_label: 'Part', sub_type_label: null },
      { game_version_id: GV, uuid: I.hadaniteGem, name: 'Hadanite', class: 'Gem', type: 'Commodity', sub_type: null, grade: null, rarity: null, commodity_uuid: M.hadanite, size: 1, type_label: null, sub_type_label: null },
      { game_version_id: GV, uuid: I.placeholder, name: 'PLACEHOLDER gun', class: null, type: null, sub_type: null, grade: null, rarity: null, commodity_uuid: null, size: null, type_label: null, sub_type_label: null },
    ],
    blueprints: [
      { game_version_id: GV, uuid: BP.pistol, key: 'pistol_bp', output_item_uuid: I.pistol, craft_time_seconds: 60, is_available_by_default: true, unlocking_missions_count: 0, fab_type: 'weapon', fab_subtype: 'small' },
      { game_version_id: GV, uuid: BP.frame, key: 'frame_bp', output_item_uuid: I.frame, craft_time_seconds: 30, is_available_by_default: true, unlocking_missions_count: 0, fab_type: 'parts', fab_subtype: null },
    ],
    blueprint_slots: [
      { game_version_id: GV, blueprint_uuid: BP.pistol, ordinal: 1, name: 'Casing' },
      { game_version_id: GV, blueprint_uuid: BP.pistol, ordinal: 2, name: 'Core' },
      { game_version_id: GV, blueprint_uuid: BP.frame, ordinal: 1, name: 'Metal' },
    ],
    blueprint_slot_options: [
      { game_version_id: GV, blueprint_uuid: BP.pistol, slot_ordinal: 1, ordinal: 1, kind: 'resource', material_uuid: M.steel, item_uuid: null, quantity: 2, min_quality: 100 },
      { game_version_id: GV, blueprint_uuid: BP.pistol, slot_ordinal: 2, ordinal: 1, kind: 'item', material_uuid: null, item_uuid: I.frame, quantity: 1, min_quality: null },
      { game_version_id: GV, blueprint_uuid: BP.pistol, slot_ordinal: 2, ordinal: 2, kind: 'resource', material_uuid: M.copper, item_uuid: null, quantity: 3, min_quality: 0 },
      { game_version_id: GV, blueprint_uuid: BP.frame, slot_ordinal: 1, ordinal: 1, kind: 'resource', material_uuid: M.copper, item_uuid: null, quantity: 1.5, min_quality: 0 },
    ],
    blueprint_slot_modifiers: [
      { game_version_id: GV, blueprint_uuid: BP.pistol, slot_ordinal: 1, ordinal: 1, property_key: 'dmg', start_quality: 0, end_quality: 950, modifier_at_start: 0.9, modifier_at_end: 1.1 },
    ],
    crafting_properties: [
      { game_version_id: GV, key: 'dmg', name: 'Damage', unit: '%', category: 'weapon' },
    ],
    dismantle_blacklist: [{ game_version_id: GV, material_uuid: M.copper }],
    blueprint_ingredients: [],
    blueprint_dismantle_returns: [
      { game_version_id: GV, blueprint_uuid: BP.pistol, ordinal: 1, kind: 'resource', material_uuid: M.steel, item_uuid: null, quantity: 1, unit: 'scu' },
      { game_version_id: GV, blueprint_uuid: BP.pistol, ordinal: 2, kind: 'resource', material_uuid: M.copper, item_uuid: null, quantity: 0.5, unit: 'scu' },
    ],
    vehicles: [
      vehicle(V.cutterBase, 'Cutter', 'drak-cutter'),
      vehicle(V.cutterBlue, 'Cutter', 'drak-cutter-blue'),
      vehicle(V.cutterCollector, 'Cutter Collector', 'drak-cutter-collector'),
      vehicle(V.cutterWikelo, 'Cutter Wikelo Edition', 'drak-cutter-we'),
      vehicle(V.polaris, 'Polaris', 'rsi-polaris', 'in-concept'),
    ],
    locations: [
      { game_version_id: GV, uuid: L.daymar, name: 'Daymar', classification: 'moon', system: 'Stanton', parent_name: 'Crusader', has_storage: false },
      { game_version_id: GV, uuid: L.area18, name: 'Area18', classification: 'city', system: 'Stanton', parent_name: 'ArcCorp', has_storage: true },
    ],
    location_amenities: [
      { game_version_id: GV, location_uuid: L.area18, name: 'Trade Terminal' },
    ],
    material_location_odds: [
      { game_version_id: GV, material_uuid: M.copper, location_uuid: L.area18, group_probability: 0.3, relative_probability: 0.1, quality_min: 100, quality_max: 400 },
      { game_version_id: GV, material_uuid: M.copper, location_uuid: L.daymar, group_probability: 0.8, relative_probability: 0.4, quality_min: 200, quality_max: 800 },
    ],
    deposits: [
      { game_version_id: GV, key: 'dep1', label: 'Igneous Cluster', cluster_min_size: 2, cluster_max_size: 8, cluster_probability: 0.6 },
    ],
    deposit_materials: [
      { game_version_id: GV, deposit_key: 'dep1', ordinal: 1, material_uuid: M.copper, quality_min: 300, quality_max: 700, quality_mean: 500, min_percentage: 10, max_percentage: 40 },
    ],
    deposit_locations: [
      { game_version_id: GV, deposit_key: 'dep1', location_uuid: L.daymar },
    ],
    market_price_estimates: [
      est(M.copper, 905, 'sell', 1100, { unreliable: false }),
      est(M.copper, 907, 'sell', 1200, { unreliable: false }),
      est(M.copper, 907, 'buy', 900, { unreliable: false }),
      est(M.copper, 970, 'sell', 2000, {
        unreliable: true,
        reason: '1 listing',
        blend_window: 'benchmark',
        benchmark: 1900,
        benchmark_days: 40,
        benchmark_patches: 3,
        lifetime_listings: 2,
      }),
    ],
  };
}

function est(
  commodity_uuid: string,
  quality: number,
  operation: 'buy' | 'sell',
  price: number,
  extra: object,
) {
  return {
    commodity_uuid,
    quality,
    operation,
    price_per_scu: price,
    blend_window: 'week',
    game_version: '4.10',
    n_reliable: 5,
    n_unclassified: 1,
    n_storefront: 1,
    n_sold_out: 2,
    n_excluded: 4,
    spread: 0.2,
    unreliable: false,
    reason: null,
    computed_on: '2026-11-06',
    benchmark: null,
    benchmark_days: null,
    benchmark_patches: null,
    lifetime_listings: 10,
    ...extra,
  };
}
