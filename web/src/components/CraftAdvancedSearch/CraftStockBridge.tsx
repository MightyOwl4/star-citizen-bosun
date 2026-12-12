/**
 * Renderless (053): loads a stock source and hands it up. It exists so
 * the Crafting library — a public page — mounts the signed-in holdings
 * hooks only when a stock source is actually selected.
 */
import { useEffect } from 'react';
import { useCraftStock, type CraftSource } from '@/lib/api/craftStock';
import { lensesOfKind, useLenses } from '@/lib/api/lenses';
import type { CraftStock } from '@/lib/craftUses';

export function CraftStockBridge({
  source,
  versionId,
  onStock,
}: {
  source: CraftSource;
  versionId: number | null;
  onStock: (stock: CraftStock | null) => void;
}) {
  const { stock, ready } = useCraftStock(source, versionId);
  useEffect(() => {
    onStock(ready ? stock : null);
  }, [stock, ready, onStock]);
  useEffect(() => () => onStock(null), [onStock]);
  return null;
}

/** Renderless: the user's Materials lenses, for the source select. */
export function CraftLensesBridge({
  onLenses,
}: {
  onLenses: (lenses: Array<{ id: number; name: string }>) => void;
}) {
  const { data } = useLenses();
  useEffect(() => {
    onLenses(lensesOfKind(data?.lenses, 'materials').map((l) => ({ id: l.id, name: l.name })));
  }, [data, onLenses]);
  return null;
}
