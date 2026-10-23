/**
 * Lens share links (021): a public, revocable URL for one lens — a
 * frozen snapshot of what it exposed at share time (the 027e idiom:
 * stable slug, tombstone on stop, re-share revives the same URL).
 * The snapshot is CLIENT-computed — exposure lives in the TS engine,
 * never in SQL — and handed to the share_lens RPC whole. Visitors
 * read through shared_lens() only, never the tables.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { makeSlug } from '@/lib/api/share';
import type { ExposureLine } from '@/lib/lensExposure';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface LensShareRow {
  lens_id: number;
  slug: string;
  created_at: string;
  snapshot_at: string;
  game_version_id: number | null;
  /** set while sharing is stopped — the link is kept, the payload is gone */
  revoked_at: string | null;
}

/** the frozen advert: lens name + exposure lines, uuids resolved by
 * the visitor against the pinned catalog */
export interface SharedLensPayload {
  lens: { name: string };
  rows: Array<{
    subject_uuid: string;
    quality: number | null;
    quantity: number;
    unit: 'scu' | 'count';
  }>;
}

export interface SharedLensTombstone {
  revoked: true;
}

export interface SharedLens extends SharedLensPayload {
  revoked: false;
  /** the owner's public handle (00016) — nothing else leaves the account */
  owner: string | null;
  snapshot_at: string;
  game_version: { id: number; channel: string; build: string } | null;
}

export function lensShareUrl(slug: string): string {
  return `${window.location.origin}/l/${slug}`;
}

export function exposureToPayload(name: string, exposed: ExposureLine[]): SharedLensPayload {
  return {
    lens: { name },
    rows: exposed.map((l) => ({
      subject_uuid: l.subjectUuid,
      quality: l.quality,
      quantity: l.quantity,
      unit: l.unit,
    })),
  };
}

export function useLensShare(lensId: number | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.lensShare(userId, lensId ?? -1),
    enabled: lensId !== null,
    queryFn: async (): Promise<LensShareRow | null> => {
      const r = await supabase
        .from('lens_share')
        .select('lens_id, slug, created_at, snapshot_at, game_version_id, revoked_at')
        .eq('lens_id', lensId)
        .maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}

export interface ShareLensInput {
  lensId: number;
  versionId: number | null;
  payload: SharedLensPayload;
}

/** create-or-refresh: a new lens gets a fresh slug, an existing link
 * keeps its slug and takes a new snapshot */
export function useShareLens() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async ({ lensId, versionId, payload }: ShareLensInput): Promise<LensShareRow> => {
      const r = await supabase
        .rpc('share_lens', {
          p_lens_id: lensId,
          p_game_version_id: versionId,
          p_slug: makeSlug(),
          p_payload: payload,
        })
        .single();
      if (r.error) throw new Error(r.error.message);
      return r.data as LensShareRow;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({ queryKey: queryKeys.lensShare(userId, row.lens_id) });
      void qc.invalidateQueries({ queryKey: queryKeys.sharedLens(row.slug) });
    },
  });
}

/** stop sharing: drop the payload, keep the slug (tombstone) */
export function useStopSharingLens() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (lensId: number): Promise<void> => {
      const r = await supabase
        .from('lens_share')
        .update({ payload: null, revoked_at: new Date().toISOString() })
        .eq('lens_id', lensId);
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: (_d, lensId) =>
      void qc.invalidateQueries({ queryKey: queryKeys.lensShare(userId, lensId) }),
  });
}

/** the anonymous read — a tombstone when sharing stopped, null when
 * the slug never existed (or the lens is gone) */
export function useSharedLens(slug: string) {
  return useQuery({
    queryKey: queryKeys.sharedLens(slug),
    enabled: slug !== '',
    queryFn: async (): Promise<SharedLens | SharedLensTombstone | null> => {
      const r = await supabase.rpc('shared_lens', { p_slug: slug });
      if (r.error) throw new Error(r.error.message);
      return (r.data as SharedLens | SharedLensTombstone | null) ?? null;
    },
  });
}
