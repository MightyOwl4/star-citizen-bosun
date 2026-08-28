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
import { withChannel, transitRef, type ChangeContext } from '@/lib/api/channel';
import {
  cargoFromPicks,
  planHoldingDecrements,
  type CargoDraft,
  type TransitPick,
} from '@/lib/logistics';
import type { TransitCargoRow, TransitRow } from '@/types/materials';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface Transit extends TransitRow {
  cargo: TransitCargoRow[];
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
      return transits.map((t) => ({
        ...t,
        cargo: cargo.filter((c) => c.transit_id === t.id),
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
 * Start a manual transit: cargo copies the picked holdings rows, then
 * holdings at the origin shrink by the taken quantities (full takes
 * delete the row). Read-then-write like the other flows — fine at
 * single-user scale.
 */
export function useCreateTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTransitInput) => {
      const transitId = await insertTransit(
        userId,
        {
          means: input.means,
          carrier: input.carrier,
          origin_uuid: input.originUuid,
          destination_uuid: input.destinationUuid,
        },
        cargoFromPicks(input.picks),
      );
      const ctx = transitRef(transitId);
      for (const d of planHoldingDecrements(input.picks)) {
        if (d.quantity === null) {
          unwrap(await withChannel(supabase.from('holdings').delete().eq('id', d.id).select('id'), ctx));
        } else {
          unwrap(
            await withChannel(
              supabase.from('holdings').update({ quantity: d.quantity }).eq('id', d.id).select('id'),
              ctx,
            ),
          );
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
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

/** Cargo arrives: merge into holdings at the destination, close the transit. */
export function useCompleteTransit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (transit: Transit) => {
      for (const c of transit.cargo) {
        await mergeCargoIntoHoldings(c, transit.destination_uuid, transitRef(transit.id));
      }
      unwrap(
        await supabase
          .from('transits')
          .update({ status: 'completed', ended_at: new Date().toISOString() })
          .eq('id', transit.id)
          .select('id'),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      holdingsChanged(qc, userId);
    },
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
          .select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.transits(userId) }),
  });
}
