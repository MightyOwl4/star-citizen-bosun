/**
 * Items context hooks (feature 012): the owned-item inventory.
 *
 * No tables of its own — item entries are `holdings` rows with
 * item_uuid set (schema item-ready since 00006/00007). This module
 * owns the context boundary and the craft mutation.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { upsertHoldingRow } from '@/lib/api/materials';
import { planHoldingDecrements, type TransitPick } from '@/lib/logistics';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { ItemRow } from '@/types/crafting';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

/**
 * Context boundary: commodity-mapped catalog items (gems) are
 * materials in disguise — they live in the Materials views and never
 * appear in Items, even though both are stored as item entries.
 */
export function isInventoryItem(item: ItemRow): boolean {
  return item.commodity_uuid === null;
}

export interface CraftInput {
  outputItemUuid: string;
  /** blended output quality as confirmed in the dialog */
  quality: number;
  units: number;
  /** fabricator location: inputs consumed and output landed here */
  locationUuid: string;
  recordedBuild: string;
  /** consumption plan resolved against live holdings */
  picks: TransitPick[];
}

/**
 * Record a fabricator run: decrement the consumed inputs, land the
 * output entry. Shortfall tolerance is upstream (the planner only
 * picks what exists); an empty picks list is a fully untracked craft.
 */
export function useRecordCraft() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CraftInput) => {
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
      await upsertHoldingRow(userId, {
        material_uuid: null,
        item_uuid: input.outputItemUuid,
        location_uuid: input.locationUuid,
        quality: input.quality,
        quantity: input.units,
        unit: 'count',
        recorded_build: input.recordedBuild,
      });
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) }),
  });
}
