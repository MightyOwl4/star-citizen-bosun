/**
 * THE holdings-change seam (adopt-now #2, docs/lenses-orgs-feasibility.md):
 * every mutation that changes stock reports here instead of
 * invalidating the holdings key inline, so cross-cutting consumers —
 * the future lens-contribution reconciler — attach ONCE, not in ten
 * onSuccess handlers.
 */
import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { withChannel } from '@/lib/api/channel';
import { queryKeys } from '@/lib/query';

export function holdingsChanged(qc: QueryClient, userId: string): void {
  void qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
  // every stock change is a history row (031)
  void qc.invalidateQueries({ queryKey: queryKeys.history(userId) });
}

/** take exact quantities OUT of holdings rows (022 pledge hand-over
 * deduction): shrink each named row, drop it when nothing remains.
 * Caller computes the takes (pledgeClaims) and calls holdingsChanged
 * after. */
export async function deductFromHoldings(
  takes: Array<{ holdingId: number; current: number; take: number }>,
): Promise<void> {
  for (const t of takes) {
    const left = Math.round((t.current - t.take) * 1000) / 1000;
    if (left <= 0) {
      const r = await supabase.from('holdings').delete().eq('id', t.holdingId).select('id');
      if (r.error) throw new Error(r.error.message);
    } else {
      const r = await supabase
        .from('holdings')
        .update({ quantity: left, updated_at: new Date().toISOString() })
        .eq('id', t.holdingId)
        .select('id');
      if (r.error) throw new Error(r.error.message);
    }
  }
}

/** THE unit mover (00045/00050): split-or-merge one subject across
 * places under the 'equip' channel. Shared by fleet and locker (035);
 * returns the DESTINATION holding id — that is what gets linked. */
export async function moveHolding(
  holdingId: number,
  quantity: number,
  locationUuid: string,
): Promise<number> {
  const { data, error } = await withChannel(
    supabase.rpc('move_holding', {
      p_holding_id: holdingId,
      p_quantity: quantity,
      p_location_uuid: locationUuid,
    }),
    { channel: 'equip' },
  );
  if (error) throw new Error(error.message);
  return Number(data);
}
