/**
 * Boxes hooks (042): the container rows under material holdings.
 * The holdings themselves ride the Materials cache; only the box
 * rows live here (the holding_slot_qualities pattern, 00035).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toPayload, type BoxSpec } from '@/lib/boxes';
import { withChannel } from '@/lib/api/channel';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';
import type { HoldingBoxRow } from '@/types/materials';

export type BoxesByHolding = Map<number, HoldingBoxRow[]>;

export function groupBoxes(rows: readonly HoldingBoxRow[]): BoxesByHolding {
  const m: BoxesByHolding = new Map();
  for (const r of rows) {
    const list = m.get(r.holding_id);
    if (list) list.push(r);
    else m.set(r.holding_id, [r]);
  }
  return m;
}

/** every box row of the caller's, grouped by holding (RLS scopes the
 * table to the caller's holdings — no user_id column) */
export function useHoldingBoxes() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.materials.boxes(userId),
    queryFn: (): Promise<HoldingBoxRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('holding_boxes')
          .select('id, holding_id, capacity_scu, fill_scu, count, source, written_at')
          .order('holding_id')
          .order('id')
          .range(from, to),
      ),
    select: groupBoxes,
  });
}

/**
 * Replace one holding's box rows and set its quantity to their sum
 * through set_holding_boxes (00080) — one transaction, source
 * 'manual', the 'edited' channel (a hand edit is what it is). An empty
 * list removes the rows and leaves the quantity alone: back to
 * unboxed. Resolves to the resulting quantity.
 */
export async function setHoldingBoxes(holdingId: number, boxes: readonly BoxSpec[]): Promise<number> {
  const { data, error } = await withChannel(
    supabase.rpc('set_holding_boxes', {
      p_holding_id: holdingId,
      p_boxes: boxes.map(toPayload),
    }),
    { channel: 'edited' },
  );
  if (error) throw new Error(error.message);
  return Number(data);
}

export function useSetHoldingBoxes() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ holdingId, boxes }: { holdingId: number; boxes: readonly BoxSpec[] }) =>
      setHoldingBoxes(holdingId, boxes),
    onSuccess: () => {
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
}
