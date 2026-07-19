/**
 * Logistics hooks (feature 007): transits — cargo moving between
 * storage locations in personal storage or a ship's cargo grid.
 * Creating a manual transit takes stock OUT of holdings at the origin;
 * completing one merges cargo INTO holdings at the destination;
 * a lost transit only flips status (the materials are gone).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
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
      const transits = unwrap<TransitRow[]>(
        await supabase
          .from('transits')
          .select(
            'id, user_id, means, carrier, origin_uuid, destination_uuid, status, started_at, ended_at',
          )
          .eq('user_id', userId)
          .order('started_at', { ascending: false }),
      );
      if (transits.length === 0) return [];
      const cargo = unwrap<TransitCargoRow[]>(
        await supabase
          .from('transit_cargo')
          .select('id, transit_id, material_uuid, item_uuid, quality, quantity, unit, recorded_build')
          .in('transit_id', transits.map((t) => t.id))
          .order('quality'),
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

/** Read-merge-write one cargo row into holdings at a location. */
export async function mergeCargoIntoHoldings(
  userId: string,
  cargo: CargoDraft,
  locationUuid: string,
): Promise<void> {
  let query = supabase
    .from('holdings')
    .select('id, quantity')
    .eq('user_id', userId)
    .eq('location_uuid', locationUuid);
  query =
    cargo.material_uuid !== null
      ? query.eq('material_uuid', cargo.material_uuid)
      : query.eq('item_uuid', cargo.item_uuid);
  query = cargo.quality === null ? query.is('quality', null) : query.eq('quality', cargo.quality);
  const existing = unwrap<Array<{ id: number; quantity: number }>>(await query);
  if (existing[0]) {
    unwrap(
      await supabase
        .from('holdings')
        .update({ quantity: Number(existing[0].quantity) + Number(cargo.quantity) })
        .eq('id', existing[0].id)
        .select('id'),
    );
  } else {
    unwrap(
      await supabase
        .from('holdings')
        .insert({
          user_id: userId,
          material_uuid: cargo.material_uuid,
          item_uuid: cargo.item_uuid,
          location_uuid: locationUuid,
          quality: cargo.quality,
          quantity: cargo.quantity,
          unit: cargo.unit,
          recorded_build: cargo.recorded_build,
        })
        .select('id'),
    );
  }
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
      await insertTransit(
        userId,
        {
          means: input.means,
          carrier: input.carrier,
          origin_uuid: input.originUuid,
          destination_uuid: input.destinationUuid,
        },
        cargoFromPicks(input.picks),
      );
      for (const d of planHoldingDecrements(input.picks)) {
        if (d.quantity === null) {
          unwrap(await supabase.from('holdings').delete().eq('id', d.id).select('id'));
        } else {
          unwrap(
            await supabase
              .from('holdings')
              .update({ quantity: d.quantity })
              .eq('id', d.id)
              .select('id'),
          );
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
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
        await mergeCargoIntoHoldings(userId, c, transit.destination_uuid);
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
      qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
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
