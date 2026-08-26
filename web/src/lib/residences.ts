/**
 * Primary residences (shared/vocab/residences.json): the home
 * locations the game offers at first post-patch login — where every
 * survivor materializes (016). The patch-roll wizard offers exactly
 * these; the full storage pool stays the fallback for a dataset that
 * has none of them by name (a renamed location, a stale snapshot).
 */
import vocab from '../../../shared/vocab/residences.json';
import type { LocationRow } from '@/types/crafting';

const RESIDENCE_NAMES: ReadonlySet<string> = new Set(vocab.residences.map((r) => r.name));

export const isResidence = (l: Pick<LocationRow, 'name'>): boolean => RESIDENCE_NAMES.has(l.name);

/** the wizard's home pool: the residences present in `pool`, in the
 * vocab's order (system-grouped); the whole pool when none match */
export function residencesOf(pool: readonly LocationRow[]): LocationRow[] {
  const byName = new Map(pool.filter(isResidence).map((l) => [l.name, l]));
  const hits = vocab.residences.map((r) => byName.get(r.name)).filter((l): l is LocationRow => !!l);
  return hits.length > 0 ? hits : [...pool];
}
