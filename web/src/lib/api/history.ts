/**
 * Holding history (031, opened to materials and commodities in 032):
 * the holdings audit log (holding_changes, kept since 00006,
 * channel-decorated since 00057) read back whole, plus the write-offs
 * — declaring a unit, or a whole ship's linked parts, lost. Material
 * rows exist since 00057's go-live (2026-08-30); older material
 * changes were never decorated and are absent by design.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { HoldingChangeRow } from '@/types/materials';

export function useHoldingHistory() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.history(userId),
    queryFn: (): Promise<HoldingChangeRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('holding_changes')
          .select(
            'id, material_uuid, item_uuid, location_uuid, quality, change, quantity_before, quantity_after, channel, ref_kind, ref_id, note, changed_at',
          )
          .eq('user_id', userId)
          .order('changed_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      ),
  });
}

/** declare units of one holding lost — they leave the ledger under 'lost' */
export function useWriteOff() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity, note }: { id: number; quantity: number; note: string }) => {
      const { error } = await supabase.rpc('write_off_holding', {
        p_id: id,
        p_quantity: quantity,
        p_note: note.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) });
    },
  });
}

/** every stash-linked part aboard goes down with the ship; the hull stays */
export function useWriteOffShip() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ shipId, note }: { shipId: string; note: string }): Promise<number> => {
      const { data, error } = await supabase.rpc('write_off_ship', {
        p_ship_id: shipId,
        p_note: note.trim() || null,
      });
      if (error) throw new Error(error.message);
      return Number(data);
    },
    onSuccess: () => {
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) });
    },
  });
}
