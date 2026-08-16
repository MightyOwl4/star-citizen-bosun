/**
 * Deployment staleness (pure): compare the commit baked into this
 * bundle against what /version.json currently reports. Long-lived
 * tabs are the norm here — the banner beats a surprise white page
 * when the old deployment's chunks vanish.
 */

/** True when the deploy demonstrably moved on. Local builds (empty
 * baked commit) and malformed fetches never prompt. */
export function updateAvailable(bakedCommit: string, fetched: unknown): boolean {
  if (!bakedCommit) return false;
  if (typeof fetched !== 'object' || fetched === null) return false;
  const commit = (fetched as { commit?: unknown }).commit;
  return typeof commit === 'string' && commit !== '' && commit !== bakedCommit;
}
