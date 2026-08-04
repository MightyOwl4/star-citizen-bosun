/**
 * Refinery orders (feature 005): captured from the desktop app's
 * screen capture, tied to the refinery's location until the user
 * explicitly transfers yields into holdings at a chosen storage
 * location (station inventory or a docked ship — any storage location
 * for now; "logistics"/in-transit states come later).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { createTransitWithCargo } from '@/lib/api/logistics';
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
      const orders = unwrap<RefineryOrderRow[]>(
        await supabase
          .from('refinery_orders')
          .select(
            'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at',
          )
          .eq('user_id', userId)
          .eq('status', 'processing')
          .order('eta', { ascending: true, nullsFirst: false }),
      );
      if (orders.length === 0) return [];
      // rows in on-terminal order (position, stamped at capture) so a
      // side-by-side comparison with the refinery screen just works;
      // legacy rows without a position sort last, by quality
      const yields = unwrap<RefineryYieldRow[]>(
        await supabase
          .from('refinery_order_yields')
          .select('order_id, material_uuid, quality, yield_cscu, done_cscu, position')
          .in('order_id', orders.map((o) => o.id))
          .order('position', { nullsFirst: false })
          .order('quality'),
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
  materialUuid: string | null;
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
      f.materialUuid,
    ],
    // keep the previous page on screen while the next one loads
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<RefineryLogPage> => {
      // the material filter rides a PostgREST inner join: only orders
      // with a matching yield row survive, parents never duplicate
      let q = supabase
        .from('refinery_orders')
        .select(
          f.materialUuid
            ? 'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at, refinery_order_yields!inner(material_uuid)'
            : 'id, user_id, location_uuid, order_number, status, captured_at, eta, updated_at',
          { count: 'exact' },
        )
        .eq('user_id', userId)
        .order('captured_at', { ascending: false })
        .order('id', { ascending: false });
      if (f.from) q = q.gte('captured_at', `${f.from}T00:00:00Z`);
      if (f.to) q = q.lte('captured_at', `${f.to}T23:59:59.999Z`);
      if (f.materialUuid) {
        q = q.eq('refinery_order_yields.material_uuid', f.materialUuid);
      }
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
        const scu = y.yield_cscu / 100;
        const existing = unwrap<Array<{ id: number; quantity: number }>>(
          await supabase
            .from('holdings')
            .select('id, quantity')
            .eq('user_id', userId)
            .eq('material_uuid', y.material_uuid)
            .is('item_uuid', null)
            .eq('location_uuid', input.destinationUuid)
            .eq('quality', y.quality),
        );
        if (existing[0]) {
          unwrap(
            await supabase
              .from('holdings')
              .update({ quantity: Number(existing[0].quantity) + scu })
              .eq('id', existing[0].id)
              .select('id'),
          );
        } else {
          unwrap(
            await supabase
              .from('holdings')
              .insert({
                user_id: userId,
                material_uuid: y.material_uuid,
                item_uuid: null,
                location_uuid: input.destinationUuid,
                quality: y.quality,
                quantity: scu,
                unit: 'scu',
                recorded_build: input.recordedBuild,
              })
              .select('id'),
          );
        }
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
      qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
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
