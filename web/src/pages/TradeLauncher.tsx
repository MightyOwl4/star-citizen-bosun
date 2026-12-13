/**
 * The shelf Trade button (033): a self-contained launcher — it
 * gathers everything the trade dialog needs by itself, so the storage
 * pages carry a one-liner instead of a dozen props. Opens the dialog
 * on the Buy-or-Sell chooser with the shelf's kind preselected.
 */
import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useTransits } from '@/lib/api/logistics';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
} from '@/lib/api/materials';
import { useCommodityAverages, useMarketAverages, useMarketEstimates } from '@/lib/api/prices';
import { aggregateCommodities } from '@/lib/commodities';
import { useCurrentBuild } from '@/lib/currentBuild';
import type { HoldingKind } from '@/lib/holdingKind';
import { storageLocationsOf } from '@/lib/locationPicker';
import { buildPriceBook } from '@/lib/trade';
import { TradeDialog } from './TradeDialog';
import styles from './TradeLauncher.module.scss';

/**
 * Everything the trade dialog needs, gathered in one place — for the
 * shelf button here and for a pending action's dialog (058).
 */
export function useTradeDialogData() {
  const { selected: version } = useGameVersion();
  const currentBuild = useCurrentBuild(version?.build);
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isSuccess: holdingsLoaded } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const { data: transits = [] } = useTransits();
  const boxes = useHoldingBoxes().data;
  const { data: marketPrices = [] } = useMarketAverages();
  const { data: commodityPrices = [] } = useCommodityAverages();
  const { data: estimates = [] } = useMarketEstimates();

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const storageLocations = useMemo(() => storageLocationsOf(locations), [locations]);
  const commodityByItem = useMemo(
    () => new Map(items.filter((i) => i.commodity_uuid).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  const book = useMemo(
    () => buildPriceBook(marketPrices, commodityPrices, estimates),
    [marketPrices, commodityPrices, estimates],
  );
  // the same curated pools TradePage assembles
  const resources = useMemo(
    () => aggregateCraftingMaterials(holdings, materials, items, allTiers).map((r) => r.material),
    [holdings, materials, items, allTiers],
  );
  const commodityRows = useMemo(
    () => aggregateCommodities(holdings, materials),
    [holdings, materials],
  );
  const commodityMaterials = useMemo(() => commodityRows.map((r) => r.material), [commodityRows]);
  const pieceUuids = useMemo(
    () => new Set(commodityRows.filter((r) => r.unit === 'count').map((r) => r.material.uuid)),
    [commodityRows],
  );

  return {
    holdings,
    transits,
    storageLocations,
    locationsByUuid,
    materials,
    resources,
    commodityMaterials,
    pieceUuids,
    materialsByUuid,
    itemsByUuid,
    commodityByItem,
    allTiers,
    book,
    recordedBuild: currentBuild,
    boxes,
    /** the stock has arrived (a pending action seeds its form from it once) */
    holdingsLoaded,
  };
}

export function TradeLauncher({ initialKind }: { initialKind: HoldingKind }) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { holdingsLoaded: _loaded, ...data } = useTradeDialogData();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className={styles.tradeBtn}
        title="record a buy or a sell"
        onClick={() => setOpen(true)}
      >
        Trade
      </button>
      {open && (
        <TradeDialog
          initialMode={null}
          initialKind={initialKind}
          {...data}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
