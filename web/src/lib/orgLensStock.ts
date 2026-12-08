/**
 * The org pool as lens-engine stock (022): an org lens runs the 021
 * rule chain over CONTRIBUTIONS instead of holdings. Contribution ids
 * stand in for holding ids — the engine only needs a stable row
 * identity for its deterministic ordering and traces.
 */
import type { OrgContributionRow } from '@/lib/api/orgs';
import type { SharedLensPayload } from '@/lib/api/lensShare';
import type { ExposureLine, FreeStockRow } from '@/lib/lensExposure';
import { itemCategoryMap, sameSharedStats, SET_CATEGORY, type SharedItemStats } from '@/lib/stashLens';
import type { BlueprintRow, ItemRow } from '@/types/crafting';
import { round3 } from '@/lib/quantity';

/** the DB caps quantities (00078), but a pool row is another member's
 * client-authored data: anything that is not a finite positive number
 * contributes nothing rather than Infinity/NaN — an Infinity stored
 * as JSON null never compares equal to itself and would keep every
 * owner's reconciler patching forever (038 H3) */
export function saneQuantity(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? round3(n) : 0;
}

export function contributionsToStock(contributions: OrgContributionRow[]): FreeStockRow[] {
  return contributions
    .map((c) => ({
      holdingId: c.id,
      subjectUuid: c.subject_uuid,
      quality: c.quality,
      quantity: saneQuantity(c.quantity),
      unit: c.unit,
    }))
    .filter((r) => r.quantity > 0);
}

/**
 * 051: the category map an org STASH lens matches by — the catalog's
 * types, plus "All sets" for every set line in the pool (a set is the
 * contributing member's own subject; its row says so in `stats.set`).
 */
export function orgGearCategories(
  items: readonly ItemRow[],
  blueprints: readonly BlueprintRow[],
  gear: readonly OrgContributionRow[],
): Map<string, string> {
  const map = itemCategoryMap(items, blueprints);
  for (const c of gear) if (c.stats?.set) map.set(c.subject_uuid, SET_CATEGORY);
  return map;
}

/**
 * 050: an org STASH lens's exposure → the share payload (a gear
 * list). A line pools the members' pieces of one item × quality; its
 * stats ride along only when every member's roll reads the same —
 * two different rolls under one line would be a lie about one of them.
 */
export function orgStashPayload(
  exposed: readonly ExposureLine[],
  gear: readonly OrgContributionRow[],
): SharedLensPayload {
  const statsByLine = new Map<string, SharedItemStats | null | 'mixed'>();
  for (const c of gear) {
    const key = `${c.subject_uuid}|${c.quality ?? ''}`;
    const stats = c.stats ?? null;
    if (!statsByLine.has(key)) statsByLine.set(key, stats);
    else {
      const seen = statsByLine.get(key)!;
      if (seen !== 'mixed' && !sameSharedStats(seen, stats)) statsByLine.set(key, 'mixed');
    }
  }
  return {
    kind: 'items',
    rows: exposed.map((l) => {
      const stats = statsByLine.get(`${l.subjectUuid}|${l.quality ?? ''}`) ?? null;
      return {
        subject_uuid: l.subjectUuid,
        quality: l.quality,
        quantity: l.quantity,
        unit: l.unit,
        ...(stats !== null && stats !== 'mixed' ? { stats } : {}),
      };
    }),
  };
}
