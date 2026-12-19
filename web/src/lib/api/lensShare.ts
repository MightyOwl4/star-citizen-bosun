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
import { mergeBoxes, type BoxSpec } from '@/lib/boxes';
import type { ExposureLine, LensRowTrace } from '@/lib/lensExposure';
import { queryKeys } from '@/lib/query';
import type { StashRow } from '@/lib/stash';
import { parseSharedStats, sameSharedStats, sharedStatsOf, type SharedItemStats } from '@/lib/stashLens';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export const MAX_SHARES = 10;
export const MAX_SHARE_NAME = 20;

/** the shared advert: exposure lines, uuids resolved by the visitor
 * against the pinned catalog */
export interface SharedLensPayload {
  /** 050: the shelf the rows are from — absent = materials (every
   * link before stash lenses); `items` makes the page a gear list */
  kind?: 'items';
  rows: Array<{
    subject_uuid: string;
    quality: number | null;
    quantity: number;
    unit: 'scu' | 'count';
    /** 044: the boxes this lens releases behind the line, merged
     * across the holdings of the subject + quality — personal links
     * that opted in only, absent otherwise */
    boxes?: BoxSpec[];
    /** 050, stash rows only: the crafted stats as text — what makes
     * the piece worth asking about. Never the slot qualities. */
    stats?: SharedItemStats;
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
  /** 044: the payload rows carry their boxes and the public page
   * offers them on click (personal links only) */
  with_boxes: boolean;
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
  /** 044: the rows carry boxes; the page says "click any cell" */
  with_boxes: boolean;
  snapshot_at: string;
  game_version: { id: number; channel: string; build: string } | null;
}

export function lensShareUrl(slug: string): string {
  return `${window.location.origin}/l/${slug}`;
}

/**
 * Exposure lines → the payload. With the exposure's trace (044) every
 * line also carries the boxes the lens releases for it, merged across
 * the holdings behind the aggregated line — omitted where there are
 * none. Org call sites never pass a trace.
 */
export function rowsPayload(exposed: ExposureLine[], trace?: LensRowTrace[]): SharedLensPayload {
  const lineKey = (subject: string, quality: number | null, unit: string) =>
    `${subject}:${quality ?? 'x'}:${unit}`;
  const boxesByLine = new Map<string, BoxSpec[]>();
  for (const t of trace ?? []) {
    if (!t.boxes || t.boxes.exposed.length === 0) continue;
    const key = lineKey(t.row.subjectUuid, t.row.quality, t.row.unit);
    boxesByLine.set(key, mergeBoxes(boxesByLine.get(key) ?? [], t.boxes.exposed));
  }
  return {
    rows: exposed.map((l) => {
      const boxes = boxesByLine.get(lineKey(l.subjectUuid, l.quality, l.unit));
      return {
        subject_uuid: l.subjectUuid,
        quality: l.quality,
        quantity: l.quantity,
        unit: l.unit,
        ...(boxes ? { boxes } : {}),
      };
    }),
  };
}

/**
 * 050: a stash lens's exposure → the payload. Each line carries the
 * stats of its Stash row (item × quality) when there are any; boxes
 * never — gear is not boxed.
 */
export function stashRowsPayload(exposed: ExposureLine[], stashRows: readonly StashRow[]): SharedLensPayload {
  const statsByLine = new Map(stashRows.map((r) => [`${r.itemUuid}|${r.quality ?? ''}`, sharedStatsOf(r)]));
  return {
    kind: 'items',
    rows: exposed.map((l) => {
      const stats = statsByLine.get(`${l.subjectUuid}|${l.quality ?? ''}`) ?? null;
      return {
        subject_uuid: l.subjectUuid,
        quality: l.quality,
        quantity: l.quantity,
        unit: l.unit,
        ...(stats ? { stats } : {}),
      };
    }),
  };
}

/** field-by-field, never JSON.stringify: the stored side round-trips
 * through jsonb, which reorders object keys (shipped as a PATCH every
 * 2s per live link until 0.8.2) */
export function samePayload(a: SharedLensPayload, b: SharedLensPayload | null | undefined): boolean {
  const rb = b?.rows ?? [];
  if ((a.kind ?? null) !== (b?.kind ?? null)) return false;
  if (a.rows.length !== rb.length) return false;
  return a.rows.every((r, i) => {
    const o = rb[i];
    if (
      r.subject_uuid !== o.subject_uuid ||
      r.quality !== o.quality ||
      r.quantity !== o.quantity ||
      r.unit !== o.unit
    )
      return false;
    if (!sameSharedStats(r.stats, o.stats)) return false;
    const ba = r.boxes ?? [];
    const bb = o.boxes ?? [];
    return (
      ba.length === bb.length &&
      ba.every(
        (x, j) => x.capacity === bb[j].capacity && x.fill === bb[j].fill && x.count === bb[j].count,
      )
    );
  });
}

const SHARE_COLS =
  'id, lens_id, name, description, live, one_off, slug, payload, snapshot_at, game_version_id, consumed_at, discord_id, discord_name, recorded_build, with_boxes, created_at';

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
  /** 044: the payload was built with boxes and the page offers them */
  withBoxes: boolean;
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
          with_boxes: input.withBoxes,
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
  with_boxes?: boolean;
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

/** the page's rows as read: the payload is jsonb its owner's client
 * wrote, so the stats on each row are checked once, here (F-18) */
function checkedShare(data: SharedLens): SharedLens {
  const rows = Array.isArray(data.rows) ? data.rows : [];
  return {
    ...data,
    rows: rows.map((row) => {
      const { stats: raw, ...rest } = row;
      const stats = parseSharedStats(raw);
      return stats ? { ...rest, stats } : rest;
    }),
  };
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
      const data = (r.data as SharedLens | SharedLensConsumed | null) ?? null;
      return data === null || data.consumed ? data : checkedShare(data);
    },
  });
}
