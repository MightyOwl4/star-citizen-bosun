/**
 * Quantity arithmetic & display. Holdings accumulate binary floats
 * (0.42 + 0.43 + 5 + …) — sums grow dust like 31.060000000000002 SCU;
 * everything user-facing rounds to the milli-SCU. Three decimals since
 * 022: pledges promise exact boxes (0.682 SCU), so the app's rounding
 * discipline carries one digit more than the refinery screen shows
 * (OCR still writes 2-decimal values — valid 3-decimal values).
 */

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Display form: rounded to 3 decimals, no trailing float dust. */
export const formatQty = (n: number): string => String(round3(n));
