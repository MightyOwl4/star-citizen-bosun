/**
 * Logistics hooks (feature 007): transits — cargo moving between
 * storage locations in personal storage or a ship's cargo grid.
 * Creating a manual transit takes stock OUT of holdings at the origin;
 * completing one merges cargo INTO holdings at the destination;
 * a lost transit only flips status (the materials are gone).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { withChannel, type ChangeContext } from '@/lib/api/channel';
import {
  loadPayload,
  startTransitPayload,
  unloadPayload,
  type CargoDraft,
  type TransitPick,
  type UnloadPick,
} from '@/lib/logistics';
import type { BoxSpec } from '@/lib/boxes';
import type { TransitCargoBoxRow, TransitCargoRow, TransitRow } from '@/types/materials';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

/** a cargo line with the boxes it carries (043) — empty when it was
 * loaded by quantity or came from a refinery order */
export interface TransitCargo extends TransitCargoRow {
  boxes: BoxSpec[];
}

export interface Transit extends TransitRow {
  cargo: TransitCargo[];
}

export function useTransits() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.transits(userId),
    queryFn: async (): Promise<Transit[]> => {
      const transits = await fetchAllPages<TransitRow>((from, to) =>
        supabase
          .from('transits')
          .select(
            'id, user_id, means, carrier, origin_uuid, destination_uuid, status, started_at, ended_at',
          )
          .eq('user_id', userId)
          .order('started_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      );
      if (transits.length === 0) return [];
      const cargo = await fetchAllPages<TransitCargoRow>((from, to) =>
        supabase
          .from('transit_cargo')
          .select('id, transit_id, material_uuid, item_uuid, quality, quantity, unit, recorded_build')
          .in('transit_id', transits.map((t) => t.id))
          .order('quality')
          .order('id')
          .range(from, to),
      );
      const boxRows =
        cargo.length === 0
          ? []
          : await fetchAllPages<TransitCargoBoxRow>((from, to) =>
              supabase
                .from('transit_cargo_boxes')
                .select('id, cargo_id, capacity_scu, fill_scu, count')
                .in('cargo_id', cargo.map((c) => c.id))
                .order('capacity_scu', { ascending: false })
                .order('id')
                .range(from, to),
            );
      const boxesOf = (cargoId: number): BoxSpec[] =>
        boxRows
          .filter((b) => b.cargo_id === cargoId)
          .map((b) => ({ capacity: Number(b.capacity_scu), fill: Number(b.fill_scu), count: b.count }));
      return transits.map((t) => ({
        ...t,
        cargo: cargo.filter((c) => c.transit_id === t.id).map((c) => ({ ...c, boxes: boxesOf(c.id) })),
      }));
    },
  });
}

/** Insert the transit row + its cargo; returns the new transit id. */
async function insertTransit(
  userId: string,
  head: Pick<TransitRow, 'means' | 'carrier' | 'origin_uuid' | 'destination_uuid'>,
  cargo: CargoDraft[],
): Promise<number> {
  const [created] = unwrap<Array<{ id: number }>>(
    await supabase
      .from('transits')
      .insert({ ...head, user_id: userId })
      .select('id'),
  );
  unwrap(
    await supabase
      .from('transit_cargo')
      .insert(cargo.map((c) => ({ ...c, transit_id: created.id })))
      .select('id'),
  );
  return created.id;
}

/** Merge one cargo row into holdings at a location — one atomic
 * upsert_holding() call (00042); auth.uid() scopes the row. */
export async function mergeCargoIntoHoldings(
  cargo: CargoDraft,
  locationUuid: string,
  ctx: ChangeContext = { channel: 'added' },
): Promise<void> {
  const { error } = await withChannel(supabase.rpc('upsert_holding', {
    p_material_uuid: cargo.material_uuid,
    p_item_uuid: cargo.item_uuid,
    p_location_uuid: locationUuid,
    p_quality: cargo.quality,
    p_quantity: cargo.quantity,
    p_unit: cargo.unit,
    p_recorded_build: cargo.recorded_build,
  }), ctx);
  if (error) throw new Error(error.message);
}

export interface CreateTransitInput {
  means: 'personal' | 'ship';
  carrier: string;
  originUuid: string;
  destinationUuid: string;
  picks: TransitPick[];
}

/**
 * Start a manual transit — start_transit (00083), ONE transaction:
 * the server copies the picked holdings' identity into the cargo,
 * carries the chosen boxes along and shrinks the origin (by box when
 * boxes were picked, by quantity otherwise — the boxes go stale).
 */
export function useCreateTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTransitInput) => {
      const { error } = await supabase.rpc(
        'start_transit',
        startTransitPayload(
          {
            means: input.means,
            carrier: input.carrier,
            originUuid: input.originUuid,
            destinationUuid: input.destinationUuid,
          },
          input.picks,
        ),
      );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
}

/** Used by the refinery panel: yields become a transit's cargo directly. */
export function createTransitWithCargo(
  userId: string,
  head: Pick<TransitRow, 'means' | 'carrier' | 'origin_uuid' | 'destination_uuid'>,
  cargo: CargoDraft[],
): Promise<number> {
  return insertTransit(userId, head, cargo);
}

/** Cargo arrives — complete_transit (00083), one transaction: every
 * line merges into holdings at the destination, its boxes land under
 * the holding as 'moved' (identical boxes merge), the transit closes. */
export function useCompleteTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (transit: Transit) => {
      const { error } = await supabase.rpc('complete_transit', { p_transit_id: transit.id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
}

// ---- 069: amending a transit under way ---------------------------------

/** Leave cargo at a stop — unload_transit (00124), one transaction.
 * `picks: null` is everything aboard; a transit unloaded to nothing
 * closes as delivered at that place. */
export function useUnloadTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { transitId: number; locationUuid: string; picks: UnloadPick[] | null }) => {
      const { error } = await supabase.rpc(
        'unload_transit',
        unloadPayload(input.transitId, input.locationUuid, input.picks),
      );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
}

/** Take more aboard, from any place — load_transit (00124). */
export function useLoadTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { transitId: number; picks: TransitPick[] }) => {
      const { error } = await supabase.rpc('load_transit', loadPayload(input.transitId, input.picks));
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
}

/** Head somewhere else with the same cargo — redirect_transit (00124). */
export function useRedirectTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { transitId: number; destinationUuid: string }) => {
      const { error } = await supabase.rpc('redirect_transit', {
        p_transit_id: input.transitId,
        p_destination: input.destinationUuid,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.transits(userId) }),
  });
}

/**
 * Cargo lost (bad landing, bug, pirates): the record is KEPT as loss
 * history — only the status flips. Nothing returns to holdings.
 */
export function useLoseTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (transitId: number) => {
      unwrap(
        await supabase
          .from('transits')
          .update({ status: 'lost', ended_at: new Date().toISOString() })
          .eq('id', transitId)
          // only a transit still under way can be lost (069): a second
          // tab must not turn a delivered one into a loss
          .eq('status', 'in_transit')
          .select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.transits(userId) }),
  });
}
