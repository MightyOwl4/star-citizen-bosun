/**
 * In-game quality quantization (0–1000 in 8 brackets). Mirror of the
 * pipeline constant in tools/data-sync/src/normalize.ts — first
 * candidate for a real shared/ package when one exists.
 */
export const QUALITY_BRACKETS: ReadonlyArray<readonly [number, number]> = [
  [0, 399],
  [400, 599],
  [600, 699],
  [700, 799],
  [800, 899],
  [900, 949],
  [950, 998],
  [999, 1000],
];

/** Bracket/tier index (0–7) for a quality value; -1 if out of range. */
export function tierIndexFor(quality: number): number {
  return QUALITY_BRACKETS.findIndex(([lo, hi]) => quality >= lo && quality <= hi);
}

/** Tooltip text for a tier label, e.g. "Quality tier T4: 800 – 899". */
export function tierTitle(tier: number): string {
  const [lo, hi] = QUALITY_BRACKETS[tier];
  return `Quality tier T${tier}: ${lo} – ${hi}`;
}

/**
 * Free-entry quality (materials whose tier constants aren't synced —
 * orphan harvestables like Sadaryx have in-game tiers our data source
 * doesn't carry): any integer quality value in the game's range.
 */
export function freeQualityValid(q: string): boolean {
  const n = Number(q);
  return q.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 1000;
}

/**
 * UEX marketplace quality brackets (feature 008) — close to but NOT
 * the in-game tiers (UEX: 1=Q1–499, 2=Q500–599, …, 7=Q950–1000; the
 * game splits 950–998/999–1000 and 0–399/400–599 differently). Always
 * map from the actual quality VALUE, never from a tier index.
 */
export function uexBracketFor(quality: number): number {
  if (quality <= 0) return 0;
  if (quality <= 499) return 1;
  if (quality <= 599) return 2;
  if (quality <= 699) return 3;
  if (quality <= 799) return 4;
  if (quality <= 899) return 5;
  if (quality <= 949) return 6;
  return 7;
}
