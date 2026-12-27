/**
 * The UEX monitor (072): a player's watches over UEX's newest
 * listings, the hits the database wrote for them, the tier that sets
 * how many watches there may be, and when the feed was last read.
 *
 * Nothing here talks to UEX. The harbor box reads UEX's feed once a
 * minute for everybody and the database checks the watches (migration
 * 00128); this module reads and writes the player's own rows.
 *
 * One read is timed: the hits, once a minute, only while the page is
 * visible and the player has a watch that is running. It is a read of
 * the player's own rows — nothing is written by a timer.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId, isSignedIn } from '@/lib/session';
import { browserNotifyState } from '@/lib/uexMonitorNotify';
import { cleanDraft, type TierClaim, type UexWatch, type WatchDraft, type WatchHit } from '@/lib/uexWatch';

const WATCH_COLS =
  'id, name, uex_item_id, item_uuid, words, id_category, operation, quality_min, quality_max, price_max, id_star_system, pace_min, expires_at, created_at';
const HIT_COLS =
  'id, watch_id, listing_id, slug, title, operation, quality, price, unit, currency, location, listed_at, found_at, seen_at';
/** what PostgREST hands back as text */
const numeric = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export function useUexWatches(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.uexWatches(userId),
    enabled: enabled && isSignedIn(),
    queryFn: async (): Promise<UexWatch[]> => {
      const rows = unwrap(await supabase.from('uex_watches').select(WATCH_COLS).order('created_at').order('id'));
      return (rows as unknown as UexWatch[]).map((w) => ({ ...w, price_max: numeric(w.price_max) }));
    },
  });
}

/** every hit still kept (48 hours, 200 a watch at most), newest first.
 * `live` = the player has a watch that is running: only then is the
 * read repeated, once a minute. A tab in the background keeps
 * reading only when the browser notification is on in this browser:
 * that notification is for the player who is NOT looking at the tab,
 * and a hidden tab that does not read has nothing to tell (owner's
 * field test, 2026-12-27: a find sat 17 minutes until the tab was
 * focused). Without the notification a hidden tab stays silent and
 * catches up on focus. */
export function useUexHits(live: boolean, enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.uexWatchHits(userId),
    enabled: enabled && isSignedIn(),
    refetchInterval: live ? 60_000 : false,
    refetchIntervalInBackground: live && browserNotifyState() === 'on',
    queryFn: async (): Promise<WatchHit[]> => {
      const rows = unwrap(
        await supabase
          .from('uex_watch_hits')
          .select(HIT_COLS)
          .order('found_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(1000),
      );
      return (rows as unknown as WatchHit[]).map((h) => ({ ...h, price: numeric(h.price) }));
    },
  });
}

/** the caller's tier, raised by the database if a higher one is earned */
export function useUexTier(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.uexTier(userId),
    enabled: enabled && isSignedIn(),
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<TierClaim> => {
      const rows = unwrap(await supabase.rpc('claim_tier')) as TierClaim[] | TierClaim;
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('no tier');
      return row;
    },
  });
}

export interface FeedState {
  read_at: string | null;
  ok: boolean;
}

export function useUexFeedState(enabled = true) {
  return useQuery({
    queryKey: queryKeys.uexFeedState,
    enabled: enabled && isSignedIn(),
    refetchInterval: 60_000,
    queryFn: async (): Promise<FeedState | null> => {
      const rows = unwrap(await supabase.from('uex_feed_state').select('read_at, ok').limit(1));
      return (rows as FeedState[])[0] ?? null;
    },
  });
}

function useWatchMutation<T>(fn: (input: T, userId: string) => Promise<void>) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(input, userId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.uexWatches(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.uexWatchHits(userId) });
    },
  });
}

/** a new watch (no id) or an edit. A new one runs 7 days and reports
 * only what is listed from then on — both the database's doing. */
export function useSaveWatch() {
  return useWatchMutation<{ id?: number; draft: WatchDraft }>(async ({ id, draft }, userId) => {
    const row = cleanDraft(draft);
    if (id === undefined) {
      unwrap(await supabase.from('uex_watches').insert({ ...row, user_id: userId }).select('id'));
    } else {
      unwrap(await supabase.from('uex_watches').update(row).eq('id', id).select('id'));
    }
  });
}

/** Renew: 7 days from now (the database clamps anything longer).
 * Pause: lapse now — the watch stays, and Renew starts it again. */
export function useSetWatchRunning() {
  return useWatchMutation<{ id: number; running: boolean }>(async ({ id, running }) => {
    const until = new Date(Date.now() + (running ? 7 * 24 * 60 * 60_000 : 0)).toISOString();
    unwrap(await supabase.from('uex_watches').update({ expires_at: until }).eq('id', id).select('id'));
  });
}

export function useRemoveWatch() {
  return useWatchMutation<number>(async (id) => {
    unwrap(await supabase.from('uex_watches').delete().eq('id', id).select('id'));
  });
}

/** the given hits are seen — the one thing a client may change on a hit */
export function useMarkHitsSeen() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) => {
      if (ids.length === 0) return;
      unwrap(
        await supabase.from('uex_watch_hits').update({ seen_at: new Date().toISOString() }).in('id', ids).select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.uexWatchHits(userId) }),
  });
}

/** a refused save in the player's words: the tier's limits are the database's to say */
export function watchSaveError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  const cap = /watch limit reached: (\d+) watches at tier (\d)/.exec(text);
  if (cap) return `You have the ${cap[1]} watches tier ${cap[2]} allows. Remove one, or see what the next tier takes.`;
  if (/immediate pace needs tier 3/.test(text)) return 'The immediate pace needs tier 3.';
  if (/uex_watches_narrow/.test(text)) return 'Pick a good, or type at least three letters.';
  return `Not saved: ${text}`;
}
