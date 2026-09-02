/**
 * Which crafted properties matter (feature 026): a curated three-tier
 * priority per output item type, from shared/vocab/crafting-stat-
 * priorities.json. The primary tier is the headline — fracture power
 * for a mining laser, speed for a quantum drive — where an "average
 * quality" says nothing. Unlisted keys are tertiary; an unlisted type
 * has no opinion and callers fall back to "the slot's first property".
 */
import vocab from '../../../shared/vocab/crafting-stat-priorities.json';

export type StatTier = 'primary' | 'secondary' | 'tertiary';
export const TIER_RANK: Record<StatTier, number> = { primary: 0, secondary: 1, tertiary: 2 };

interface TierEntry {
  primary: string[];
  secondary: string[];
  tertiary: string[];
}

const ENTRIES: Array<[string, TierEntry]> = Object.entries(vocab)
  .filter(([k]) => !k.startsWith('_'))
  .map(([k, v]) => [k, v as TierEntry]);

/** the curated entry for an item type, wildcard-aware ("Char_Armor_*") */
export function priorityEntry(itemType: string | null | undefined): TierEntry | null {
  if (!itemType) return null;
  for (const [pattern, entry] of ENTRIES) {
    if (pattern.endsWith('*') ? itemType.startsWith(pattern.slice(0, -1)) : pattern === itemType) {
      return entry;
    }
  }
  return null;
}

export function tierOf(itemType: string | null | undefined, propertyKey: string): StatTier {
  const e = priorityEntry(itemType);
  if (!e) return 'tertiary';
  if (e.primary.includes(propertyKey)) return 'primary';
  if (e.secondary.includes(propertyKey)) return 'secondary';
  return 'tertiary';
}

/** every primary key any curated type names (the library prefetches their stats) */
export function allPrimaryKeys(): string[] {
  return [...new Set(ENTRIES.flatMap(([, e]) => e.primary))];
}

/** primary keys in curated order; empty when the type has no entry */
export function primaryKeys(itemType: string | null | undefined): string[] {
  return priorityEntry(itemType)?.primary ?? [];
}

/**
 * Stable ordering by tier, then curated order within the tier, then
 * the input order for anything unlisted.
 */
export function orderByTier<T>(
  itemType: string | null | undefined,
  items: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  const e = priorityEntry(itemType);
  const pos = (key: string): number => {
    if (!e) return 0;
    const tiers: Array<[StatTier, string[]]> = [
      ['primary', e.primary],
      ['secondary', e.secondary],
      ['tertiary', e.tertiary],
    ];
    for (const [tier, keys] of tiers) {
      const i = keys.indexOf(key);
      if (i >= 0) return TIER_RANK[tier] * 100 + i;
    }
    return TIER_RANK.tertiary * 100 + 99;
  };
  return items
    .map((item, i) => ({ item, i, p: pos(keyOf(item)) }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.item);
}

/**
 * The headline property of a slot: the first of its keys that is a
 * primary for the type, else the best-tiered one, else the first key.
 */
export function headlineKey(
  itemType: string | null | undefined,
  keys: readonly string[],
): string | null {
  if (keys.length === 0) return null;
  return orderByTier(itemType, keys, (k) => k)[0] ?? null;
}
