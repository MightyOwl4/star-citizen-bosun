// Row shapes of the crafting dataset (supabase/migrations/00001).
// Hand-written until generated database types replace the stub.

export interface GameVersion {
  id: number;
  channel: 'LIVE' | 'PTU' | 'EPTU' | 'TECH-PREVIEW';
  build: string;
  status: 'syncing' | 'complete';
}

export interface MaterialRow {
  uuid: string;
  name: string;
  kind: 'raw_resource' | 'refined' | 'gem' | 'component' | 'unknown';
  unit: 'scu' | 'count';
  tier: string | null;
  /** source taxonomy: Ore (ship-mineable), Mineral (harvestable),
   * Metal, Gas, Organic, Vice, … (00010) */
  category: string | null;
  /** raw form → its refined counterpart (00004) */
  refines_to_uuid: string | null;
  has_ship_mineables: boolean;
  has_ground_vehicle_mineables: boolean;
  has_harvestables: boolean;
  has_fps_mineables: boolean;
  /** mining/scan scalars (00011) — mostly on the raw form */
  density_g_per_cc: number | null;
  instability: number | null;
  resistance: number | null;
  volatility: number | null;
  volatility_health_decay: number | null;
  signature: number | null;
  image_url: string | null;
}

export interface ItemRow {
  uuid: string;
  name: string;
  class: string | null;
  type: string | null;
  sub_type: string | null;
  grade: string | null;
  rarity: string | null;
  /** gem items link to their commodity/material record (00008) */
  commodity_uuid: string | null;
  image_url: string | null;
}

export interface BlueprintRow {
  uuid: string;
  output_item_uuid: string;
  craft_time_seconds: number;
  is_available_by_default: boolean;
  unlocking_missions_count: number;
}

export interface LocationRow {
  uuid: string;
  name: string;
  classification: string | null;
  system: string | null;
  parent_name: string | null;
  /** player inventory storage available (amenity-derived, 00012) */
  has_storage: boolean;
}

export interface EdgeRow {
  blueprint_uuid: string;
  ordinal: number;
  kind: 'resource' | 'item';
  material_uuid: string | null;
  item_uuid: string | null;
  quantity: number;
  unit: 'scu' | 'count';
}
