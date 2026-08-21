/**
 * The crafting-family gate (023): decides which catalog materials the
 * Materials view manages — extracted from aggregateCraftingMaterials
 * so Commodities can be its exact complement. One gate, two shelves:
 * a material is EITHER a crafting material (mineral/hand) OR a
 * commodity candidate (null), never both, never neither by accident.
 */
import type { MaterialRow } from '@/types/crafting';

/** raw ore uuid per refined output — the tier-constant tables are keyed
 * by the RAW ore (deposit data), while rows are the refined forms. */
export function rawForMap(materials: MaterialRow[]): Map<string, string> {
  const rawFor = new Map<string, string>();
  for (const m of materials) {
    if (m.refines_to_uuid) rawFor.set(m.refines_to_uuid, m.uuid);
  }
  return rawFor;
}

/** Refinery-byproduct pseudo-commodities carrying the (Mineral) suffix
 * upstream. Vetoed from the CRAFTING shelf (user call) — since 023 they
 * fall through to Commodities, their right shelf as sellable cargo. */
const EXCLUDED = ['Inert Materials', 'Mixed Mining'];

/**
 * 'mineral' = refined pipeline row (the inventory manages REFINED
 * output; bagged raw ore is inaccessible). Orphan raw ores whose
 * refined counterpart is missing upstream (Jaclium, Saldynium) stand
 * in as themselves until the catalog links them. 'hand' = harvestable
 * gems: Minerals that neither refine nor are refine-targets.
 * null = not a crafting material at all.
 */
export function craftingFamilyFor(
  material: MaterialRow,
  rawFor: Map<string, string>,
): 'mineral' | 'hand' | null {
  if (EXCLUDED.some((x) => material.name.startsWith(x))) return null;
  const isMineral =
    (rawFor.has(material.uuid) &&
      // refine-targets outside the mineral families (e.g. salvage →
      // Construction Materials (ProcessedGoods)) are not minerals
      ['Metal', 'Mineral', 'Nonmetal'].includes(material.category ?? '')) ||
    (material.kind === 'raw_resource' &&
      material.refines_to_uuid === null &&
      (material.category === 'Ore' || material.category === 'Raw_Minerals'));
  if (isMineral) return 'mineral';
  const isHarvest =
    material.category === 'Mineral' &&
    material.refines_to_uuid === null &&
    !rawFor.has(material.uuid);
  return isHarvest ? 'hand' : null;
}

/**
 * Shop-refined materials (023b): the refined side of the ore pipeline
 * — Aluminum, Titanium, Copper… — which shops also sell as flat q0
 * stock. Members of BOTH shelves: Materials shows their graded
 * (non-q0) holdings, Commodities their q0 shop stock. Ores and hand
 * gems are Materials-only. (Every catalog material carries a synced
 * shop tier row, so the tier table cannot define this set.)
 */
export function isShopRefined(m: MaterialRow, rawFor: Map<string, string>): boolean {
  return craftingFamilyFor(m, rawFor) === 'mineral' && rawFor.has(m.uuid);
}
