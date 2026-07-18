/**
 * Craft presets (feature 004): named quality-slider configurations per
 * craftable item, one selectable as default. User-scoped (dev session
 * until OAuth, like holdings).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { CraftPresetRow, CraftPresetValueRow } from '@/types/materials';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface CraftPreset extends CraftPresetRow {
  /** slot ordinal → quality */
  values: Map<number, number>;
}

export function useCraftPresets(itemUuid: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.presets(userId, itemUuid ?? ''),
    enabled: itemUuid !== null,
    queryFn: async (): Promise<CraftPreset[]> => {
      const presets = unwrap<CraftPresetRow[]>(
        await supabase
          .from('craft_presets')
          .select('id, user_id, item_uuid, name, is_default')
          .eq('user_id', userId)
          .eq('item_uuid', itemUuid)
          .order('name'),
      );
      if (presets.length === 0) return [];
      const values = unwrap<CraftPresetValueRow[]>(
        await supabase
          .from('craft_preset_values')
          .select('preset_id, ordinal, quality')
          .in('preset_id', presets.map((p) => p.id)),
      );
      return presets.map((p) => ({
        ...p,
        values: new Map(
          values.filter((v) => v.preset_id === p.id).map((v) => [v.ordinal, v.quality]),
        ),
      }));
    },
  });
}

/** Insert-or-replace a named preset with the given slot qualities. */
export function useSavePreset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      itemUuid: string;
      name: string;
      qualities: ReadonlyArray<[number, number]>; // [slot ordinal, quality]
    }) => {
      const existing = unwrap<Array<{ id: number }>>(
        await supabase
          .from('craft_presets')
          .select('id')
          .eq('user_id', userId)
          .eq('item_uuid', input.itemUuid)
          .eq('name', input.name),
      );
      let presetId: number;
      if (existing[0]) {
        presetId = existing[0].id;
        unwrap(
          await supabase
            .from('craft_preset_values')
            .delete()
            .eq('preset_id', presetId)
            .select('preset_id'),
        );
      } else {
        const created = unwrap<Array<{ id: number }>>(
          await supabase
            .from('craft_presets')
            .insert({ user_id: userId, item_uuid: input.itemUuid, name: input.name })
            .select('id'),
        );
        presetId = created[0].id;
      }
      unwrap(
        await supabase
          .from('craft_preset_values')
          .insert(
            input.qualities.map(([ordinal, quality]) => ({
              preset_id: presetId,
              ordinal,
              quality,
            })),
          )
          .select('preset_id'),
      );
    },
    onSuccess: (_d, input) =>
      qc.invalidateQueries({ queryKey: queryKeys.presets(userId, input.itemUuid) }),
  });
}

export function useSetDefaultPreset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { itemUuid: string; presetId: number | null }) => {
      // clear any existing default, then set the requested one
      unwrap(
        await supabase
          .from('craft_presets')
          .update({ is_default: false })
          .eq('user_id', userId)
          .eq('item_uuid', input.itemUuid)
          .eq('is_default', true)
          .select('id'),
      );
      if (input.presetId !== null) {
        unwrap(
          await supabase
            .from('craft_presets')
            .update({ is_default: true })
            .eq('id', input.presetId)
            .select('id'),
        );
      }
    },
    onSuccess: (_d, input) =>
      qc.invalidateQueries({ queryKey: queryKeys.presets(userId, input.itemUuid) }),
  });
}

export function useDeletePreset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { itemUuid: string; presetId: number }) => {
      unwrap(
        await supabase.from('craft_presets').delete().eq('id', input.presetId).select('id'),
      );
    },
    onSuccess: (_d, input) =>
      qc.invalidateQueries({ queryKey: queryKeys.presets(userId, input.itemUuid) }),
  });
}
