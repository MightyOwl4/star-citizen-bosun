/**
 * Refinery orders (feature 005): captured from the desktop app's
 * screen capture, tied to the refinery's location until the user
 * explicitly transfers yields into holdings at a chosen storage
 * location (station inventory or a docked ship — any storage location
 * for now; "logistics"/in-transit states come later).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { withChannel } from '@/lib/api/channel';
import { fetchAllPages } from '@/lib/api/paging';
import { createTransitWithCargo } from '@/lib/api/logistics';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { cargoFromYields } from '@/lib/logistics';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { RefineryOrderRow, RefineryYieldRow } from '@/types/materials';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface RefineryOrder extends RefineryOrderRow {
  yields: RefineryYieldRow[];
}

export function useRefineryOrders() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.refinery(userId),
    queryFn: async (): Promise<RefineryOrder[]> => {
      const orders = await fetchAllPages<RefineryOrderRow>((from, to) =>
        supabase
          .from('refinery_orders')
          .select(
            'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at',
          )
          .eq('user_id', userId)
          .eq('status', 'processing')
          .order('eta', { ascending: true, nullsFirst: false })
          .order('id')
          .range(from, to),
      );
      if (orders.length === 0) return [];
      // rows in on-terminal order (position, stamped at capture) so a
      // side-by-side comparison with the refinery screen just works;
      // legacy rows without a position sort last, by quality (the
      // trailing PK columns only make paging deterministic)
      const yields = await fetchAllPages<RefineryYieldRow>((from, to) =>
        supabase
          .from('refinery_order_yields')
          .select('order_id, material_uuid, quality, yield_cscu, done_cscu, position')
          .in('order_id', orders.map((o) => o.id))
          .order('position', { nullsFirst: false })
          .order('quality')
          .order('order_id')
          .order('material_uuid')
          .range(from, to),
      );
      return orders.map((o) => ({
        ...o,
        yields: yields.filter((y) => y.order_id === o.id),
      }));
    },
  });
}

export interface RefineryLogFilters {
  /** 0-based */
  page: number;
  pageSize: number;
  /** yyyy-mm-dd, inclusive */
  from: string | null;
  /** yyyy-mm-dd, inclusive */
  to: string | null;
  /** any-of; empty = all materials */
  materials: string[];
  /** inclusive quality bounds; null = open */
  qMin: number | null;
  qMax: number | null;
}

/** Does a yield row directly match the log's material/quality filter?
 * The server keeps orders with at least ONE matching yield; the view
 * subdues the siblings that don't. */
export function yieldMatches(
  y: { material_uuid: string; quality: number },
  f: Pick<RefineryLogFilters, 'materials' | 'qMin' | 'qMax'>,
): boolean {
  return (
    (f.materials.length === 0 || f.materials.includes(y.material_uuid)) &&
    (f.qMin === null || y.quality >= f.qMin) &&
    (f.qMax === null || y.quality <= f.qMax)
  );
}

export interface RefineryLogPage {
  orders: RefineryOrder[];
  total: number;
}

/** The refinement log: ALL captured orders (any status), newest first,
 * paginated server-side with date-range and material filters. */
