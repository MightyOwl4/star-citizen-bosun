/**
 * The saved time zone (feature 060): one row of the account's own
 * settings. Read by the logbook's summaries on the server.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { upsertUserSettings } from '@/lib/api/settings';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { TIMEZONE_KEY } from '@/lib/timezone';

/** The account's saved zone; null when none was saved yet. */
export function useSavedTimeZone(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.timezone(userId),
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from('user_settings')
        .select('value')
        .eq('user_id', userId)
        .eq('key', TIMEZONE_KEY)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as { value: string } | null)?.value ?? null;
    },
  });
}

export const saveTimeZone = (userId: string, zone: string): Promise<void> =>
  upsertUserSettings(userId, { [TIMEZONE_KEY]: zone });
