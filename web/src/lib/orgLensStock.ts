/**
 * The org pool as lens-engine stock (022): an org lens runs the 021
 * rule chain over CONTRIBUTIONS instead of holdings. Contribution ids
 * stand in for holding ids — the engine only needs a stable row
 * identity for its deterministic ordering and traces.
 */
import type { OrgContributionRow } from '@/lib/api/orgs';
import type { FreeStockRow } from '@/lib/lensExposure';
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
