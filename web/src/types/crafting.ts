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

/** A hardpoint of a synced vehicle (00029) — the loadout's slots (027). */
export interface VehiclePortRow {
  vehicle_uuid: string;
  /** pre-order position in the flattened port tree (027b) */
  ordinal: number;
  /** the enclosing port's ordinal (a gun under its gimbal); null at the top */
  parent_ordinal: number | null;
  depth: number;
  name: string;
  port_type: string | null;
  sub_type: string | null;
  size_min: number | null;
  size_max: number | null;
  editable: boolean;
  /** the stock component; may not exist in items */
  equipped_item_uuid: string | null;
  equipped_item_name: string | null;
}

/** A slot on an item (00046) — a mining laser's module ports. */
export interface ItemPortRow {
  item_uuid: string;
  ordinal: number;
  name: string;
  port_type: string | null;
  sub_type: string | null;
  size_min: number | null;
  size_max: number | null;
  editable: boolean;
}

/** A flattened vehicle stat (00029): `grp` + dot-joined `key`. */
export interface VehicleStatRow {
  vehicle_uuid: string;
  grp: string;
  key: string;
  value_num: number | null;
  value_text: string | null;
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
  /** identity fields from item details (00013) */
  size: number | null;
  classifier: string | null;
  type_label: string | null;
  sub_type_label: string | null;
  image_url: string | null;
  /** sniffed by the sync — lets layout follow the true aspect ratio */
  image_width: number | null;
  image_height: number | null;
}

export interface BlueprintRow {
  uuid: string;
  /** the game's blueprint key — encodes the armor-set family
   * (BP_CRAFT_<family>_<piece>_<variant>), see lib/armorSet.ts */
  key: string;
  output_item_uuid: string;
  craft_time_seconds: number;
  is_available_by_default: boolean;
  unlocking_missions_count: number;
  /** fab categories from the scmdb source (00014) */
  fab_type: string | null;
  fab_subtype: string | null;
  /** 073: does anything in the game still give this blueprint */
  source_state: BlueprintSourceState;
  /** 073: an ingredient is not in the Catalog yet (shown as pending) */
  incomplete: boolean;
}

/** now = a current mission (or the game by default) gives it; earlier =
 * it sits in a reward pool no current mission points at; none = no
 * known source */
export type BlueprintSourceState = 'now' | 'earlier' | 'none';

/** 073: a reward pool a blueprint sits in */
export interface BlueprintRewardPoolRow {
  blueprint_uuid: string;
  pool_name: string;
  /** the source's grouping of pools: mission pools, an event, Wikelo */
  pool_source: string | null;
  /** a current mission points at this pool */
  current: boolean;
}

// ---- crafting workbench rows (00014, scmdb source) ----

export interface SlotRow {
  blueprint_uuid: string;
  ordinal: number;
  name: string | null;
}

export interface SlotOptionRow {
  blueprint_uuid: string;
  slot_ordinal: number;
  ordinal: number;
  kind: 'resource' | 'item';
  material_uuid: string | null;
  item_uuid: string | null;
  quantity: number;
  min_quality: number | null;
}

export interface SlotModifierRow {
  blueprint_uuid: string;
  slot_ordinal: number;
  ordinal: number;
  property_key: string;
  start_quality: number | null;
  end_quality: number | null;
  modifier_at_start: number | null;
  modifier_at_end: number | null;
}

export interface CraftingPropertyRow {
  key: string;
  name: string | null;
  unit: string | null;
  category: string | null;
}

export interface ItemStatRow {
  item_uuid: string;
  grp: string;
  key: string;
  value_num: number | null;
  value_text: string | null;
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

/** Vehicle catalog slice the Fleet stage 1 consumes (00029). Ports and
 * deep stats stay server-side until the loadout stage. */
export interface VehicleRow {
  uuid: string;
  name: string;
  /** the game's class name for the hull ("ORIG_m80") — how another
   * site is told which ship (074) */
  class_name: string | null;
  /** wiki slug `mfr-model` ("anvl-asgard") — the import matcher's second key */
  slug: string | null;
  manufacturer_name: string | null;
  manufacturer_code: string | null;
  role: string | null;
  career: string | null;
  size_label: string | null;
  production_status: string | null;
  cargo_capacity: number | null;
  personal_inventory_scu: number | null;
  crew_min: number | null;
  crew_max: number | null;
  health: number | null;
  shield_hp: number | null;
  speed_scm: number | null;
  speed_max: number | null;
  /** kg */
  mass: number | null;
  /** minutes / minutes / aUEC — the insurance nudge (013) */
  insurance_claim_time: number | null;
  insurance_expedite_time: number | null;
  insurance_expedite_cost: number | null;
  image_url: string | null;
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
