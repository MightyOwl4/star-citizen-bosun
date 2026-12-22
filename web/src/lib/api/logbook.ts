/**
 * Logbook (feature 056): the desktop app's reading of the game's own
 * log and telemetry, sent with the player's consent. The web only
 * READS it (and can delete it): every write goes through the desktop
 * app's `logbook_append`. Owner-only by RLS; no org, lens or
 * connection ever sees it.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

/**
 * Where the logbook last saw the player, as a catalog location — null
 * when the desktop app sent nothing, the player has left that place,
 * or the game's code is not tied to a location. A pre-set for place
 * pickers (069), never more: the player picks freely.
 */
export function useCurrentLocationUuid(versionId: number | null): string | null {
  const { data: state } = useLogbookState();
  const code =
    state?.location_code &&
    !(state.location_left_at && state.location_at && state.location_left_at >= state.location_at)
      ? state.location_code
      : null;
  const { data } = useQuery({
    queryKey: [...queryKeys.placeCodes, 'location', code ?? '', versionId ?? -1] as const,
    enabled: code !== null && versionId !== null,
    staleTime: 60 * 60_000,
    queryFn: async (): Promise<string | null> => {
      const tied = await supabase.from('game_place_codes').select('location_slug').eq('code', code!).maybeSingle();
      if (tied.error) throw new Error(tied.error.message);
      const slug = (tied.data as { location_slug: string | null } | null)?.location_slug ?? null;
      if (!slug) return null;
      const place = await supabase
        .from('locations')
        .select('uuid')
        .eq('game_version_id', versionId!)
        .eq('slug', slug)
        .maybeSingle();
      if (place.error) throw new Error(place.error.message);
      return (place.data as { uuid: string } | null)?.uuid ?? null;
    },
  });
  return code === null ? null : (data ?? null);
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
