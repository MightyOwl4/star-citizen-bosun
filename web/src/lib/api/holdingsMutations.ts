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
import { toPayload, type BoxSpec } from '@/lib/boxes';
import { round3 } from '@/lib/quantity';
import { queryKeys } from '@/lib/query';

export function holdingsChanged(qc: QueryClient, userId: string): void {
  void qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
  // every stock change is a history row (031)
  void qc.invalidateQueries({ queryKey: queryKeys.history(userId) });
  // a crafted unit's slot mix is keyed by holding id, and move_holding
  // (00050) re-keys it: the unit lands under a NEW id with its mix
  // copied across. Left cached, the ship page read the new id, found
  // no mix and showed the flat-average stat (and reported
  // crafted-without-mix) until the next refetch — 2026-11-26.
  void qc.invalidateQueries({ queryKey: queryKeys.stash.slotQualities(userId) });
}

/** take quantities OUT of holdings rows (022 pledge hand-over
 * deduction) through take_from_holding (00083): the server shrinks the
 * row (drops it at zero) and, when `boxes` names the boxes that left,
 * removes exactly those from the holding's description (043); without
 * boxes the description goes stale by 042's rule. Caller computes the
 * takes (pledgeClaims) and calls holdingsChanged after. */
export async function deductFromHoldings(
  takes: Array<{ holdingId: number; take: number; boxes?: readonly BoxSpec[] }>,
): Promise<void> {
  for (const t of takes) {
    const { error } = await supabase.rpc('take_from_holding', {
      p_holding_id: t.holdingId,
      p_quantity: round3(t.take),
      p_boxes: t.boxes && t.boxes.length > 0 ? t.boxes.map(toPayload) : null,
    });
    if (error) throw new Error(error.message);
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
