/**
 * Stash hooks (DDD term: "Stash" is the player's ITEM holdings
 * context — materials stay under Materials). The holdings themselves
 * ride the Materials cache (same table, same query key); only the
 * per-slot ingredient qualities (00035) live here.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { DeductionTake } from '@/lib/stash';
import type { HoldingSlotQualityRow } from '@/types/materials';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface CraftItemInput {
  itemUuid: string;
  /** the product's averaged quality, rounded */
  quality: number;
  locationUuid: string;
  recordedBuild: string;
  /** the true per-slot mix the item was crafted with */
  slotQualities: { slotOrdinal: number; quality: number }[];
  /** holdings to drain (empty when the deduct switch is off) */
  deductions: DeductionTake[];
}

/**
 * Perform a craft: merge the product into the stash (the Materials
 * merge-on-entry idiom), record its slot mix, and drain the consumed
 * holdings. Sequential client-side writes at single-user scale — same
 * trade-off as useUpsertHolding; revisit with a DB function if it
 * ever bites.
 */
export function useCraftItem() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CraftItemInput) => {
      const existing = unwrap<{ id: number; quantity: number }[]>(
        await supabase
          .from('holdings')
          .select('id, quantity')
          .eq('user_id', userId)
          .eq('item_uuid', input.itemUuid)
          .eq('location_uuid', input.locationUuid)
          .eq('quality', input.quality),
      );
      let holdingId: number;
      if (existing.length > 0) {
        holdingId = existing[0].id;
        unwrap(
          await supabase
            .from('holdings')
            .update({ quantity: Number(existing[0].quantity) + 1 })
            .eq('id', holdingId)
            .select('id'),
        );
      } else {
        const inserted = unwrap<{ id: number }[]>(
          await supabase
            .from('holdings')
            .insert({
              user_id: userId,
              material_uuid: null,
              item_uuid: input.itemUuid,
              location_uuid: input.locationUuid,
              quality: input.quality,
              quantity: 1,
              unit: 'count',
              recorded_build: input.recordedBuild,
            })
            .select('id'),
        );
        holdingId = inserted[0].id;
      }

      // slot mix describes the holding as last written (00035)
      unwrap(
        await supabase
          .from('holding_slot_qualities')
          .delete()
          .eq('holding_id', holdingId)
          .select('holding_id'),
      );
      if (input.slotQualities.length > 0) {
        unwrap(
          await supabase
            .from('holding_slot_qualities')
            .insert(
              input.slotQualities.map((s) => ({
                holding_id: holdingId,
                slot_ordinal: s.slotOrdinal,
                quality: s.quality,
              })),
            )
            .select('holding_id'),
        );
      }

      for (const d of input.deductions) {
        if (d.remaining > 0) {
          unwrap(
            await supabase
              .from('holdings')
              .update({ quantity: d.remaining })
              .eq('id', d.holdingId)
              .select('id'),
          );
        } else {
          unwrap(
            await supabase.from('holdings').delete().eq('id', d.holdingId).select('id'),
          );
        }
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.stash.slotQualities(userId) });
    },
  });
}

export function useHoldingSlotQualities() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.stash.slotQualities(userId),
    queryFn: (): Promise<HoldingSlotQualityRow[]> =>
      // RLS scopes rows to the caller's holdings — no user_id column
      fetchAllPages((from, to) =>
        supabase
          .from('holding_slot_qualities')
          .select('holding_id, slot_ordinal, quality')
          .order('holding_id')
          .order('slot_ordinal')
          .range(from, to),
      ),
  });
}
