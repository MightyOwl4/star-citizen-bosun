/**
 * Quantity arithmetic & display. Holdings accumulate binary floats
 * (0.42 + 0.43 + 5 + …) — sums grow dust like 31.060000000000002 SCU;
 * everything user-facing rounds to the centi-SCU the game itself
 * speaks.
 */

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Display form: rounded to 2 decimals, no trailing float dust. */
export const formatQty = (n: number): string => String(round2(n));
