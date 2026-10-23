/**
 * The live-lens reconciler (021, 00065): "live" share links can't be
 * computed server-side — the exposure engine is TS by architecture —
 * so the OWNER'S CLIENT keeps them fresh, exactly the pattern 022's
 * org contributions will use. Mounted once for a signed-in session,
 * it recomputes every live link's exposure from the same cached
 * queries the app already runs, and pushes only on real drift
 * (deterministic rows, fingerprint-compared), debounced so transient
 * refetch states settle before anything is written. Snapshot links
 * are never touched.
 */
import { useEffect, useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { toRuleSpecs, useLenses } from '@/lib/api/lenses';
import {
  rowsPayload,
  useLensShares,
  useUpdateLensShare,
  type SharedLensPayload,
} from '@/lib/api/lensShare';
import { useHoldings } from '@/lib/api/materials';
import { useWishlistReservations } from '@/lib/api/reservations';
import { freeStock, lensExposure, materialsLensStock } from '@/lib/lensExposure';

export function LensShareSync() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: lensData } = useLenses();
  const { data: shares } = useLensShares();
  const { data: holdings } = useHoldings();
  const { data: materials } = useMaterials(versionId);
  const { data: items } = useItems(versionId);
  const reserved = useWishlistReservations(versionId);
  const update = useUpdateLensShare();

  // which live links have drifted from what their lens exposes now
  const drifted = useMemo<Array<{ id: number; payload: SharedLensPayload }> | null>(() => {
    if (!lensData || !shares || !holdings || !materials || !items) return null;
    const live = shares.filter((s) => s.live && s.consumed_at === null);
    if (live.length === 0) return [];
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const stock = materialsLensStock(freeStock(holdings, reserved), materials, itemCommodity);
    return live.flatMap((s) => {
      const specs = toRuleSpecs(lensData.rules, s.lens_id);
      const payload = rowsPayload(lensExposure(specs, stock, itemCommodity).exposed);
      const stored = JSON.stringify(s.payload?.rows ?? []);
      return JSON.stringify(payload.rows) === stored ? [] : [{ id: s.id, payload }];
    });
  }, [lensData, shares, holdings, materials, items, reserved]);

  useEffect(() => {
    if (!drifted || drifted.length === 0 || update.isPending) return;
    const timer = window.setTimeout(() => {
      for (const d of drifted) {
        update.mutate({
          id: d.id,
          patch: {
            payload: d.payload,
            snapshot_at: new Date().toISOString(),
            game_version_id: versionId,
          },
        });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
    // the mutation's invalidation refetches the shares, the next pass
    // sees no drift, and the loop rests
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drifted, versionId]);

  return null;
}
