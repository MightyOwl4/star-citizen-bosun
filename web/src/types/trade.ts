// Row shapes for feature 008 (supabase/migrations/00020).

/** Player-marketplace average per (item, UEX bracket, operation). */
export interface MarketPriceRow {
  item_uuid: string;
  quality_tier: number;
  operation: 'buy' | 'sell';
  /** active listings behind the average — the confidence signal */
  listings_count: number;
  price_avg: number | null;
  price_avg_week: number | null;
  price_avg_month: number | null;
  fetched_at: string;
}

/** Per-commodity terminal baseline (from the UEX commodities list). */
export interface CommodityAvgRow {
  uex_commodity_id: number;
  commodity_uuid: string | null;
  commodity_name: string;
  price_buy_avg: number | null;
  price_sell_avg: number | null;
  fetched_at: string;
}

export type TradeDirection = 'buy' | 'sell' | 'donate';

export interface TradeRow {
  id: number;
  user_id: string;
  /** 068: 'donate' is something given away — goods without a price,
   * money as the bundle-shaped line, or both */
  direction: TradeDirection;
  /** 'direct' = hand to hand, a donation's only channel */
  facility: 'commodity' | 'uex' | 'discord' | 'direct';
  peer_handle: string;
  location_uuid: string | null;
  transit_id: number | null;
  /** game build the deal happened under — patch economies differ */
  recorded_build: string;
  traded_at: string;
  /** 058: the other player's in-game name, when recorded from a transfer */
  peer_ign?: string;
  /** 058: the logbook event this trade was recorded from, if any */
  logbook_event_id?: number | null;
}

/** Same subject semantics as HoldingRow, plus the agreed pricing. */
export interface TradeLineRow {
  id: number;
  trade_id: number;
  material_uuid: string | null;
  item_uuid: string | null;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  /** aUEC per unit — null with `amount`: the line rode in a bundle
   * (047), no price of its own was agreed */
  unit_price: number | null;
  /** line total as dealt (aUEC, never the quantity); null in a bundle */
  amount: number | null;
  /** 070: on a bundle line only — the lot was `quantity` whole copies
   * of this Stash set (the name as it was when the sale was recorded) */
  set_name: string | null;
}

/** the boxes a sell line handed over (043, 00083) */
export interface TradeLineBoxRow {
  id: number;
  line_id: number;
  capacity_scu: number;
  fill_scu: number;
  count: number;
}

/**
 * Bosun's own patch-aware market estimate per (material, EXACT
 * quality, operation) — feature 024 (supabase/migrations/00043).
 * Replaces the bracket average wherever one exists; `unreliable` +
 * `reason` drive the warning glyph, never a dimmed cell.
 */
export interface MarketEstimateRow {
  commodity_uuid: string;
  quality: number;
  operation: 'buy' | 'sell';
  /** mirror of unit_price, kept until the column is dropped (064) */
  price_per_scu: number;
  /** 064: the unit every price on the row is in — the good's native
   * unit; absent on a row written before it (SCU) */
  unit?: 'scu' | 'piece';
  /** 064: the estimate, in `unit`; null on a row written before it */
  unit_price?: number | null;
  blend_window: 'week' | 'month' | 'previous_patch' | 'benchmark';
  n_reliable: number;
  n_unclassified: number;
  n_storefront: number;
  n_sold_out: number;
  n_excluded: number;
  spread: number | null;
  unreliable: boolean;
  reason: string | null;
  computed_on: string;
  /** 024b: long-term benchmark from Bosun's own daily medians, all patches */
  benchmark: number | null;
  benchmark_days: number;
  benchmark_patches: number;
  lifetime_listings: number;
}
