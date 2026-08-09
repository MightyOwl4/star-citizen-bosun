/**
 * Stash hooks (DDD term: "Stash" is the player's ITEM holdings
 * context — materials stay under Materials). The holdings themselves
 * ride the Materials cache (same table, same query key); only the
 * per-slot ingredient qualities (00035) live here.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { HoldingSlotQualityRow } from '@/types/materials';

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
