/**
 * What you hold of one crafting slot's material, per exact quality
 * (067): the blueprint page marks a quality pill when stock of that
 * quality exists, and says how far it goes — held, and free once the
 * wishlist and the other claims are taken out. Pure.
 *
 * Quality is exact (never pooled): a pill at q874 counts rows at 874
 * and nothing near it. Boxes play no part here — a craft takes what it
 * needs out of a box, so free is quantity minus claims.
 */
import { round3 } from '@/lib/quantity';

export interface QualityStock {
  held: number;
  free: number;
}

interface StockRow {
  id: number;
  material_uuid: string | null;
  item_uuid: string | null;
  quality: number | null;
  quantity: number | string;
}

/** stock of the given subjects (a material; or a gem's item and its
 *  commodity, which are the same stone in two shapes) by quality */
export function stockByQuality(
  holdings: readonly StockRow[],
  claims: ReadonlyMap<number, number>,
  subjects: ReadonlySet<string>,
): Map<number, QualityStock> {
  const out = new Map<number, QualityStock>();
  if (subjects.size === 0) return out;
  for (const h of holdings) {
    if (h.quality === null) continue;
    if (!subjects.has(h.material_uuid ?? '') && !subjects.has(h.item_uuid ?? '')) continue;
    const quantity = Number(h.quantity);
    if (!(quantity > 0)) continue;
    const locked = Math.min(Math.max(0, claims.get(h.id) ?? 0), quantity);
    const at = out.get(h.quality) ?? { held: 0, free: 0 };
    at.held = round3(at.held + quantity);
    at.free = round3(at.free + quantity - locked);
    out.set(h.quality, at);
  }
  return out;
}

/** how many items an amount covers at `perItem` each */
export function itemsCovered(amount: number, perItem: number): number {
  if (!(perItem > 0)) return 0;
  return Math.floor(amount / perItem + 1e-9);
}

const amountText = (n: number, unit: 'scu' | 'count') =>
  unit === 'scu' ? `${round3(n)} SCU` : `${round3(n)} ${round3(n) === 1 ? 'unit' : 'units'}`;
const itemsText = (n: number) => (n === 1 ? '1 item' : `${n} items`);

/** the pill's tooltip: both figures, each with how many items it
 *  covers — of this slot alone */
export function stockNote(stock: QualityStock, perItem: number, unit: 'scu' | 'count'): string {
  const held = `Held: ${amountText(stock.held, unit)}, enough for ${itemsText(itemsCovered(stock.held, perItem))}.`;
  if (stock.free >= stock.held) {
    return `${held} All of it is free. Counts this slot only.`;
  }
  const reserved = round3(stock.held - stock.free);
  return (
    `${held} Free: ${amountText(stock.free, unit)}, enough for ${itemsText(itemsCovered(stock.free, perItem))}` +
    ` — ${amountText(reserved, unit)} is reserved by your wishlist or a pledge. Counts this slot only.`
  );
}
