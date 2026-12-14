/**
 * Keeps the account's time zone (feature 060): the browser's zone is
 * saved at sign-in, and on the first visit of an account that has none.
 * Renders nothing. The desktop app sends no zone — the browser is
 * where the player is asked nothing and nothing is taken unseen: the
 * value is shown in Settings → Account.
 */
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { saveTimeZone, useSavedTimeZone } from '@/lib/api/timezone';
import { queryKeys } from '@/lib/query';
import { browserTimeZone, shouldSaveTimeZone } from '@/lib/timezone';

const SEEN = 'bosun.tz.signin';

const seen = (): string | null => {
  try {
    return window.localStorage.getItem(SEEN);
  } catch {
    return null;
  }
};
const remember = (signIn: string) => {
  try {
    window.localStorage.setItem(SEEN, signIn);
  } catch {
    // no storage: the zone is still saved when the account has none
  }
};

export function TimezoneSync() {
  const { session, userId } = useAuth();
  const qc = useQueryClient();
  const { data: saved } = useSavedTimeZone(!!session);
  const signIn = session?.user.last_sign_in_at ?? null;

  useEffect(() => {
    if (!session || !userId || saved === undefined) return;
    const browser = browserTimeZone();
    const save = shouldSaveTimeZone({ saved, browser, signIn, seenSignIn: seen() });
    if (signIn) remember(signIn);
    if (!save || !browser) return;
    saveTimeZone(userId, browser)
      .then(() => {
        qc.setQueryData(queryKeys.timezone(userId), browser);
        // the days of every summary just moved
        void qc.invalidateQueries({ queryKey: queryKeys.logbook(userId) });
      })
      .catch((e) => console.warn('[timezone] not saved:', e));
  }, [session, userId, saved, signIn, qc]);

  return null;
}
