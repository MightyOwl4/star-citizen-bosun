/**
 * aUEC amounts, trader-style: 2.5M and 800k beat 2,500,000 in every
 * column and every input. Formatting is display-only (raw numbers stay
 * exact internally); parsing accepts the same shorthand back, plus
 * plain and comma-grouped numbers.
 */

// strip only DECIMAL trailing zeros - "1.50" -> "1.5", but "1000"
// stays "1000" (an earlier version ate integer zeros: 360 -> 36)
const trimZeros = (s: string) =>
  s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;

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

/**
 * Coarse display for dense views (the Market tier table): three
 * significant digits are plenty when eyeballing worth-the-trip —
 * 127.5k reads as 128k, 255.3M as 255M.
 */
export function formatAuecShort(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${trimZeros(sig3(n / 1_000_000))}M`;
  if (abs >= 1_000) return `${trimZeros(sig3(n / 1_000))}k`;
  return String(Math.round(n));
}

const sig3 = (n: number): string => {
  const p = Number(n.toPrecision(3));
  // toPrecision can emit exponent form for >= 1000 after rounding
  return p >= 1000 ? String(Math.round(p)) : String(p);
};
