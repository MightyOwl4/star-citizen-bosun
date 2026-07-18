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
