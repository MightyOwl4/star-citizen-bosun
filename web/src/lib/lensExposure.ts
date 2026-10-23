/**
 * Lens exposure (021, pure): a lens is a pure outbound filter over the
 * player's FREE stock (holdings minus wishlist reservations — the
 * wishlist always claims first). Lenses never interact: each is an
 * independent window onto the same shelf, so "why is this visible"
 * is always answerable by reading ONE lens's rules top to bottom.
 *
 * Model: reserve rules ALWAYS run first — each withholds matching
 * stock best-quality-first within its window, up to its quantity
 * (uncapped = everything it matches). Then include/exclude rules run
 * in position order and the FIRST rule matching a stock row decides
 * it: include exposes (best quality first, up to the rule's cap — a
 * cap-exhausted remainder stays private), exclude hides. A row no
 * rule matches stays private: a new lens exposes NOTHING until it
 * gets an include.
 */
import { craftingFamilyFor, isShopRefined, rawForMap } from '@/lib/materialFamily';
import { tierIndexFor } from '@/lib/quality';
import { round2 } from '@/lib/quantity';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import type { WtsRow } from '@/lib/wts';
import type { MaterialRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

export interface LensRuleSpec {
  kind: 'include' | 'exclude' | 'reserve';
  /** material-or-item; null = everything */
  subjectUuid: string | null;
  qualityMin: number | null;
  qualityMax: number | null;
  /** include: exposure cap · reserve: withheld qty · null = uncapped */
  maxQuantity: number | null;
}

export interface FreeStockRow {
  holdingId: number;
  /** the holding's natural subject: material_uuid ?? item_uuid */
  subjectUuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface ExposureLine {
  subjectUuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface LensExposure {
  /** what the lens shows, aggregated across locations */
  exposed: ExposureLine[];
  /** what its reserve rules held back (for the preview) */
  withheld: ExposureLine[];
}

/** Holdings → free stock: wishlist reservations come off first, rows
 * with nothing left drop out. Locations survive into nothing — a
 * lens aggregates them away by design (privacy + row count). */
export function freeStock(
  holdings: HoldingRow[],
  reserved: Map<number, number>,
): FreeStockRow[] {
  return holdings.flatMap((h) => {
    const left = round2(Number(h.quantity) - (reserved.get(h.id) ?? 0));
    if (left <= 0) return [];
    return [
      {
        holdingId: h.id,
        subjectUuid: h.material_uuid ?? h.item_uuid!,
        quality: h.quality,
        quantity: left,
        unit: h.unit,
      },
    ];
  });
}

/**
 * A MATERIALS lens (00063 kinds) sees only the crafting shelf — the
 * same gates the Materials tab applies: crafting-family materials
 * (gem items ride in via the item↔commodity bridge), minus q0 shop
 * stock of shop-refined metals (that's Commodities' row, 023b).
 * Crafted items, plain commodities and everything else never reach a
 * materials lens's rules — other shelves get their own lens kinds.
 */
export function materialsLensStock(
  stock: FreeStockRow[],
  materials: MaterialRow[],
  itemCommodity: Map<string, string>,
): FreeStockRow[] {
  const rawFor = rawForMap(materials);
  const byUuid = new Map(materials.map((m) => [m.uuid, m]));
  return stock.filter((row) => {
    const material = byUuid.get(itemCommodity.get(row.subjectUuid) ?? row.subjectUuid);
    if (!material || craftingFamilyFor(material, rawFor) === null) return false;
    return !(row.quality === SHOP_QUALITY && isShopRefined(material, rawFor));
  });
}

/** a windowed rule never matches unspecified quality; an open rule
 * matches everything (the MaterialsPage filter convention) */
function inWindow(r: LensRuleSpec, quality: number | null): boolean {
  if (r.qualityMin === null && r.qualityMax === null) return true;
  if (quality === null) return false;
  if (r.qualityMin !== null && quality < r.qualityMin) return false;
  if (r.qualityMax !== null && quality > r.qualityMax) return false;
  return true;
}

/**
 * One lens, one answer. `itemCommodity` (gem item uuid → commodity
 * material uuid) bridges the two spellings a subject can wear — a
 * rule naming the commodity matches gem-item holdings and vice versa,
 * the same join aggregateCraftingMaterials makes.
 */
export function lensExposure(
  /** the lens's rules in position order (top to bottom, as read) */
  rules: LensRuleSpec[],
  stock: FreeStockRow[],
  itemCommodity: Map<string, string>,
): LensExposure {
  const canon = (u: string) => itemCommodity.get(u) ?? u;
  const matches = (r: LensRuleSpec, row: FreeStockRow) =>
    (r.subjectUuid === null || canon(r.subjectUuid) === canon(row.subjectUuid)) &&
    inWindow(r, row.quality);

  // deterministic working order: subject, best quality first (nulls
  // last), then holding id — caps and reserves drain in this order
  const rows = stock
    .map((s) => ({ ...s, left: s.quantity, decided: false }))
    .sort(
      (a, b) =>
        canon(a.subjectUuid).localeCompare(canon(b.subjectUuid)) ||
        (b.quality ?? -1) - (a.quality ?? -1) ||
        a.holdingId - b.holdingId,
    );

  const withheld = new Map<string, ExposureLine>();
  const exposed = new Map<string, ExposureLine>();
  const add = (into: Map<string, ExposureLine>, row: FreeStockRow, qty: number) => {
    const key = `${row.subjectUuid}:${row.quality ?? 'x'}:${row.unit}`;
    const line = into.get(key) ?? {
      subjectUuid: row.subjectUuid,
      quality: row.quality,
      quantity: 0,
      unit: row.unit,
    };
    line.quantity += qty;
    into.set(key, line);
  };

  // reserves first, in their own document order
  for (const r of rules) {
    if (r.kind !== 'reserve') continue;
    let want = r.maxQuantity ?? Infinity;
    for (const row of rows) {
      if (want <= 0) break;
      if (row.left <= 0 || !matches(r, row)) continue;
      const take = Math.min(row.left, want);
      row.left = round2(row.left - take);
      want -= take;
      add(withheld, row, take);
    }
  }

  // then include/exclude: first match decides the row
  for (const r of rules) {
    if (r.kind === 'reserve') continue;
    let cap = r.maxQuantity ?? Infinity;
    for (const row of rows) {
      if (row.decided || row.left <= 0 || !matches(r, row)) continue;
      row.decided = true;
      if (r.kind === 'exclude') continue;
      const take = Math.min(row.left, cap);
      if (take <= 0) continue;
      cap -= take;
      add(exposed, row, take);
    }
  }

  const finish = (m: Map<string, ExposureLine>): ExposureLine[] =>
    [...m.values()]
      .map((l) => ({ ...l, quantity: round2(l.quantity) }))
      .filter((l) => l.quantity > 0);
  return { exposed: finish(exposed), withheld: finish(withheld) };
}

/** exposure lines → the WTS composer's rows (lens-scoped sell post);
 * unspecified-quality lines stay out, as buildWtsText demands */
export function exposureToWtsRows(
  lines: ExposureLine[],
  nameOf: (uuid: string) => string,
): WtsRow[] {
  type Cell = { quantity: number; qualityValue: number | null };
  const rows = new Map<string, { name: string; unit: 'scu' | 'count'; perTier: Array<Cell | null> }>();
  for (const l of lines) {
    if (l.quality === null) continue;
    const idx = tierIndexFor(l.quality);
    if (idx === -1) continue;
    const row = rows.get(l.subjectUuid) ?? {
      name: nameOf(l.subjectUuid),
      unit: l.unit,
      perTier: Array.from({ length: 8 }, (): Cell | null => null),
    };
    const cell = row.perTier[idx] ?? { quantity: 0, qualityValue: l.quality };
    cell.quantity += l.quantity;
    row.perTier[idx] = cell;
    rows.set(l.subjectUuid, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}
