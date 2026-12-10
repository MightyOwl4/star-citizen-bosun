/**
 * Stash sets (051): the player's named lists of Stash lines. Rows are
 * plain own-rows tables (00099); only the creation is an RPC, because
 * a set and its pieces are born together or not at all.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { StashSet, StashSetPiece } from '@/lib/stashSets';

function check(result: { error: { message: string } | null }): void {
  if (result.error) throw new Error(result.error.message);
}

export function useStashSets() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.stash.sets(userId),
    queryFn: async (): Promise<StashSet[]> => {
      // capped at 100 sets × 12 pieces: one page each
      const [sets, pieces] = await Promise.all([
        supabase.from('stash_sets').select('id, name').order('name').order('id'),
        supabase.from('stash_set_pieces').select('set_id, item_uuid, quality').order('id').limit(1200),
      ]);
      if (sets.error) throw new Error(sets.error.message);
      if (pieces.error) throw new Error(pieces.error.message);
      const bySet = new Map<string, StashSetPiece[]>();
      for (const p of pieces.data as Array<{ set_id: string; item_uuid: string; quality: number | null }>) {
        const list = bySet.get(p.set_id) ?? [];
        list.push({ itemUuid: p.item_uuid, quality: p.quality });
        bySet.set(p.set_id, list);
      }
      return (sets.data as Array<{ id: string; name: string }>).map((s) => ({
        id: s.id,
        name: s.name,
        pieces: bySet.get(s.id) ?? [],
      }));
    },
  });
}

function useSetMutation<T>(fn: (input: T) => Promise<void>) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.stash.sets(userId) }),
  });
}

export function useCreateStashSet() {
  return useSetMutation(async (input: { name: string; pieces: readonly StashSetPiece[] }) => {
    check(
      await supabase.rpc('create_stash_set', {
        p_name: input.name,
        p_pieces: input.pieces.map((p) => ({ item_uuid: p.itemUuid, quality: p.quality })),
      }),
    );
  });
}

export function useRenameStashSet() {
  return useSetMutation(async (input: { id: string; name: string }) => {
    check(
      await supabase
        .from('stash_sets')
        .update({ name: input.name.trim(), updated_at: new Date().toISOString() })
        .eq('id', input.id),
    );
  });
}

/** break the set up: the link goes, every piece stays in the Stash */
export function useDeleteStashSet() {
  return useSetMutation(async (id: string) => {
    check(await supabase.from('stash_sets').delete().eq('id', id));
  });
}

export function useAddSetPiece() {
  return useSetMutation(async (input: { setId: string; piece: StashSetPiece }) => {
    check(
      await supabase
        .from('stash_set_pieces')
        .insert({ set_id: input.setId, item_uuid: input.piece.itemUuid, quality: input.piece.quality }),
    );
  });
}

export function useRemoveSetPiece() {
  return useSetMutation(async (input: { setId: string; piece: StashSetPiece }) => {
    let q = supabase.from('stash_set_pieces').delete().eq('set_id', input.setId).eq('item_uuid', input.piece.itemUuid);
    q = input.piece.quality === null ? q.is('quality', null) : q.eq('quality', input.piece.quality);
    check(await q);
  });
}
