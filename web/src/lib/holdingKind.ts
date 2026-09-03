/**
 * The holding-kind classifier (032): which storage shelf a holdings
 * row belongs to — material, stash, or commodity — in one place, for
 * the transfer box's kind switch and the History filter. It mirrors
 * the shelf aggregators (021 stash, 023 materials/commodities) with
 * one deliberate deviation, per user call 2026-09-02: shop-refined
 * metals at q0 are dual-shelf on the pages (023b, "sections are
 * views, not boxes") but classify as commodity ONLY here — a filter
 * position has to pick one.
 */
import { isCommodity } from '@/lib/commodities';
import { isShopRefined, rawForMap } from '@/lib/materialFamily';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import { uniqueItemByCommodity } from '@/lib/wishlistAllocation';
import type { ItemRow, MaterialRow } from '@/types/crafting';

export type HoldingKind = 'material' | 'stash' | 'commodity';

/** switch order = the storage tab order */
export const KINDS: readonly HoldingKind[] = ['material', 'stash', 'commodity'];

export const KIND_LABEL: Record<HoldingKind, string> = {
  material: 'materials',
  stash: 'stash',
  commodity: 'commodities',
};

export interface KindContext {
  materialsByUuid: Map<string, MaterialRow>;
  rawFor: Map<string, string>;
  /** gem ITEM uuid → its commodity MATERIAL uuid — gem rows classify
   * through the material side (they display under Materials, not Stash) */
  gemCommodityByItem: Map<string, string>;
}

export function buildKindContext(
  materials: Iterable<MaterialRow>,
  items: Iterable<ItemRow>,
): KindContext {
  const materialList = [...materials];
  const gemCommodityByItem = new Map<string, string>();
  for (const [commodityUuid, itemUuid] of uniqueItemByCommodity([...items])) {
    gemCommodityByItem.set(itemUuid, commodityUuid);
  }
  return {
    materialsByUuid: new Map(materialList.map((m) => [m.uuid, m])),
    rawFor: rawForMap(materialList),
    gemCommodityByItem,
  };
}

/** the buy-picker split for catalog materials (033): 'commodity' is
 * exactly the flat-shelf gate (isCommodity, always q0); everything
 * else — pipeline rows, gems, raw ores — reads 'material', keeping
 * quality a choice. Quality-independent, unlike holdingKindOf. */
export function materialKindOf(
  m: MaterialRow,
  rawFor: Map<string, string>,
): 'material' | 'commodity' {
  return isCommodity(m, rawFor) ? 'commodity' : 'material';
}

export function holdingKindOf(
  h: { material_uuid: string | null; item_uuid: string | null; quality: number | null },
  ctx: KindContext,
): HoldingKind {
  const materialUuid =
    h.material_uuid ??
    (h.item_uuid !== null ? (ctx.gemCommodityByItem.get(h.item_uuid) ?? null) : null);
  if (materialUuid === null) return 'stash';
  const m = ctx.materialsByUuid.get(materialUuid);
  if (!m) return 'material'; // catalog gap — the Materials shelf is the benign default
  if (isCommodity(m, ctx.rawFor)) return 'commodity';
  if (isShopRefined(m, ctx.rawFor) && h.quality === SHOP_QUALITY) return 'commodity';
  return 'material';
}
