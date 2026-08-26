/**
 * Stash hooks (DDD term: "Stash" is the player's ITEM holdings
 * context — materials stay under Materials). The holdings themselves
 * ride the Materials cache (same table, same query key); only the
 * per-slot ingredient qualities (00035) live here.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { HoldingSlotQualityRow } from '@/types/materials';

export interface CraftItemInput {
  itemUuid: string;
  /** the product's averaged quality, rounded */
  quality: number;
  locationUuid: string;
  recordedBuild: string;
  /** the true per-slot mix the item was crafted with (+ the material
   * chosen per slot, for the craft log's recipe derivation) */
  slotQualities: { slotOrdinal: number; quality: number; materialUuid?: string }[];
  /** the recipe (029 log); the wishlist entry supplies it when absent */
  blueprintUuid?: string;
  /** holdings to drain (empty when the deduct switch is off) */
  deductions: { holdingId: number; take: number }[];
  /** wishlist entry to fulfil (+1 crafted, same transaction) */
  wishlistEntryId?: number;
}

/**
 * Perform a craft via the craft_item() DB function (00036): deduct,
 * merge the product, and record its slot mix in ONE transaction. A
 * deduction whose holding no longer covers the take raises and rolls
 * the whole craft back — no negatives, no partial crafts (user call
 * 2026-08-09). The UI's availability check is a courtesy; the
 * function is the enforcement.
 */
export function useCraftItem() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CraftItemInput) => {
      const { error } = await supabase.rpc('craft_item', {
        p_item_uuid: input.itemUuid,
        p_quality: input.quality,
        p_location_uuid: input.locationUuid,
        p_recorded_build: input.recordedBuild,
        p_slot_qualities: input.slotQualities.map((s) => ({
          ordinal: s.slotOrdinal,
          quality: s.quality,
          material_uuid: s.materialUuid ?? null,
        })),
        p_deductions: input.deductions.map((d) => ({
          holding_id: d.holdingId,
          take: d.take,
        })),
        p_wishlist_entry_id: input.wishlistEntryId ?? null,
        p_blueprint_uuid: input.blueprintUuid ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.stash.slotQualities(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.craftLog(userId) });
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
