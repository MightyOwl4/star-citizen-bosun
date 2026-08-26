/**
 * Wishlist hooks (feature 015): entries (blueprint × count × live
 * preset link), per-material priority offsets, and the bulk preset
 * read the page-level allocation needs (allocation is GLOBAL — every
 * entry competes for the same stock, so all presets resolve up front).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { PresetValue } from '@/lib/api/presets';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface WishlistEntryRow {
  id: number;
  blueprint_uuid: string;
  preset_id: number | null;
  /** the WISH — crafting never lowers it */
  count: number;
  /** fulfilment (00037): remaining = count - crafted_count; nothing
   * remaining = the entry is closed (the crafted log) */
  crafted_count: number;
  last_crafted_at: string | null;
  /** 029: archived (fulfilled, moved to the craft log) — never on the wishlist */
  archived_at: string | null;
  /** 0 must-have · 1 desired · 2 nice-to-have */
  tier: number;
  position: number;
}

export interface WishlistOffsetRow {
  entry_id: number;
  /** offsets are per-SLOT (00034): the same material can feed two
   * slots with different importance (FR-76's twin Stileron slots) */
  slot_ordinal: number;
  subject_uuid: string;
  priority_offset: number;
}

export interface WishlistData {
  entries: WishlistEntryRow[];
  offsets: WishlistOffsetRow[];
}

export function useWishlist() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.wishlist(userId),
    queryFn: async (): Promise<WishlistData> => {
      const entries = await fetchAllPages<WishlistEntryRow>((from, to) =>
        supabase
          .from('wishlist_entries')
          .select('id, blueprint_uuid, preset_id, count, crafted_count, last_crafted_at, archived_at, tier, position')
          .eq('user_id', userId)
          .is('archived_at', null)
          .order('tier')
          .order('position')
          .order('id')
          .range(from, to),
      );
      if (entries.length === 0) return { entries, offsets: [] };
      const offsets = await fetchAllPages<WishlistOffsetRow>((from, to) =>
        supabase
          .from('wishlist_material_offsets')
          .select('entry_id, slot_ordinal, subject_uuid, priority_offset')
          .in('entry_id', entries.map((e) => e.id))
          .order('entry_id')
          .order('slot_ordinal')
          .range(from, to),
      );
      return { entries, offsets };
    },
  });
}

/** Every preset of the user with its values — the wishlist resolves
 * linked presets AND per-item default fallbacks from one read. */
export interface WishlistPreset {
  id: number;
  item_uuid: string;
  name: string;
  is_default: boolean;
  mode: 'precise' | 'range';
  values: Map<number, PresetValue>;
}

export function useAllPresets() {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.wishlist(userId), 'presets'] as const,
    queryFn: async (): Promise<WishlistPreset[]> => {
      const heads = await fetchAllPages<{
        id: number;
        item_uuid: string;
        name: string;
        is_default: boolean;
        mode: 'precise' | 'range';
      }>((from, to) =>
        supabase
          .from('craft_presets')
          .select('id, item_uuid, name, is_default, mode')
          .eq('user_id', userId)
          .order('id')
          .range(from, to),
      );
      if (heads.length === 0) return [];
      const values = await fetchAllPages<{
        preset_id: number;
        ordinal: number;
        quality: number;
        quality_max: number | null;
      }>((from, to) =>
        supabase
          .from('craft_preset_values')
          .select('preset_id, ordinal, quality, quality_max')
          .in('preset_id', heads.map((h) => h.id))
          .order('preset_id')
          .order('ordinal')
          .range(from, to),
      );
      return heads.map((h) => ({
        ...h,
        values: new Map(
          values
            .filter((v) => v.preset_id === h.id)
            .map((v) => [v.ordinal, { min: v.quality, max: v.quality_max }]),
        ),
      }));
    },
  });
}

export function useAddWishlistEntry() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { blueprintUuid: string; presetId: number | null }) => {
      // append at the end of the default tier (desired)
      const last = unwrap<Array<{ position: number }>>(
        await supabase
          .from('wishlist_entries')
          .select('position')
          .eq('user_id', userId)
          .eq('tier', 1)
          .order('position', { ascending: false })
          .limit(1),
      );
      unwrap(
        await supabase
          .from('wishlist_entries')
          .insert({
            user_id: userId,
            blueprint_uuid: input.blueprintUuid,
            preset_id: input.presetId,
            tier: 1,
            position: (last[0]?.position ?? -1) + 1,
          })
          .select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}

export function useUpdateWishlistEntry() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: {
      id: number;
      count?: number;
      tier?: number;
      position?: number;
      preset_id?: number | null;
    }) => {
      unwrap(
        await supabase.from('wishlist_entries').update(patch).eq('id', id).select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}

/** Swap two entries' positions (reorder within a tier). */
export function useSwapWishlistPositions() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      a: { id: number; position: number };
      b: { id: number; position: number };
    }) => {
      unwrap(
        await supabase
          .from('wishlist_entries')
          .update({ position: input.b.position })
          .eq('id', input.a.id)
          .select('id'),
      );
      unwrap(
        await supabase
          .from('wishlist_entries')
          .update({ position: input.a.position })
          .eq('id', input.b.id)
          .select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}

export function useRemoveWishlistEntry() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('wishlist_entries').delete().eq('id', id).select('id'));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}

/** offset 0 = the default = no row. */
export function useSetWishlistOffset() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      entryId: number;
      slotOrdinal: number;
      subjectUuid: string;
      offset: number;
    }) => {
      if (input.offset === 0) {
        const { error } = await supabase
          .from('wishlist_material_offsets')
          .delete()
          .eq('entry_id', input.entryId)
          .eq('slot_ordinal', input.slotOrdinal);
        if (error) throw new Error(error.message);
        return;
      }
      const { error } = await supabase.from('wishlist_material_offsets').upsert(
        {
          entry_id: input.entryId,
          slot_ordinal: input.slotOrdinal,
          subject_uuid: input.subjectUuid,
          priority_offset: input.offset,
        },
        { onConflict: 'entry_id,slot_ordinal' },
      );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) }),
  });
}

/** archived entries (029) — the craft log groups their crafts */
export function useArchivedWishlist() {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.wishlist(userId), 'archived'] as const,
    queryFn: (): Promise<WishlistEntryRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('wishlist_entries')
          .select('id, blueprint_uuid, preset_id, count, crafted_count, last_crafted_at, archived_at, tier, position')
          .eq('user_id', userId)
          .not('archived_at', 'is', null)
          .order('archived_at', { ascending: false })
          .range(from, to),
      ),
  });
}
