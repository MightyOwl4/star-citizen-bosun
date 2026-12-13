/**
 * Logbook (feature 056): the desktop app's reading of the game's own
 * log and telemetry, sent with the player's consent. The web only
 * READS it (and can delete it): every write goes through the desktop
 * app's `logbook_append`. Owner-only by RLS; no org, lens or
 * connection ever sees it.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { LOGBOOK_KINDS, type LogbookKind } from '@/lib/logbook';

export interface LogbookState {
  location_code: string | null;
  location_at: string | null;
  location_left_at: string | null;
  balance: number | null;
  balance_at: string | null;
  ship_name: string | null;
  ship_owner: string | null;
  ship_at: string | null;
}

export interface LogbookEvent {
  id: number;
  occurred_at: string;
  kind: LogbookKind;
  payload: Record<string, unknown>;
}

const STATE_COLUMNS =
  'location_code, location_at, location_left_at, balance, balance_at, ship_name, ship_owner, ship_at';

/** The one row of current state; null until the desktop app sent something. */
export function useLogbookState(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.logbookState(userId),
    enabled,
    // the desktop app pushes on every location or balance change
    refetchInterval: 60_000,
    queryFn: async (): Promise<LogbookState | null> => {
      const { data, error } = await supabase.from('logbook_state').select(STATE_COLUMNS).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as LogbookState | null) ?? null;
    },
  });
}

/** The game's location codes → place names (game data, a short table). */
export function usePlaceNames(enabled = true) {
  return useQuery({
    queryKey: queryKeys.placeCodes,
    enabled,
    staleTime: 60 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.from('game_place_codes').select('code, name').order('code');
      if (error) throw new Error(error.message);
      return Object.fromEntries((data as Array<{ code: string; name: string }>).map((r) => [r.code, r.name]));
    },
  });
}

export const EVENTS_PAGE = 100;

/**
 * The history, newest first, a page at a time — every kind, or one.
 * Offset paging over a deterministic order (time, then id).
 */
export function useLogbookEvents(kind: LogbookKind | null) {
  const userId = currentUserId();
  return useInfiniteQuery({
    queryKey: queryKeys.logbookEvents(userId, kind),
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<LogbookEvent[]> => {
      let query = supabase.from('logbook_events').select('id, occurred_at, kind, payload');
      if (kind) query = query.eq('kind', kind);
      const { data, error } = await query
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pageParam, pageParam + EVENTS_PAGE - 1);
      if (error) throw new Error(error.message);
      return data as LogbookEvent[];
    },
    getNextPageParam: (last, pages) => (last.length === EVENTS_PAGE ? pages.length * EVENTS_PAGE : undefined),
  });
}

/** How many events of each kind the account holds (counts only, no rows). */
export function useLogbookCounts() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.logbookCounts(userId),
    queryFn: async (): Promise<Record<LogbookKind, number>> => {
      const counts = await Promise.all(
        LOGBOOK_KINDS.map(async (kind) => {
          const { count, error } = await supabase
            .from('logbook_events')
            .select('id', { count: 'exact', head: true })
            .eq('kind', kind);
          if (error) throw new Error(error.message);
          return [kind, count ?? 0] as const;
        }),
      );
      return Object.fromEntries(counts) as Record<LogbookKind, number>;
    },
  });
}

/** Delete the account's whole logbook: history and current state. */
export function useClearLogbook() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      const { error } = await supabase.rpc('logbook_clear');
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.logbook(userId) }),
  });
}
