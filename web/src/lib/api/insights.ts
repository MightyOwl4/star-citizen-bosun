/**
 * Logbook section (feature 059): the summaries' reads. The logbook
 * ones are server-side aggregates over the caller's own events
 * (00110); refined totals read the yields with their order's date.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { chainDays, mergeEstimated, type BalanceBucket, type BalanceDay, type PlayDay, type YieldLike } from '@/lib/insights';
import type { LogbookEvent } from '@/lib/api/logbook';
import type { LogbookKind } from '@/lib/logbook';

export interface ShipCount {
  ship: string;
  boardings: number;
  borrowed: number;
  last_at: string;
}

export interface PlaceCount {
  code: string;
  arrivals: number;
  last_at: string;
}

async function rpcRows<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export function useBalanceDaily() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.logbookInsight(userId, 'balance'),
    queryFn: async (): Promise<BalanceDay[]> => {
      const day = (r: Record<string, unknown>, count: 'readings' | 'movements'): BalanceDay => ({
        day: String(r.day),
        opening: Number(r.opening),
        low: Number(r.low),
        high: Number(r.high),
        closing: Number(r.closing),
        readings: Number(r[count]),
      });
      // 061: the days before the first reading, worked back from the
      // logbook's aUEC movements
      const [read, estimated] = await Promise.all([
        rpcRows<Record<string, unknown>>('logbook_balance_daily'),
        rpcRows<Record<string, unknown>>('logbook_balance_estimate_daily'),
      ]);
      return chainDays(
        mergeEstimated(
          read.map((r) => day(r, 'readings')),
          estimated.map((r) => day(r, 'movements')),
        ),
      );
    },
  });
}

/**
 * The balance in candles of `hours` on the player's clock over the
 * last `days` days (00116) — the estimate included, each bucket
 * already opened at the previous point. `hours` null = not asked for.
 */
export function useBalanceBuckets(hours: number | null, days: number) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.logbookInsight(userId, 'balance'), 'buckets', hours, days],
    enabled: hours !== null,
    queryFn: async (): Promise<BalanceBucket[]> => {
      const { data, error } = await supabase.rpc('logbook_balance_buckets', { p_hours: hours, p_days: days });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        // a zone-less wall clock ("2026-12-16T18:00:00"): stamped as UTC
        ms: new Date(`${String(r.bucket).slice(0, 19)}Z`).getTime(),
        opening: Number(r.opening),
        low: Number(r.low),
        high: Number(r.high),
        closing: Number(r.closing),
        readings: Number(r.readings),
        estimated: r.estimated === true,
      }));
    },
  });
}

/** Playtime per player's day (060); empty until the desktop app sends sessions. */
export function usePlaytimeDaily() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.logbookInsight(userId, 'playtime'),
    queryFn: async (): Promise<PlayDay[]> =>
      (await rpcRows<Record<string, unknown>>('logbook_playtime_daily')).map((r) => ({
        day: String(r.day),
        sessions: Number(r.sessions),
        seconds: Number(r.seconds),
        longest: Number(r.longest),
      })),
  });
}

/** `days`: how far to look back; null = all the logbook holds. */
export function useShipCounts(days: number | null = null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.logbookInsight(userId, 'ships'), days],
    queryFn: async (): Promise<ShipCount[]> =>
      (await rpcRows<ShipCount>('logbook_ship_counts', days === null ? undefined : { p_days: days })).map((r) => ({
        ...r,
        boardings: Number(r.boardings),
        borrowed: Number(r.borrowed),
      })),
  });
}

export function usePlaceCounts(days: number | null = null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.logbookInsight(userId, 'places'), days],
    queryFn: async (): Promise<PlaceCount[]> =>
      (await rpcRows<PlaceCount>('logbook_place_counts', days === null ? undefined : { p_days: days })).map((r) => ({
        ...r,
        arrivals: Number(r.arrivals),
      })),
  });
}

/** Every refinery yield the account holds, with its order's date. */
export function useRefinedYields() {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.refinery(userId), 'yields-all'],
    queryFn: async (): Promise<YieldLike[]> => {
      const rows = await fetchAllPages<{
        material_uuid: string;
        yield_cscu: number;
        refinery_orders: { captured_at: string };
      }>((from, to) =>
        supabase
          .from('refinery_order_yields')
          .select('order_id, material_uuid, quality, yield_cscu, refinery_orders!inner(captured_at)')
          .order('order_id')
          .order('material_uuid')
          .order('quality')
          .range(from, to) as never,
      );
      return rows.map((r) => ({
        material_uuid: r.material_uuid,
        yield_cscu: Number(r.yield_cscu),
        captured_at: r.refinery_orders.captured_at,
      }));
    },
  });
}

export interface EventFilters {
  kind: LogbookKind | null;
  /** YYYY-MM-DD, inclusive; null = open */
  from: string | null;
  to: string | null;
  page: number;
  pageSize: number;
}

/** Raw data: one page of events, newest first, with the exact total. */
export function useLogbookEventPage(f: EventFilters) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.logbook(userId), 'page', f.kind ?? 'all', f.from, f.to, f.page, f.pageSize],
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<{ events: LogbookEvent[]; total: number }> => {
      let q = supabase.from('logbook_events').select('id, occurred_at, kind, payload', { count: 'exact' });
      if (f.kind) q = q.eq('kind', f.kind);
      if (f.from) q = q.gte('occurred_at', `${f.from}T00:00:00Z`);
      if (f.to) q = q.lte('occurred_at', `${f.to}T23:59:59.999Z`);
      const { data, error, count } = await q
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: false })
        .range(f.page * f.pageSize, (f.page + 1) * f.pageSize - 1);
      if (error) throw new Error(error.message);
      return { events: (data ?? []) as LogbookEvent[], total: count ?? 0 };
    },
  });
}
