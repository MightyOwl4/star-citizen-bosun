/**
 * Synced UEX price data (feature 008) — global, cron-refreshed every
 * ~12h, world-readable. Long staleTime: the data itself only moves
 * twice a day.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import type { CommodityAvgRow, MarketEstimateRow, MarketPriceRow } from '@/types/trade';

const PRICE_STALE_MS = 30 * 60_000;

export function useMarketAverages() {
  return useQuery({
    queryKey: queryKeys.prices.market,
    staleTime: PRICE_STALE_MS,
    queryFn: (): Promise<MarketPriceRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('market_price_averages')
          .select(
            'item_uuid, quality_tier, operation, listings_count, price_avg, price_avg_week, price_avg_month, fetched_at',
          )
          // rows the sync couldn't resolve to our catalog are unusable here
          .not('item_uuid', 'is', null)
          .order('uex_item_id')
          .order('quality_tier')
          .order('operation')
          .range(from, to),
      ),
  });
}

export function useCommodityAverages() {
  return useQuery({
    queryKey: queryKeys.prices.commodities,
    staleTime: PRICE_STALE_MS,
    queryFn: (): Promise<CommodityAvgRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('commodity_price_averages')
          .select(
            'uex_commodity_id, commodity_uuid, commodity_name, price_buy_avg, price_sell_avg, fetched_at',
          )
          .order('uex_commodity_id')
          .range(from, to),
      ),
  });
}

/** Feature 024: per-(material, exact quality, op) estimates, daily. */
export function useMarketEstimates() {
  return useQuery({
    queryKey: queryKeys.prices.estimates,
    staleTime: PRICE_STALE_MS,
    queryFn: (): Promise<MarketEstimateRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('market_price_estimates')
          .select(
            'commodity_uuid, quality, operation, price_per_scu, unit, unit_price, blend_window, n_reliable, n_unclassified, n_storefront, n_sold_out, n_excluded, spread, unreliable, reason, computed_on, benchmark, benchmark_days, benchmark_patches, lifetime_listings',
          )
          .order('commodity_uuid')
          .order('quality')
          .order('operation')
          .range(from, to),
      ),
  });
}
