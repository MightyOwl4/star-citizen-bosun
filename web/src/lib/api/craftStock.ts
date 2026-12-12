/**
 * Stock sources for the Crafting advanced search (053): what "my
 * stock" means when the search starts from what I hold.
 *
 * - mine: my Materials, FREE stock only — the same composition every
 *   lens starts from (043: wishlist reservations and box locks come
 *   off first), scoped to the crafting shelf.
 * - lens: what one Materials lens exposes.
 *
 * Signed-in only: the holdings hooks have no visitor mode, so callers
 * mount this behind the session (see CraftStockBridge).
 */
import { useMemo } from 'react';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { toRuleSpecs, useLenses, useLensExposure } from '@/lib/api/lenses';
import { useHoldings } from '@/lib/api/materials';
import { useAllReservations } from '@/lib/api/reservations';
import { itemCommodityMap, type CraftStock } from '@/lib/craftUses';
import { freeStock, materialsLensStock } from '@/lib/lensExposure';

export type CraftSource = { kind: 'mine' } | { kind: 'lens'; lensId: number };

/** rows → per canonical subject, quantity by quality */
export function toCraftStock(
  rows: ReadonlyArray<{ subjectUuid: string; quality: number | null; quantity: number }>,
  itemCommodity: ReadonlyMap<string, string>,
): CraftStock {
  const out = new Map<string, Array<{ quality: number | null; quantity: number }>>();
  for (const r of rows) {
    if (r.quantity <= 0) continue;
    const uuid = itemCommodity.get(r.subjectUuid) ?? r.subjectUuid;
    const list = out.get(uuid) ?? [];
    list.push({ quality: r.quality, quantity: Number(r.quantity) });
    out.set(uuid, list);
  }
  return out;
}

export function useCraftStock(
  source: CraftSource,
  versionId: number | null,
): { stock: CraftStock; ready: boolean } {
  const { data: holdings, isSuccess: holdingsReady } = useHoldings();
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const reserved = useAllReservations(versionId);
  const boxes = useHoldingBoxes().data;
  const { data: lensData } = useLenses();

  const lensId = source.kind === 'lens' ? source.lensId : null;
  const specs = useMemo(
    () => (lensData && lensId !== null ? toRuleSpecs(lensData.rules, lensId) : null),
    [lensData, lensId],
  );
  const exposure = useLensExposure(specs, versionId);

  const stock = useMemo(() => {
    const itemCommodity = itemCommodityMap(items);
    if (lensId !== null) return toCraftStock(exposure.exposed, itemCommodity);
    return toCraftStock(
      materialsLensStock(freeStock(holdings ?? [], reserved, boxes), materials, itemCommodity),
      itemCommodity,
    );
  }, [lensId, exposure, holdings, reserved, boxes, materials, items]);

  return { stock, ready: holdingsReady && (lensId === null || lensData !== undefined) };
}
