/**
 * The live-lens reconciler (021, 00065): "live" share links can't be
 * computed server-side — the exposure engine is TS by architecture —
 * so the OWNER'S CLIENT keeps them fresh, exactly the pattern 022's
 * org contributions will use.
 *
 * There is no polling. A live payload can only change through two
 * doorways the app already stands on: a holdings/wishlist mutation
 * (every one funnels through holdingsChanged(), the seam built for
 * this) and a lens save — both invalidate the queries below, the
 * refetch lands, the drift memo recomputes against FRESH data, and
 * only a real difference is pushed (debounced so transient states
 * settle). Pushing directly at the mutation site would read the
 * stale cache; reacting to the refetch is the same hook-up, done
 * safely. The outer component is a cheap gate: a session without a
 * live link mounts none of the heavy queries at all.
 */
import { useEffect, useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useCurrentBuild } from '@/lib/currentBuild';
import { toRuleSpecs, useLenses } from '@/lib/api/lenses';
import {
  rowsPayload,
  useLensShares,
  useUpdateLensShare,
  type LensShareRow,
  type SharedLensPayload,
} from '@/lib/api/lensShare';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useHoldings } from '@/lib/api/materials';
import { useAllReservations } from '@/lib/api/reservations';
import { categoryMap, freeStock, lensExposure, materialsLensStock } from '@/lib/lensExposure';

export function LensShareSync() {
  const { data: shares } = useLensShares();
  const live = (shares ?? []).filter((s) => s.live && s.consumed_at === null);
  if (live.length === 0) return null;
  return <LiveShareSync shares={live} />;
}

function LiveShareSync({ shares }: { shares: LensShareRow[] }) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: lensData } = useLenses();
  const { data: holdings } = useHoldings();
  const { data: materials } = useMaterials(versionId);
  const { data: items } = useItems(versionId);
  const reserved = useAllReservations(versionId);
  const boxes = useHoldingBoxes().data;
  const update = useUpdateLensShare();

  // which live links have drifted from what their lens exposes now
  const drifted = useMemo<Array<{ id: number; payload: SharedLensPayload }> | null>(() => {
    if (!lensData || !holdings || !materials || !items) return null;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const stock = materialsLensStock(freeStock(holdings, reserved, boxes), materials, itemCommodity);
    return shares.flatMap((s) => {
      const specs = toRuleSpecs(lensData.rules, s.lens_id);
      const payload = rowsPayload(
        lensExposure(specs, stock, itemCommodity, categoryMap(materials)).exposed,
      );
      // field-by-field, never JSON.stringify: the stored side round-trips
      // through jsonb, which reorders object keys (shipped as a PATCH
      // every 2s per live link until 0.8.2)
      const stored = s.payload?.rows ?? [];
      const sameRows =
        payload.rows.length === stored.length &&
        payload.rows.every((r, i) => {
          const o = stored[i];
          return (
            r.subject_uuid === o.subject_uuid &&
            r.quality === o.quality &&
            r.quantity === o.quantity &&
            r.unit === o.unit
          );
        });
      // a patch roll must reach the link even when the rows survive it
      const samePatch = (s.recorded_build ?? '') === (currentBuild || '');
      return sameRows && samePatch ? [] : [{ id: s.id, payload }];
    });
  }, [lensData, shares, holdings, materials, items, reserved, currentBuild]);

  useEffect(() => {
    // never retry a rejected PATCH on a timer (038 H3): the next real
    // change re-arms the effect through a new `drifted`
    if (!drifted || drifted.length === 0 || update.isPending || update.isError) return;
    const timer = window.setTimeout(() => {
      for (const d of drifted) {
        update.mutate({
          id: d.id,
          patch: {
            payload: d.payload,
            snapshot_at: new Date().toISOString(),
            game_version_id: versionId,
            recorded_build: currentBuild || null,
          },
        });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
    // the mutation's invalidation refetches the shares, the next pass
    // sees no drift, and the loop rests
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drifted, versionId, currentBuild]);

  return null;
}
