/**
 * Small dependency-free fuzzy matcher for name search (FR-008).
 * Scoring: exact substring ranks highest (earlier = better), then
 * word-prefix matches, then in-order character subsequence.
 */

export function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  const t = target.toLowerCase();
  if (!q) return 0;

  const at = t.indexOf(q);
  if (at === 0) return 200 - t.length / 100;
  if (at > 0) {
    const wordStart = t[at - 1] === ' ' || t[at - 1] === '-';
    return (wordStart ? 150 : 100) - at;
  }

  // subsequence: all query chars appear in order
  let ti = 0;
  let hits = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return 0;
    hits += found === ti ? 2 : 1; // contiguous runs score better
    ti = found + 1;
  }
  return Math.min(50, hits);
}

/**
 * Score floor that admits only prefix and word-start matches — the
 * right strictness for FILTERS ("iron" must not match "Stileron").
 * Mid-word substrings score 100 - offset (< 100), subsequences ≤ 50.
 */
export const WORD_START_SCORE = 100;

export function fuzzyFilter<T>(
  query: string,
  entries: readonly T[],
  key: (entry: T) => string,
  limit = 25,
  minScore = 1,
): T[] {
  if (!query.trim()) return [];
  return entries
    .map((entry) => ({ entry, score: fuzzyScore(query, key(entry)) }))
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.entry);
}
