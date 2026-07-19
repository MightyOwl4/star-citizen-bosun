/**
 * aUEC amounts, trader-style: 2.5M and 800k beat 2,500,000 in every
 * column and every input. Formatting is display-only (raw numbers stay
 * exact internally); parsing accepts the same shorthand back, plus
 * plain and comma-grouped numbers.
 */

const trimZeros = (s: string) => s.replace(/\.?0+$/, '');

/** 29211268 → "29.21M", 137333 → "137.3k", 640 → "640". */
export function formatAuec(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${trimZeros((n / 1_000_000).toFixed(2))}M`;
  if (abs >= 1_000) return `${trimZeros((n / 1_000).toFixed(1))}k`;
  return String(Math.round(n));
}

/** "2.5M" → 2500000, "800k" → 800000, "1,234,567" → 1234567; junk → null. */
export function parseAuec(input: string): number | null {
  const t = input.trim().replace(/[,\s]/g, '');
  const m = /^(\d+(?:\.\d+)?)([km]?)$/i.exec(t);
  if (!m) return null;
  const mult = m[2].toLowerCase() === 'm' ? 1_000_000 : m[2].toLowerCase() === 'k' ? 1_000 : 1;
  return Number(m[1]) * mult;
}
