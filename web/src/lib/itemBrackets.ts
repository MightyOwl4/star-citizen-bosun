// Feature 012: quality brackets for the Items inventory display.
//
// The ladder is the UEX player-market banding (market_price_averages
// quality_tier 1–7) so each bracket maps 1:1 onto synced price rows —
// stage-2 valuation becomes a plain lookup. Q0 shop stock folds into
// the ≤499 band for display.

export interface ItemBracket {
  key: string;
  label: string;
  /** inclusive bounds on the 0–1000 quality scale */
  min: number;
  max: number;
  /** market_price_averages.quality_tier this bracket corresponds to */
  uexTier: number;
}

/** Ascending; the Items table renders them descending (best first). */
export const ITEM_BRACKETS: readonly ItemBracket[] = [
  { key: 'b0', label: '≤499', min: 0, max: 499, uexTier: 1 },
  { key: 'b500', label: '500–599', min: 500, max: 599, uexTier: 2 },
  { key: 'b600', label: '600–699', min: 600, max: 699, uexTier: 3 },
  { key: 'b700', label: '700–799', min: 700, max: 799, uexTier: 4 },
  { key: 'b800', label: '800–899', min: 800, max: 899, uexTier: 5 },
  { key: 'b900', label: '900–949', min: 900, max: 949, uexTier: 6 },
  { key: 'b950', label: '950+', min: 950, max: 1000, uexTier: 7 },
];

/**
 * Bracket for a stored quality. Unspecified quality (null) counts as
 * the loot default q500 — same rationale as the manual-add default.
 */
export function bracketFor(quality: number | null): ItemBracket {
  const q = quality ?? 500;
  const hit = ITEM_BRACKETS.find((b) => q >= b.min && q <= b.max);
  return hit ?? ITEM_BRACKETS[0];
}
