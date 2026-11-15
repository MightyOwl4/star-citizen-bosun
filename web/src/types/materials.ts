// Row shapes for feature 002 (supabase/migrations/00006).

/** one audit row of the holdings log (00006; channel-decorated by 00057, 031) */
export interface HoldingChangeRow {
  id: number;
  material_uuid: string | null;
  item_uuid: string | null;
  location_uuid: string;
  quality: number | null;
  change: 'created' | 'updated' | 'deleted';
  quantity_before: number | null;
  quantity_after: number | null;
  channel:
    | 'added'
    | 'edited'
    | 'deleted'
    | 'trade'
    | 'transit'
    | 'craft'
    | 'uncraft'
    | 'patch'
    | 'equip'
    | 'lost';
  ref_kind: 'trade' | 'transit' | 'craft' | null;
  ref_id: number | null;
  note: string | null;
  changed_at: string;
}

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

/**
 * A stashed item's per-slot ingredient qualities (00035). Absence =
 * uniform: no rows means every slot is assumed at the holding's
 * overall quality.
 */
export interface HoldingSlotQualityRow {
  holding_id: number;
  slot_ordinal: number;
  quality: number;
}

/**
 * A box line under a material holding (042): `count` identical boxes
 * of `capacity_scu`, each holding `fill_scu`. Absence = unboxed; a
 * holding whose quantity no longer equals sum(count × fill) is stale.
 */
export interface HoldingBoxRow {
  id: number;
  holding_id: number;
  capacity_scu: number;
  fill_scu: number;
  count: number;
  /** 'moved' (043): written by a transit's completion */
  source: 'scan' | 'manual' | 'moved';
  written_at: string;
}

/** the boxes a transit's cargo line carries (043, 00083) */
export interface TransitCargoBoxRow {
  id: number;
  cargo_id: number;
  capacity_scu: number;
  fill_scu: number;
  count: number;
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
  /** 'gradation' = the T0–T7 ladder; 'dismantle' (q500, sentinel index
   * -1) and 'shop' (q0, -2) are the special tiers outside it (018) */
  kind: 'gradation' | 'dismantle' | 'shop';
}

// ---- craft presets (00014): named slider configurations per item ----

export interface CraftPresetRow {
  id: number;
  user_id: string;
  item_uuid: string;
  name: string;
  is_default: boolean;
  /** 011: 'precise' = one value per slot, 'range' = min/max bounds */
  mode: 'precise' | 'range';
}

export interface CraftPresetValueRow {
  preset_id: number;
  /** slot ordinal on the item's blueprint */
  ordinal: number;
  /** the value (precise) or the lower bound (range) */
  quality: number;
  /** upper bound; null on precise values */
  quality_max: number | null;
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
  /** on-terminal row slot — display mirrors the refinery screen */
  position: number | null;
}

// ---- logistics transits (00019): cargo on the move, not safely
// stored anywhere — personal storage or a ship's cargo grid ----

export interface TransitRow {
  id: number;
  user_id: string;
  means: 'personal' | 'ship';
  /** free-text "where" (ship name etc.) until fleet management exists */
  carrier: string;
  origin_uuid: string;
  destination_uuid: string;
  status: 'in_transit' | 'completed' | 'lost';
  started_at: string;
  ended_at: string | null;
}

/** Same column semantics as HoldingRow so completion is a plain merge. */
export interface TransitCargoRow {
  id: number;
  transit_id: number;
  material_uuid: string | null;
  item_uuid: string | null;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  recorded_build: string;
}
