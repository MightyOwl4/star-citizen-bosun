/**
 * Location-picker logic (019): recents-first dropdown content and the
 * MRU preference shape. Recents are the last 5 explicitly picked
 * locations (any picker site records them), stored as a comma-joined
 * uuid string in the synced `recentLocations` preference, most recent
 * first. Preselection is deliberately absent — the user picks every
 * time, the picker just makes the habitual picks the fastest.
 */
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import type { LocationRow } from '@/types/crafting';

export const RECENT_LOCATIONS_CAP = 5;

/** CIG's junk records ride the synced catalog under two markers:
 * "<= PLACEHOLDER =>" and "<= UNINITIALIZED =>" (the latter surfaced
 * 2026-08-17 when 019's open-on-click list sorted "<=" above "A" —
 * the old type-to-match picker only hid it by accident). */
export const isRealLocation = (l: LocationRow): boolean =>
  !l.name.includes('PLACEHOLDER') && !l.name.includes('UNINITIALIZED');

/** THE storage-picker pool: every page builds it from this one
 * predicate — junk filtering must never be a per-page copy again. */
export const storageLocationsOf = (locations: readonly LocationRow[]): LocationRow[] =>
  locations.filter((l) => l.has_storage && isRealLocation(l));

export function parseRecentLocations(csv: string): string[] {
  return csv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, RECENT_LOCATIONS_CAP);
}

/** A pick moves (or inserts) the uuid to the front; the tail beyond
 * the cap falls off. */
export function pushRecentLocation(csv: string, uuid: string): string {
  return [uuid, ...parseRecentLocations(csv).filter((u) => u !== uuid)]
    .slice(0, RECENT_LOCATIONS_CAP)
    .join(',');
}

export interface LocationHits {
  hits: LocationRow[];
  /** hit index after which the recents/rest divider renders; null =
   * no divider (no recents in play) */
  dividerAfter: number | null;
}

/**
 * Dropdown content. Empty query: recents (resolved against the pool,
 * MRU order) + divider + the whole pool alphabetically. Typed query:
 * recents matching the query stay pinned first (same divider), then
 * the other fuzzy matches with the pre-019 limit. Recents that don't
 * resolve in the pool are hidden, never deleted — another game
 * version may resolve them again.
 */
export function buildLocationHits(
  pool: readonly LocationRow[],
  recentUuids: readonly string[],
  query: string,
): LocationHits {
  const byUuid = new Map(pool.map((l) => [l.uuid, l]));
  const recents = recentUuids
    .map((u) => byUuid.get(u))
    .filter((l): l is LocationRow => l !== undefined);
  const recentSet = new Set(recents.map((l) => l.uuid));

  if (!query.trim()) {
    const rest = pool
      .filter((l) => !recentSet.has(l.uuid))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      hits: [...recents, ...rest],
      dividerAfter: recents.length > 0 && rest.length > 0 ? recents.length - 1 : null,
    };
  }

  const matchingRecents = recents.filter(
    (l) => fuzzyScore(query, l.name) >= WORD_START_SCORE,
  );
  const others = fuzzyFilter(
    query,
    pool.filter((l) => !recentSet.has(l.uuid)),
    (l) => l.name,
    8,
    WORD_START_SCORE,
  );
  return {
    hits: [...matchingRecents, ...others],
    dividerAfter:
      matchingRecents.length > 0 && others.length > 0 ? matchingRecents.length - 1 : null,
  };
}
