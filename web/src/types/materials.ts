// Row shapes for feature 002 (supabase/migrations/00006).

export interface HoldingRow {
  id: number;
  user_id: string;
  material_uuid: string | null;
  item_uuid: string | null;
  location_uuid: string;
  /**
   * Actual in-game quality value 0–1000 (quantized: only per-material
   * constants occur; see material_quality_tiers). null = unspecified.
   */
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  recorded_build: string;
  updated_at: string;
}

export interface CompositionRow {
  holding_id: number;
  material_uuid: string;
  /** independent 0–1000 quality of this constituent material */
  quality: number;
}

export interface QualityTierRow {
  material_uuid: string;
  tier_index: number;
  quality_value: number;
  bracket_min: number;
  bracket_max: number;
}

// ---- craft presets (00014): named slider configurations per item ----

export interface CraftPresetRow {
  id: number;
  user_id: string;
  item_uuid: string;
  name: string;
  is_default: boolean;
}

export interface CraftPresetValueRow {
  preset_id: number;
  /** slot ordinal on the item's blueprint */
  ordinal: number;
  quality: number;
}

// ---- refinery orders (00015): captured work orders, tied to their
// refinery location until the user explicitly transfers yields ----

export interface RefineryOrderRow {
  id: number;
  user_id: string;
  location_uuid: string;
  order_number: number;
  status: 'processing' | 'transferred';
  captured_at: string;
  eta: string | null;
  updated_at: string;
}

export interface RefineryYieldRow {
  order_id: number;
  material_uuid: string;
  quality: number;
  /** terminal shows cSCU; ÷100 → SCU at transfer/display */
  yield_cscu: number;
  done_cscu: number | null;
}
