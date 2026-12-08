/**
 * Org contributions (022) — the exclusive drain and the reconciler's
 * diff, both pure. The drain runs the member's org attachments in
 * THEIR position order over one shrinking pool: what attachment 1
 * exposes, attachment 2 never sees ("two orgs never count the same
 * iron" — spec decision 2). The diff compares what the attachments
 * expose now against the stored rows FIELD BY FIELD at round3 — the
 * stored side round-trips through the database (numerics may come
 * back as strings, keys reorder), so nothing here ever compares
 * serialized forms (the 0.8.2 lesson). Fixed point: diffing a state
 * against itself yields zero operations.
 */
import { lensExposure, type FreeStockRow, type LensRuleSpec } from '@/lib/lensExposure';
import { round3 } from '@/lib/quantity';
import type { StashRow } from '@/lib/stash';
import { sameSharedStats, sharedStatsOf, type SharedItemStats } from '@/lib/stashLens';

/** 050: the pool's two shelves */
export type OrgShelf = 'materials' | 'items';

export interface OrgAttachment {
  /** org_members.id — the row contributions are keyed to */
  memberId: number;
  orgId: number;
  /** the attached lens's rules, position order */
  rules: LensRuleSpec[];
}

/** one desired contribution row (the DB shape, minus identity) */
export interface ContributionLine {
  member_id: number;
  org_id: number;
  subject_uuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  /** 050: always written — one upsert carries both shelves, and
   * PostgREST wants every row of a bulk write to have the same keys */
  shelf: OrgShelf;
  /** gear only: the crafted stats as text, never slot qualities */
  stats: SharedItemStats | null;
}

/** a stored org_contributions row as the API returns it — quantity
 * arrives as number | string (numeric over PostgREST) */
export interface StoredContribution {
  id: number;
  member_id: number;
  subject_uuid: string;
  quality: number | null;
  quantity: number | string;
  unit: 'scu' | 'count';
  /** absent on a row read before 00098 = materials */
  shelf?: OrgShelf;
  stats?: SharedItemStats | null;
}

/**
 * Run the attachments (in drain order) over the free stock; each lens
 * sees only what the previous ones left. Reserved (kept) stock stays
 * in the pool — a keep is per-lens, not a global lock.
 */
export function drainContributions(
  attachments: OrgAttachment[],
  stock: FreeStockRow[],
  itemCommodity: Map<string, string>,
  categoryBySubject: Map<string, string> = new Map(),
  shelf: OrgShelf = 'materials',
): ContributionLine[] {
  let pool = stock;
  const out: ContributionLine[] = [];
  for (const att of attachments) {
    const result = lensExposure(att.rules, pool, itemCommodity, categoryBySubject);
    for (const line of result.exposed) {
      out.push({
        member_id: att.memberId,
        org_id: att.orgId,
        subject_uuid: line.subjectUuid,
        quality: line.quality,
        quantity: round3(line.quantity),
        unit: line.unit,
        shelf,
        stats: null,
      });
    }
    pool = result.remaining;
  }
  return out;
}

/**
 * 050: the same exclusive drain over the STASH — the member's stash
 * attachments in their order over the free pieces; each line carries
 * the stats of its Stash row (item × quality) when there are any.
 */
export function drainStashContributions(
  attachments: OrgAttachment[],
  stock: FreeStockRow[],
  categoryBySubject: Map<string, string>,
  stashRows: readonly StashRow[],
): ContributionLine[] {
  const statsByLine = new Map(stashRows.map((r) => [`${r.itemUuid}|${r.quality ?? ''}`, poolStats(sharedStatsOf(r))]));
  return drainContributions(attachments, stock, new Map(), categoryBySubject, 'items').map((l) => ({
    ...l,
    stats: statsByLine.get(`${l.subject_uuid}|${l.quality ?? ''}`) ?? null,
  }));
}

/** 051: a set line tells the pool its name and pieces, but not each
 * piece's stats — a pool row's stats stay under 2 KB (00098) */
export function poolStats(stats: SharedItemStats | null): SharedItemStats | null {
  if (!stats?.set) return stats;
  return {
    ...stats,
    set: {
      name: stats.set.name,
      pieces: stats.set.pieces.map((p) => ({ item_uuid: p.item_uuid, quality: p.quality })),
    },
  };
}

export interface ContributionDiff {
  /** rows to upsert (insert or replace by the (member, subject,
   * quality, unit) key) — only where the quantity actually moved */
  upserts: ContributionLine[];
  /** stored rows with no desired counterpart any more */
  deleteIds: number[];
}

const lineKey = (member: number, subject: string, quality: number | null, unit: string) =>
  `${member}:${subject}:${quality ?? 'x'}:${unit}`;

/** desired vs stored → the minimal write set. Second pass of the same
 * state is empty — the reconciler's fixed-point property. */
export function diffContributions(
  desired: ContributionLine[],
  stored: StoredContribution[],
): ContributionDiff {
  const storedByKey = new Map(
    stored.map((s) => [lineKey(s.member_id, s.subject_uuid, s.quality, s.unit), s]),
  );
  const desiredKeys = new Set<string>();
  const upserts: ContributionLine[] = [];
  for (const d of desired) {
    const key = lineKey(d.member_id, d.subject_uuid, d.quality, d.unit);
    desiredKeys.add(key);
    const match = storedByKey.get(key);
    if (
      match === undefined ||
      round3(Number(match.quantity)) !== round3(d.quantity) ||
      (match.shelf ?? 'materials') !== d.shelf ||
      !sameSharedStats(match.stats, d.stats)
    ) {
      upserts.push(d);
    }
  }
  const deleteIds = stored
    .filter((s) => !desiredKeys.has(lineKey(s.member_id, s.subject_uuid, s.quality, s.unit)))
    .map((s) => s.id);
  return { upserts, deleteIds };
}
