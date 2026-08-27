/**
 * Commodities (023): the flat sell-or-hold goods — every catalog
 * material with no quality ladder, no refine link, and no crafting
 * use. The exact complement of the Materials shelf via the shared
 * family gate, minus the source's junk records. Holdings for these
 * are written at q0 (018's shop quality), but aggregation ignores
 * quality entirely — a stray non-q0 row still counts.
 *
 * 023b: shop-refined metals (Aluminum, Titanium…) sit on BOTH shelves
 * — sections are views, not boxes. Here only their q0 shop stock
 * counts; Materials carries the graded rest.
 */
import unitsVocab from '../../../shared/vocab/commodity-units.json';
import { baseMaterialName, displayMaterialName } from '@/lib/elementCodes';
import { craftingFamilyFor, isShopRefined, rawForMap } from '@/lib/materialFamily';
import { round2 } from '@/lib/quantity';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import type { MaterialRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

/** Source-side placeholder taxonomies that ride the catalog but are
 * not holdable goods ("Heat", "Power:", "Life Support"). */
const PLACEHOLDER_CATEGORIES = new Set([
  'HeatPlaceholder',
  'PowerPlaceholder',
  'LifeSupportPlaceholder',
]);

export function isCommodity(m: MaterialRow, rawFor: Map<string, string>): boolean {
  return (
    // not a Materials-view row (mineral pipeline or harvestable gem)
    craftingFamilyFor(m, rawFor) === null &&
    // no refine link in EITHER direction — a converting material is
    // pipeline, not flat stock (salvage chain, future links)
    m.refines_to_uuid === null &&
    !rawFor.has(m.uuid) &&
    // kind 'refined' additionally encodes blueprint-consumed
    // (normalize.ts) — crafting inputs stay off this shelf
    m.kind !== 'refined' &&
    // the source ships blank-named junk per category (" (Organic)")
    baseMaterialName(m.name) !== '' &&
    !PLACEHOLDER_CATEGORIES.has(m.category ?? '')
  );
}

/** Curated piece-counted commodities the wiki's harvest flag misses
 * (shared/vocab/commodity-units.json) — Ranta Dung and friends. */
const CURATED_PIECES: string[] = unitsVocab.pieces;

/**
 * Pieces vs SCU: hand-gathered goods stack as units in-game (the
 * wiki's has_harvestables flag), plus the curated gaps; everything
 * else is SCU cargo. The holdings row keeps the schema's nominal 'scu'
 * label either way — quantity means pieces here, the gem precedent.
 */
export function commodityUnit(m: MaterialRow): 'scu' | 'count' {
  return m.has_harvestables || CURATED_PIECES.includes(baseMaterialName(m.name))
    ? 'count'
    : 'scu';
}

export interface CommodityLocationCell {
  locationUuid: string;
  quantity: number;
}

export interface CommodityEntry {
  holdingId: number;
  locationUuid: string;
  quality: number | null;
  quantity: number;
}

export interface CommodityStockRow {
  material: MaterialRow;
  unit: 'scu' | 'count';
  /** 'all': a flat commodity, every quality counts. 'shop': a refined
   * metal shared with Materials — only its q0 shop stock lives here. */
  scope: 'all' | 'shop';
  /** qty DESC — each row orders its own locations */
  perLocation: CommodityLocationCell[];
  total: number;
  /** the holdings behind the row (030: per-line edit/delete) */
  entries: CommodityEntry[];
}

/**
 * One row per catalog commodity — held or not (the full-catalog table
 * with the meaningful-rows toggle, mirroring Materials). Unit per
 * row — SCU cargo or hand-gathered pieces (commodityUnit).
 */
export function aggregateCommodities(
  holdings: HoldingRow[],
  materials: MaterialRow[],
): CommodityStockRow[] {
  const rawFor = rawForMap(materials);
  const rows = new Map<string, CommodityStockRow>();
  for (const m of materials) {
    if (isCommodity(m, rawFor)) {
      rows.set(m.uuid, { material: m, unit: commodityUnit(m), scope: 'all', perLocation: [], total: 0, entries: [] });
    } else if (isShopRefined(m, rawFor)) {
      rows.set(m.uuid, { material: m, unit: 'scu', scope: 'shop', perLocation: [], total: 0, entries: [] });
    }
  }

  const sums = new Map<string, Map<string, number>>(); // material → location → qty
  for (const h of holdings) {
    if (h.material_uuid === null) continue;
    const row = rows.get(h.material_uuid);
    if (!row) continue;
    if (row.scope === 'shop' && h.quality !== SHOP_QUALITY) continue;
    row.entries.push({ holdingId: h.id, locationUuid: h.location_uuid, quality: h.quality, quantity: Number(h.quantity) });
    const perLoc = sums.get(h.material_uuid) ?? new Map<string, number>();
    perLoc.set(
      h.location_uuid,
      round2((perLoc.get(h.location_uuid) ?? 0) + Number(h.quantity)),
    );
    sums.set(h.material_uuid, perLoc);
  }

  for (const [uuid, perLoc] of sums) {
    const row = rows.get(uuid)!;
    row.perLocation = [...perLoc.entries()]
      .map(([locationUuid, quantity]) => ({ locationUuid, quantity }))
      .sort((a, b) => b.quantity - a.quantity);
    row.total = round2(row.perLocation.reduce((acc, c) => acc + c.quantity, 0));
  }

  return [...rows.values()].sort((a, b) =>
    displayMaterialName(a.material.name).localeCompare(displayMaterialName(b.material.name)),
  );
}

/** Location cells shown inline per row before folding into the
 * "and X scu at Y other locations" tail. */
export const LOCATION_CELL_CAP = 5;

export interface LocationCellSplit {
  shown: CommodityLocationCell[];
  restQty: number;
  restCount: number;
}

export function splitLocationCells(
  perLocation: CommodityLocationCell[],
  cap: number = LOCATION_CELL_CAP,
): LocationCellSplit {
  if (perLocation.length <= cap) {
    return { shown: perLocation, restQty: 0, restCount: 0 };
  }
  const rest = perLocation.slice(cap);
  return {
    shown: perLocation.slice(0, cap),
    restQty: round2(rest.reduce((acc, c) => acc + c.quantity, 0)),
    restCount: rest.length,
  };
}
