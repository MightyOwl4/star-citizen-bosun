/**
 * Special quality tiers (018): q500 — materials returned by
 * dismantling SHOP/LOOT items (crafted items return their input
 * qualities, field-verified 2026-08-16) — and q0 — shop/hauling/quest
 * commodity stock. Synced as `kind` rows beside the T0–T7 gradation in
 * material_quality_tiers. Snapshots synced before 018 carry no special
 * rows (the migration backfills everything as gradation) — for those,
 * consumers fall back to the pre-018 behavior: q0 appended ad hoc to
 * tiered pickers, q500 never offered.
 */
import { curatedDismantleCapable, curatedQualityTiers } from '@/lib/qualityTiersVocab';
import type { QualityTierRow } from '@/types/materials';
import type { MaterialRow } from '@/types/crafting';

export const DISMANTLE_QUALITY = 500;
export const SHOP_QUALITY = 0;

export const isGradation = (t: QualityTierRow) => t.kind === 'gradation';

/** A version with any special row was synced with 018 — trust its
 * rows. Without one, it predates the feature (legacy fallback). */
export function versionHasSpecialTiers(allTiers: QualityTierRow[]): boolean {
  return allTiers.some((t) => t.kind !== 'gradation');
}

export interface MaterialSpecials {
  dismantle: boolean;
  shop: boolean;
}

export function specialsByMaterial(
  allTiers: QualityTierRow[],
  materials: MaterialRow[],
): Map<string, MaterialSpecials> {
  const map = new Map<string, MaterialSpecials>();
  for (const t of allTiers) {
    if (t.kind === 'gradation') continue;
    const rec = map.get(t.material_uuid) ?? { dismantle: false, shop: false };
    if (t.kind === 'dismantle') rec.dismantle = true;
    else rec.shop = true;
    map.set(t.material_uuid, rec);
  }
  // curated dismantle polyfill (Sadaryx): the wiki's dismantle_returns
  // miss it despite real in-game q500 output. Only for 018-aware
  // versions — legacy snapshots keep the no-q500 behavior everywhere.
  if (map.size > 0) {
    for (const m of materials) {
      if (!curatedDismantleCapable(m.name)) continue;
      const rec = map.get(m.uuid) ?? { dismantle: false, shop: false };
      rec.dismantle = true;
      map.set(m.uuid, rec);
    }
  }
  return map;
}

/**
 * The quality-picker choices for a material, shared by the bulk-add
 * and trade dialogs: the gradation ladder (raw-ore linkage via
 * refines_to, curated vocab polyfill when the sync has no gradation)
 * descending, with the special tiers woven in. An empty result means
 * free 0–1000 entry — kept even for pure-q0 commodities, because
 * gradation-less stock legitimately shows up at arbitrary qualities.
 */
export function makeQualityChoicesFor(
  allTiers: QualityTierRow[],
  materials: MaterialRow[],
  /** offer q0 shop stock? The trade dialog does (buying at a kiosk is
   * how q0 enters); the Materials bulk-add does not — shop metal is
   * recorded on the Commodities shelf (023b). */
  opts: { shop: boolean } = { shop: true },
): (uuid: string, name: string) => number[] {
  const modern = versionHasSpecialTiers(allTiers);
  const specials = specialsByMaterial(allTiers, materials);
  const gradationByMaterial = new Map<string, number[]>();
  for (const t of allTiers) {
    if (t.kind !== 'gradation') continue;
    const list = gradationByMaterial.get(t.material_uuid) ?? [];
    list.push(t.quality_value);
    gradationByMaterial.set(t.material_uuid, list);
  }
  const rawByRefined = new Map(
    materials
      .filter((m) => m.refines_to_uuid !== null)
      .map((m) => [m.refines_to_uuid!, m.uuid]),
  );

  return (uuid, name) => {
    const uuids = [uuid, rawByRefined.get(uuid)].filter(
      (u): u is string => u !== undefined,
    );
    let ladder = uuids.flatMap((u) => gradationByMaterial.get(u) ?? []);
    if (ladder.length === 0) {
      const curated = curatedQualityTiers(name);
      if (curated) ladder = curated.map((t) => t.value);
    }
    if (ladder.length === 0) return []; // free 0–1000 entry
    ladder.sort((a, b) => b - a);
    if (!modern) return opts.shop ? [...ladder, SHOP_QUALITY] : ladder;
    const dismantle = uuids.some((u) => specials.get(u)?.dismantle);
    const shop = opts.shop && uuids.some((u) => specials.get(u)?.shop);
    const values = new Set(ladder);
    if (dismantle) values.add(DISMANTLE_QUALITY);
    if (shop) values.add(SHOP_QUALITY);
    return [...values].sort((a, b) => b - a);
  };
}
