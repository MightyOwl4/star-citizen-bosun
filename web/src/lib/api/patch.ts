/**
 * Patch hooks (016): the feed (LIVE versions in pu_versions — written
 * within minutes of a release by the patch watch on the box, 052, with
 * the pu-version workflow as the slow safety net) and the roll (the
 * roll_patch() transaction). The feed is advisory only — the wizard
 * works without it, so failures and staleness stay silent.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { withChannel } from '@/lib/api/channel';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { PatchCycleRow } from '@/lib/patchCycle';

const FEED_FRESH_MS = 15 * 60_000;

export interface PuVersionRow {
  /** the short LIVE version ("4.10") */
  version: string;
  /** when the poller first saw it live (seed rows: when seeded) */
  seen_at: string;
}

export interface PuVersions {
  /** the newest LIVE version — the patch the game is on */
  current: PuVersionRow | null;
  /** the full rollout history, newest first */
  history: PuVersionRow[];
}

export function usePuVersions() {
  return useQuery({
    queryKey: queryKeys.puVersions,
    staleTime: FEED_FRESH_MS,
    // an open tab learns of a release without a reload (052: the box
    // knows within ~10 minutes; this keeps the whole path under 30)
    refetchInterval: FEED_FRESH_MS,
    queryFn: async (): Promise<PuVersions> => {
      const { data, error } = await supabase
        .from('pu_versions')
        .select('version, seen_at')
        .order('seen_at', { ascending: false });
      if (error) throw new Error(error.message);
      const history = (data ?? []) as PuVersionRow[];
      return { current: history[0] ?? null, history };
    },
  });
}

/** CIG's patch calendar (052): what is in PTU, for whom, any release
 * candidate, and the release notes' persistence line. Advisory like
 * the feed: an error or an empty table shows nothing. */
export function usePatchCycle() {
  return useQuery({
    queryKey: queryKeys.patchCycle,
    staleTime: FEED_FRESH_MS,
    refetchInterval: FEED_FRESH_MS,
    queryFn: async (): Promise<PatchCycleRow[]> => {
      const { data, error } = await supabase
        .from('patch_cycle')
        .select(
          'version_key, version, channel, audience, rc, build, builds, ptu_since, rc_since, thread_url, live_thread_url, candidate_since, released_at, ltp',
        );
      if (error) throw new Error(error.message);
      return (data ?? []) as PatchCycleRow[];
    },
  });
}

export interface RollPatchInput {
  homeLocationUuid: string;
  deleteMaterials: boolean;
  deleteGems: boolean;
  /** gem item uuids (client-derived from the catalog) */
  gemItemUuids: string[];
  /** the same gems' commodity uuids — gem stock also lives as
   * material rows (the bulk-add shape) */
  gemMaterialUuids: string[];
  resetWishlist: boolean;
  /** 00053: true = holdings aboard ships are left alone; false = they
   * land at home and their loadout links are cleared */
  partsStayAboard: boolean;
  /** 00054: fulfilled entries move to the craft log */
  archiveFulfilled: boolean;
}

/** roll_patch()'s returned counts — the wizard's receipt */
export interface RollPatchReceipt {
  deleted_materials: number;
  deleted_gems: number;
  merged: number;
  moved: number;
  aboard_kept: number;
  unequipped: number;
  /** locker slots that released a unit which rolled home (00090) */
  gear_unlinked: number;
  /** stowed kits that moved to the home location with their gear
   * (00122); absent on a database that predates it */
  kits_moved?: number;
  wishlist_reset: number;
  archived: number;
}

export function useRollPatch() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: RollPatchInput): Promise<RollPatchReceipt> => {
      const { data, error } = await withChannel(supabase.rpc('roll_patch', {
        p_home_location: input.homeLocationUuid,
        p_delete_materials: input.deleteMaterials,
        p_delete_gems: input.deleteGems,
        p_gem_item_uuids: input.gemItemUuids,
        p_gem_material_uuids: input.gemMaterialUuids,
        p_reset_wishlist: input.resetWishlist,
        p_parts_stay_aboard: input.partsStayAboard,
        p_archive_fulfilled: input.archiveFulfilled,
      }), { channel: 'patch' });
      if (error) throw new Error(error.message);
      return data as RollPatchReceipt;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.stash.slotQualities(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.wishlist(userId) });
      void qc.invalidateQueries({ queryKey: ['fleet', userId] });
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
    },
  });
}
