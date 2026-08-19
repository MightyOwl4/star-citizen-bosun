/**
 * Blueprint flags (crafting polish): per-user "favorite" and "owned"
 * marks on blueprints, scmdb-style. One row per (user, blueprint);
 * a row with both flags off is deleted rather than kept.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';

export interface BlueprintFlags {
  favorite: boolean;
  owned: boolean;
}

export interface BlueprintFlagRow extends BlueprintFlags {
  user_id: string;
  blueprint_uuid: string;
}

/** blueprint_uuid → flags for the current user (pass enabled=false
 * when signed out — the table is authenticated-only). */
export function useBlueprintFlags(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.blueprintFlags(userId),
    enabled,
    queryFn: async (): Promise<Map<string, BlueprintFlags>> => {
      // ~1.6k blueprints exist — a completionist's marks can pass the
      // 1000-row response cap, so page like every other bulk read
      const rows = await fetchAllPages<BlueprintFlagRow>((from, to) =>
        supabase
          .from('blueprint_flags')
          .select('user_id, blueprint_uuid, favorite, owned')
          .eq('user_id', userId)
          .order('blueprint_uuid')
          .range(from, to),
      );
      return new Map(
        rows.map((r) => [r.blueprint_uuid, { favorite: r.favorite, owned: r.owned }]),
      );
    },
  });
}

/** Set a blueprint's flags; both-off deletes the row. */
export function useSetBlueprintFlags() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { blueprintUuid: string; flags: BlueprintFlags }) => {
      if (!input.flags.favorite && !input.flags.owned) {
        const { error } = await supabase
          .from('blueprint_flags')
          .delete()
          .eq('user_id', userId)
          .eq('blueprint_uuid', input.blueprintUuid);
        if (error) throw new Error(error.message);
        return;
      }
      const { error } = await supabase.from('blueprint_flags').upsert({
        user_id: userId,
        blueprint_uuid: input.blueprintUuid,
        favorite: input.flags.favorite,
        owned: input.flags.owned,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.blueprintFlags(userId) }),
  });
}
