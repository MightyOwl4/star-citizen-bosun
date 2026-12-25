/**
 * Craft presets (feature 004): named quality-slider configurations per
 * craftable item, one selectable as default. User-scoped (dev session
 * until OAuth, like holdings).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId, isSignedIn } from '@/lib/session';
import type { CraftPresetRow, CraftPresetValueRow } from '@/types/materials';

/** presets feed two caches: the configurator's per-item read and the
 * wishlist's all-presets read — every mutation refreshes both (a mode
 * flip must reshape the wishlist ladders without a full reload) */
function presetsChanged(
  qc: import('@tanstack/react-query').QueryClient,
  userId: string,
  itemUuid: string,
): void {
  void qc.invalidateQueries({ queryKey: queryKeys.presets(userId, itemUuid) });
  void qc.invalidateQueries({ queryKey: queryKeys.wishlistPresets(userId) });
}

/** 071: a preset's name fits a card's head and a wish's chip. Said in
 * the app; names saved longer before it stay until they are edited
 * (the database's own cap is 80, 00078). */
export const PRESET_NAME_MAX = 30;

/** why a typed preset name cannot be saved, in words; null = fine */
export function presetNameProblem(name: string): string | null {
  const n = name.trim().length;
  return n > PRESET_NAME_MAX ? `${PRESET_NAME_MAX} characters at most — this is ${n}` : null;
}

/** a refused save in words: the unique (item, name) rule, else the cause */
export function presetSaveError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return /duplicate key|unique/i.test(text) ? 'another preset of this item has that name' : `not saved: ${text}`;
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface PresetValue {
  min: number;
  /** null on precise presets */
  max: number | null;
}

export interface CraftPreset extends CraftPresetRow {
  /** slot ordinal → value/bounds */
  values: Map<number, PresetValue>;
}

export function useCraftPresets(itemUuid: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.presets(userId, itemUuid ?? ''),
    enabled: itemUuid !== null && isSignedIn(),
    queryFn: async (): Promise<CraftPreset[]> => {
      const presets = unwrap<CraftPresetRow[]>(
        await supabase
          .from('craft_presets')
          .select('id, user_id, item_uuid, name, is_default, mode')
          .eq('user_id', userId)
          .eq('item_uuid', itemUuid)
          .order('name'),
      );
      if (presets.length === 0) return [];
      const values = unwrap<CraftPresetValueRow[]>(
        await supabase
          .from('craft_preset_values')
          .select('preset_id, ordinal, quality, quality_max')
          .in('preset_id', presets.map((p) => p.id)),
      );
      return presets.map((p) => ({
        ...p,
        values: new Map(
          values
            .filter((v) => v.preset_id === p.id)
            .map((v) => [v.ordinal, { min: v.quality, max: v.quality_max }]),
        ),
      }));
    },
  });
}

/**
 * Save a preset. With `presetId` the linked preset is overwritten in
 * place (name kept unless given); without, insert-or-replace by name.
 * Returns the saved preset's id so callers can (re-)link to it.
 */
export function useSavePreset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      itemUuid: string;
      name: string;
      mode: 'precise' | 'range';
      values: ReadonlyArray<[number, PresetValue]>; // [slot ordinal, bounds]
      presetId?: number;
    }): Promise<number> => {
      let presetId: number;
      if (input.presetId !== undefined) {
        presetId = input.presetId;
        unwrap(
          await supabase
            .from('craft_presets')
            .update({ name: input.name, mode: input.mode })
            .eq('id', presetId)
            .select('id'),
        );
        unwrap(
          await supabase
            .from('craft_preset_values')
            .delete()
            .eq('preset_id', presetId)
            .select('preset_id'),
        );
      } else {
        const existing = unwrap<Array<{ id: number }>>(
          await supabase
            .from('craft_presets')
            .select('id')
            .eq('user_id', userId)
            .eq('item_uuid', input.itemUuid)
            .eq('name', input.name),
        );
        if (existing[0]) {
          presetId = existing[0].id;
          unwrap(
            await supabase
              .from('craft_presets')
              .update({ mode: input.mode })
              .eq('id', presetId)
              .select('id'),
          );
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
              .insert({
                user_id: userId,
                item_uuid: input.itemUuid,
                name: input.name,
                mode: input.mode,
              })
              .select('id'),
          );
          presetId = created[0].id;
        }
      }
      unwrap(
        await supabase
          .from('craft_preset_values')
          .insert(
            input.values.map(([ordinal, v]) => ({
              preset_id: presetId,
              ordinal,
              quality: v.min,
              quality_max: input.mode === 'range' ? v.max : null,
            })),
          )
          .select('preset_id'),
      );
      return presetId;
    },
    onSuccess: (_d, input) =>
      presetsChanged(qc, userId, input.itemUuid),
  });
}

/** Rename only — never touches mode or values. */
export function useRenamePreset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { itemUuid: string; presetId: number; name: string }) => {
      unwrap(
        await supabase
          .from('craft_presets')
          .update({ name: input.name })
          .eq('id', input.presetId)
          .select('id'),
      );
    },
    onSuccess: (_d, input) =>
      presetsChanged(qc, userId, input.itemUuid),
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
      presetsChanged(qc, userId, input.itemUuid),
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
      presetsChanged(qc, userId, input.itemUuid),
  });
}
