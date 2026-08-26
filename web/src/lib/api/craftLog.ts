/**
 * Craft log (029): one row per craft_item() call — the fact of a
 * craft, independent of where the product went. Reads are own rows
 * via RLS; undo goes through undo_craft() (unit out, refunds in when
 * deducted, wishlist count down, row gone) — the DB refuses when the
 * unit is no longer at the crafting location.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface CraftLogSlot {
  ordinal: number;
  quality: number;
  /** the material chosen for the slot — recipes with options */
  material_uuid?: string | null;
}

export interface CraftLogRow {
  id: number;
  blueprint_uuid: string;
  item_uuid: string;
  quality: number | null;
  slots: CraftLogSlot[];
  location_uuid: string | null;
  recorded_build: string | null;
  wishlist_entry_id: number | null;
  deducted: boolean;
  /** pre-029 craft reconstructed from the wishlist — undo refused */
  backfilled: boolean;
  crafted_at: string;
}

export function useCraftLog() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.craftLog(userId),
    queryFn: (): Promise<CraftLogRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('craft_log')
          .select(
            'id, blueprint_uuid, item_uuid, quality, slots, location_uuid, recorded_build, wishlist_entry_id, deducted, backfilled, crafted_at',
          )
          .eq('user_id', userId)
          .order('crafted_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      ),
  });
}

export interface Refund {
  materialUuid: string;
  quality: number;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface UndoCraftReceipt {
  unit_removed: boolean;
  refunded: number;
}

export function useUndoCraft() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { logId: number; refunds: Refund[] }): Promise<UndoCraftReceipt> => {
      const { data, error } = await supabase.rpc('undo_craft', {
        p_log_id: input.logId,
        p_refunds: input.refunds.map((r) => ({
          material_uuid: r.materialUuid,
          quality: r.quality,
          quantity: r.quantity,
          unit: r.unit,
        })),
      });
      if (error) throw new Error(error.message);
      return data as UndoCraftReceipt;
    },
    onSuccess: () => {
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.craftLog(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) });
    },
  });
}

/** archive (stamp) or restore (clear) a fulfilled wishlist entry */
function useSetArchived(archived: boolean) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entryId: number): Promise<void> => {
      const r = await supabase
        .from('wishlist_entries')
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq('id', entryId)
        .eq('user_id', userId);
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}
export const useArchiveWishlistEntry = () => useSetArchived(true);
export const useRestoreWishlistEntry = () => useSetArchived(false);
