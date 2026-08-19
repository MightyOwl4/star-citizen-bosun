/**
 * Two-letter element codes for mineables (canonical vocabulary:
 * shared/vocab/element-codes.json — mirrors Strata's curation, credited
 * on the Thanks page). Codes are keyed by base commodity name; this
 * helper normalizes our material display names down to that base.
 */
import vocab from '../../../shared/vocab/element-codes.json';

const CODES: Record<string, string> = vocab.codes;

/** "Agricium (Ore) (UnrefinedOres)" → "Agricium"; "Raw Ouratite" → "Ouratite".
 * Also the display name where the suffix clarifiers would be clutter. */
export function baseMaterialName(name: string): string {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Raw\s+/, '')
    .trim();
}

export function elementCodeFor(name: string): string | null {
  return CODES[baseMaterialName(name)] ?? null;
}

// Taxonomy suffixes that are noise in a display context. Real
// qualifiers ("Pure") survive — "Carinite (Pure)" must not collapse
// into the separate "Carinite" row.
const NOISE_SUFFIXES = new Set([
  'Metal', 'Mineral', 'Nonmetal', 'Ore', 'UnrefinedOres', 'Raw_Minerals',
  'Raw', 'R', 'Gas', 'Halogen', 'Organic', 'Vice', 'Waste',
  'ProcessedGoods', 'Alloy', 'Food',
  // commodity taxonomies surfaced by the Commodities shelf (023)
  'Bulk_Supplies', 'SyntheticMaterials', 'CleanAir',
]);

/** Display name without taxonomy clutter: "Agricium (Metal)" →
 * "Agricium", but "Carinite (Pure) (Mineral)" → "Carinite (Pure)". */
export function displayMaterialName(name: string): string {
  return name
    .replace(/\s*\(([^)]*)\)/g, (match, inner: string) =>
      NOISE_SUFFIXES.has(inner) ? '' : match,
    )
    .replace(/^Raw\s+/, '')
    .trim();
}
