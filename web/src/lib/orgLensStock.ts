/**
 * The org pool as lens-engine stock (022): an org lens runs the 021
 * rule chain over CONTRIBUTIONS instead of holdings. Contribution ids
 * stand in for holding ids — the engine only needs a stable row
 * identity for its deterministic ordering and traces.
 */
import type { OrgContributionRow } from '@/lib/api/orgs';
import type { FreeStockRow } from '@/lib/lensExposure';
import { round3 } from '@/lib/quantity';

export function contributionsToStock(contributions: OrgContributionRow[]): FreeStockRow[] {
  return contributions.map((c) => ({
    holdingId: c.id,
    subjectUuid: c.subject_uuid,
    quality: c.quality,
    quantity: round3(Number(c.quantity)),
    unit: c.unit,
  }));
}
