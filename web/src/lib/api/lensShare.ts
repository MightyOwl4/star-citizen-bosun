/**
 * Lens share links (021, v2 since 00065): up to 10 NAMED public
 * links per lens, each live (payload kept fresh by the owner's
 * client — see app/LensShareSync) or a frozen snapshot, optionally
 * one-off (burns on the first read by anyone but the owner). Links
 * are never reused as tokens: delete wipes the row and the URL dies.
 * The payload is CLIENT-computed — exposure lives in the TS engine,
 * never in SQL. Visitors read through shared_lens() only.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { makeSlug } from '@/lib/api/share';
import type { ExposureLine } from '@/lib/lensExposure';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export const MAX_SHARES = 10;
export const MAX_SHARE_NAME = 20;

/** the shared advert: exposure lines, uuids resolved by the visitor
 * against the pinned catalog */
export interface SharedLensPayload {
  rows: Array<{
    subject_uuid: string;
    quality: number | null;
    quantity: number;
    unit: 'scu' | 'count';
  }>;
}

export interface LensShareRow {
  id: number;
  lens_id: number;
  name: string;
  description: string | null;
  live: boolean;
  one_off: boolean;
  slug: string;
  payload: SharedLensPayload;
  snapshot_at: string;
  game_version_id: number | null;
  /** one-off only: when the link was burned */
  consumed_at: string | null;
  /** opt-in Discord contact shown on the public page (00066) */
  discord_id: string | null;
  discord_name: string | null;
  /** the owner's inventory patch at the last payload write (00067) —
   * the holdings idiom, NOT the dataset build */
  recorded_build: string | null;
  created_at: string;
}

export interface SharedLensConsumed {
  consumed: true;
}

export interface SharedLens extends SharedLensPayload {
  consumed: false;
  name: string;
  description: string | null;
  live: boolean;
  one_off: boolean;
  /** this open was the owner's own — one-offs don't burn for them */
  owner_view: boolean;
  /** the owner's public handle (00016) — nothing else leaves the account */
  owner: string | null;
  /** the owner's opt-in Discord contact (00066) */
  discord: { id: string; name: string } | null;
  /** the owner's inventory patch (00067) — what the footer advertises */
  recorded_build: string | null;
  snapshot_at: string;
  game_version: { id: number; channel: string; build: string } | null;
}

export function lensShareUrl(slug: string): string {
  return `${window.location.origin}/l/${slug}`;
}

export function rowsPayload(exposed: ExposureLine[]): SharedLensPayload {
  return {
    rows: exposed.map((l) => ({
      subject_uuid: l.subjectUuid,
      quality: l.quality,
      quantity: l.quantity,
      unit: l.unit,
    })),
  };
}

const SHARE_COLS =
  'id, lens_id, name, description, live, one_off, slug, payload, snapshot_at, game_version_id, consumed_at, discord_id, discord_name, recorded_build, created_at';

/** every share link of the user, all lenses — one read serves the
 * manager's side column and the live reconciler alike */
export function useLensShares() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.lensShares(userId),
    queryFn: async (): Promise<LensShareRow[]> => {
      // PERSONAL lens links only (the !inner filter): org-lens links
      // (00072) are managed on the org page and kept live by
      // OrgLensShareSync — feeding them personal stock here would be
      // exactly the wrong payload
      const r = await supabase
        .from('lens_shares')
        .select(`${SHARE_COLS}, lenses!inner(org_id)`)
        .is('lenses.org_id', null)
        .order('lens_id')
        .order('id');
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []) as LensShareRow[];
    },
  });
}

export interface NewLensShare {
  lensId: number;
  name: string;
  description: string | null;
  live: boolean;
  oneOff: boolean;
  discord: { id: string; name: string } | null;
  versionId: number | null;
  recordedBuild: string;
  payload: SharedLensPayload;
}

export function useCreateLensShare() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (input: NewLensShare): Promise<LensShareRow> => {
      const r = await supabase
        .from('lens_shares')
        .insert({
          lens_id: input.lensId,
          name: input.name,
          description: input.description,
          live: input.live,
          one_off: input.oneOff,
          discord_id: input.discord?.id ?? null,
          discord_name: input.discord?.name ?? null,
          slug: makeSlug(),
          payload: input.payload,
          game_version_id: input.versionId,
          recorded_build: input.recordedBuild || null,
        })
        .select(SHARE_COLS)
        .single();
      if (r.error) throw new Error(r.error.message);
      return r.data as LensShareRow;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lensShares(userId) }),
  });
}

export interface LensSharePatch {
  name?: string;
  description?: string | null;
  live?: boolean;
  one_off?: boolean;
  discord_id?: string | null;
  discord_name?: string | null;
  payload?: SharedLensPayload;
  snapshot_at?: string;
  game_version_id?: number | null;
  recorded_build?: string | null;
}

export function useUpdateLensShare() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: LensSharePatch }): Promise<void> => {
      const r = await supabase.from('lens_shares').update(patch).eq('id', id).select('id');
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lensShares(userId) }),
  });
}

/** delete wipes the link for good — the URL dies with the row */
export function useDeleteLensShare() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const r = await supabase.from('lens_shares').delete().eq('id', id).select('id');
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lensShares(userId) }),
  });
}

/** the anonymous read — {consumed:true} for a burned one-off, null
 * when the slug never existed (or the link was deleted) */
export function useSharedLens(slug: string) {
  return useQuery({
    queryKey: queryKeys.sharedLens(slug),
    enabled: slug !== '',
    // a live link should show fresh data on revisit, and a one-off
    // must not be re-fetched casually: read once per mount
    staleTime: Infinity,
    queryFn: async (): Promise<SharedLens | SharedLensConsumed | null> => {
      const r = await supabase.rpc('shared_lens', { p_slug: slug });
      if (r.error) throw new Error(r.error.message);
      return (r.data as SharedLens | SharedLensConsumed | null) ?? null;
    },
  });
}
