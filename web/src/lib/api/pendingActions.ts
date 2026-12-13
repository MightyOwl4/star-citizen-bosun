/**
 * Pending actions (feature 058). Pending is DERIVED on read: the
 * logbook's commodity trades and aUEC transfers between players of
 * the last 14 days, minus those a trade
 * is tied to, those dismissed, and those a hand-recorded trade
 * accounts for. Nothing is written to keep it in step — the only
 * writes are the player's: recording a trade, dismissing an action.
 */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useGameVersion } from '@/app/gameVersion';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { useTrades } from '@/lib/api/trade';
import {
  PENDING_DAYS,
  fromEvent,
  groupTransfers,
  placeAt,
  unmatched,
  type EventLike,
  type PendingAction,
} from '@/lib/pendingActions';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';

const DAY_MS = 24 * 60 * 60 * 1000;

interface PendingSource {
  /** commodity trades and aUEC transfers */
  deals: EventLike[];
  locations: EventLike[];
  dismissed: number[];
  /** place code → the location it is tied to, in the selected build */
  locationOf: Record<string, string>;
}

/** A pending action with its place resolved to a location, when tied. */
export interface PendingTrade extends PendingAction {
  locationUuid: string | null;
}

function usePendingSource(enabled: boolean) {
  const userId = currentUserId();
  const versionId = useGameVersion().selected?.id ?? null;
  return useQuery({
    queryKey: queryKeys.pendingSource(userId, versionId ?? -1),
    enabled: enabled && versionId !== null,
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<PendingSource> => {
      const since = new Date(Date.now() - PENDING_DAYS * DAY_MS).toISOString();
      // the place of a trade is the last arrival BEFORE it: two more days
      const placeSince = new Date(Date.now() - (PENDING_DAYS + 2) * DAY_MS).toISOString();
      const events = (kinds: string[], from: string) =>
        fetchAllPages<EventLike>((lo, hi) =>
          supabase
            .from('logbook_events')
            .select('id, occurred_at, kind, payload')
            .in('kind', kinds)
            .gte('occurred_at', from)
            .order('occurred_at', { ascending: false })
            .order('id', { ascending: false })
            .range(lo, hi),
        );
      const deals = await events(['commodity_trade', 'transfer'], since);
      if (deals.length === 0) return { deals, locations: [], dismissed: [], locationOf: {} };
      const [locations, dismissals, codes] = await Promise.all([
        events(['location'], placeSince),
        supabase.from('pending_dismissals').select('event_id'),
        supabase.from('game_place_codes').select('code, location_slug').not('location_slug', 'is', null),
      ]);
      if (dismissals.error) throw new Error(dismissals.error.message);
      if (codes.error) throw new Error(codes.error.message);
      const tied = codes.data as Array<{ code: string; location_slug: string }>;
      const slugs = [...new Set(tied.map((c) => c.location_slug))];
      const places =
        slugs.length === 0
          ? { data: [], error: null }
          : await supabase.from('locations').select('uuid, slug').eq('game_version_id', versionId).in('slug', slugs);
      if (places.error) throw new Error(places.error.message);
      const uuidOf = new Map((places.data as Array<{ uuid: string; slug: string }>).map((l) => [l.slug, l.uuid]));
      return {
        deals,
        locations,
        dismissed: (dismissals.data as Array<{ event_id: number }>).map((d) => d.event_id),
        locationOf: Object.fromEntries(
          tied.filter((c) => uuidOf.has(c.location_slug)).map((c) => [c.code, uuidOf.get(c.location_slug)!]),
        ),
      };
    },
  });
}

/** What waits for the player, newest first, and what they dismissed. */
export function usePendingActions(enabled = true): { pending: PendingTrade[]; dismissed: PendingTrade[] } {
  const { data: source } = usePendingSource(enabled);
  // the trade log is only needed when the logbook holds a deal at all — most accounts never ask for it here
  const any = (source?.deals.length ?? 0) > 0;
  const { data: trades } = useTrades(any);
  return useMemo(() => {
    if (!source || !any || !trades) return { pending: [], dismissed: [] };
    const recorded = new Set(trades.map((t) => t.logbook_event_id).filter((id): id is number => id != null));
    const dismissed = new Set(source.dismissed);
    // grouped BEFORE anything is filtered: a deal paid in several
    // transfers is settled as one, by any of its events
    const all = groupTransfers(
      source.deals
        .map((e) => fromEvent(e, placeAt(source.locations, e.occurred_at)))
        .filter((a): a is PendingAction => a !== null),
    ).filter((a) => !a.eventIds.some((id) => recorded.has(id)));
    const wasDismissed = (a: PendingAction) => a.eventIds.some((id) => dismissed.has(id));
    const resolve = (a: PendingAction): PendingTrade => ({
      ...a,
      locationUuid: a.placeCode ? (source.locationOf[a.placeCode] ?? null) : null,
    });
    const newestFirst = (a: PendingAction, b: PendingAction) => b.at.localeCompare(a.at) || b.eventId - a.eventId;
    // a hand-recorded trade accounts for an action whether or not it
    // was dismissed; trades tied to an event are not "by hand"
    const byHand = trades.filter((t) => t.logbook_event_id == null);
    const open = unmatched(all, byHand);
    return {
      pending: open.filter((a) => !wasDismissed(a)).sort(newestFirst).map(resolve),
      dismissed: open.filter(wasDismissed).sort(newestFirst).map(resolve),
    };
  }, [source, any, trades]);
}

export function useDismissPendingAction() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    /** `eventIds`: every event behind the action — restoring clears them all */
    mutationFn: async ({ eventIds, restore }: { eventIds: number[]; restore?: boolean }): Promise<void> => {
      const result = restore
        ? await supabase.from('pending_dismissals').delete().in('event_id', eventIds)
        : await supabase
            .from('pending_dismissals')
            .upsert({ user_id: userId, event_id: eventIds[0] }, { ignoreDuplicates: true });
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.logbook(userId) }),
  });
}
