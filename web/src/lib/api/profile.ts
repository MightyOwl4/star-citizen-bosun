/**
 * The signed-in player's own `users` row: the handle, and whether they
 * chose it (00118). A sign-in that did not come with a nickname — or
 * one whose handle was the provider's real name — is not chosen yet,
 * and the app asks (components/HandlePrompt).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tidyHandle } from '@/lib/handle';
import { queryKeys } from '@/lib/query';
import { currentUserId, isSignedIn } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface Profile {
  id: string;
  handle: string;
  handle_chosen: boolean;
}

const PROFILE_COLS = 'id, handle, handle_chosen';

export function useProfile() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.profile(userId),
    enabled: isSignedIn(),
    queryFn: async (): Promise<Profile | null> => {
      const r = await supabase.from('users').select(PROFILE_COLS).eq('id', userId).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return (r.data as Profile | null) ?? null;
    },
  });
}

/** write the handle — which is also what marks it chosen, so keeping
 * the present one is this same write with the same text */
export function useSetHandle() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (handle: string): Promise<Profile> => {
      const r = await supabase
        .from('users')
        .update({ handle: tidyHandle(handle) })
        .eq('id', userId)
        .select(PROFILE_COLS)
        .single();
      if (r.error) throw new Error(r.error.message);
      return r.data as Profile;
    },
    onSuccess: (profile) => {
      qc.setQueryData(queryKeys.profile(userId), profile);
      // rosters show handles
      void qc.invalidateQueries({ queryKey: ['org'] });
    },
  });
}
