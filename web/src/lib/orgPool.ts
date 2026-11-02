/**
 * The org pool as synthetic location-less holdings (022) — the shape
 * every shared aggregation (tier grids, price assessment) already
 * eats. Negative ids keep the rows clear of real holdings: nothing
 * may claim, locate or edit them; members see what, not where.
 */
import type { OrgContributionRow } from '@/lib/api/orgs';
import type { HoldingRow } from '@/types/materials';

export function poolAsHoldings(
  contributions: OrgContributionRow[],
  isMaterial: (uuid: string) => boolean,
): HoldingRow[] {
  return contributions.map((c, i) => ({
    id: -1 - i,
    user_id: '',
    material_uuid: isMaterial(c.subject_uuid) ? c.subject_uuid : null,
    item_uuid: isMaterial(c.subject_uuid) ? null : c.subject_uuid,
    location_uuid: '',
    quality: c.quality,
    quantity: c.quantity,
    unit: c.unit,
    recorded_build: '',
    updated_at: '',
  }));
}
