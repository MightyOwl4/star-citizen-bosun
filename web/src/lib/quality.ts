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