export function useRefineryLog(f: RefineryLogFilters) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [
      ...queryKeys.refinery(userId),
      'log',
      f.page,
      f.pageSize,
      f.from,
      f.to,
      f.materials,
      f.qMin,
      f.qMax,
    ],
    // keep the previous page on screen while the next one loads
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<RefineryLogPage> => {
      // the material/quality filters ride a PostgREST inner join: only
      // orders with a yield row matching ALL of them survive, parents
      // never duplicate
      const yieldFilter = f.materials.length > 0 || f.qMin !== null || f.qMax !== null;
      let q = supabase
        .from('refinery_orders')
        .select(
          yieldFilter
            ? 'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at, refinery_order_yields!inner(material_uuid, quality)'
            : 'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at',
          { count: 'exact' },
        )
        .eq('user_id', userId)
        .order('captured_at', { ascending: false })
        .order('id', { ascending: false });
      if (f.from) q = q.gte('captured_at', `${f.from}T00:00:00Z`);
      if (f.to) q = q.lte('captured_at', `${f.to}T23:59:59.999Z`);
      if (f.materials.length > 0) {
        q = q.in('refinery_order_yields.material_uuid', f.materials);
      }
      if (f.qMin !== null) q = q.gte('refinery_order_yields.quality', f.qMin);
      if (f.qMax !== null) q = q.lte('refinery_order_yields.quality', f.qMax);
      const { data, error, count } = await q.range(
        f.page * f.pageSize,
        (f.page + 1) * f.pageSize - 1,
      );
      if (error) throw new Error(error.message);
      const orders = (data ?? []) as unknown as RefineryOrderRow[];
      if (orders.length === 0) return { orders: [], total: count ?? 0 };
      // full yield sets for the page's orders (the filtered embed above
      // carries only the matching material)
      const yields = unwrap<RefineryYieldRow[]>(
        await supabase
          .from('refinery_order_yields')
          .select('order_id, material_uuid, quality, yield_cscu, done_cscu, position')
          .in('order_id', orders.map((o) => o.id))
          .order('position', { nullsFirst: false })
          .order('quality'),
      );
      return {
        orders: orders.map((o) => ({
          ...o,
          yields: yields.filter((y) => y.order_id === o.id),
        })),
        total: count ?? 0,
      };
    },
  });
}

/**
 * The explicit "transfer to <storage location>": each yield row merges
 * into holdings at the destination ((material, quality, location) key,
 * cSCU ÷ 100 → SCU), then the order flips to 'transferred'.
 */
export function useTransferOrder() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      order: RefineryOrder;
      destinationUuid: string;
      recordedBuild: string;
    }) => {
      for (const y of input.order.yields) {
        // one atomic merge per yield row (upsert_holding, 00042)
        const { error } = await withChannel(supabase.rpc('upsert_holding', {
          p_material_uuid: y.material_uuid,
          p_item_uuid: null,
          p_location_uuid: input.destinationUuid,
          p_quality: y.quality,
          p_quantity: y.yield_cscu / 100,
          p_unit: 'scu',
          p_recorded_build: input.recordedBuild,
        }), { channel: 'added' });
        if (error) throw new Error(error.message);
      }
      unwrap(
        await supabase
          .from('refinery_orders')
          .update({ status: 'transferred', updated_at: new Date().toISOString() })
          .eq('id', input.order.id)
          .select('id'),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.refinery(userId) });
      holdingsChanged(qc, userId);
    },
  });
}

/**
 * Transfer to a TRANSIT instead of a storage location (feature 007):
 * the yields become the cargo of a new transit whose origin is the
 * refinery station — they never touch holdings at the origin. The
 * order flips to 'transferred' exactly like a normal transfer.
 */
export function useTransferOrderToTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      order: RefineryOrder;
      means: 'personal' | 'ship';
      carrier: string;
      destinationUuid: string;
      recordedBuild: string;
    }) => {
      await createTransitWithCargo(
        userId,
        {
          means: input.means,
          carrier: input.carrier,
          origin_uuid: input.order.location_uuid,
          destination_uuid: input.destinationUuid,
        },
        cargoFromYields(input.order.yields, input.recordedBuild),
      );
      unwrap(
        await supabase
          .from('refinery_orders')
          .update({ status: 'transferred', updated_at: new Date().toISOString() })
          .eq('id', input.order.id)
          .select('id'),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.refinery(userId) });
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
    },
  });
}

/**
 * Manual escape hatch: delete a captured order outright (yield rows
 * cascade). For when capture/merge state got messed up and the user
 * wants to recapture from a clean slate — nothing touches holdings.
 */
export function useDiscardOrder() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: number) => {
      const result = await supabase
        .from('refinery_orders')
        .delete()
        .eq('id', orderId)
        .eq('user_id', userId);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.refinery(userId) });
    },
  });
}
