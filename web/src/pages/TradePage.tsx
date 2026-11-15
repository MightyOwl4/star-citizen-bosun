/**
 * Trade (feature 008): pricing over holdings + the trade ledger.
 * Sub-tabs are router-based (/trade/market | /trade/log); the sell/buy
 * actions live at the tab row's right end.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Navigate, NavLink, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useCurrentBuild } from '@/lib/currentBuild';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
} from '@/lib/api/materials';
import { useTransits } from '@/lib/api/logistics';
import { useAllReservations, useHardClaims } from '@/lib/api/reservations';
import { useCommodityAverages, useMarketAverages, useMarketEstimates } from '@/lib/api/prices';
import { aggregateCommodities } from '@/lib/commodities';
import { buildPriceBook } from '@/lib/trade';
import { storageLocationsOf } from '@/lib/locationPicker';
import { TradeDialog } from './TradeDialog';
import { TradeLogView } from './TradeLogView';
import { TradeMarketView } from './TradeMarketView';
import styles from './TradePage.module.scss';

const TABS = ['market', 'log'] as const;
type Tab = (typeof TABS)[number];

export function TradePage() {
  const { tab: tabParam } = useParams();
  const { selected: version } = useGameVersion();
  const currentBuild = useCurrentBuild(version?.build);
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [] } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const { data: transits = [] } = useTransits();
  const { data: marketPrices = [] } = useMarketAverages();
  const { data: commodityPrices = [] } = useCommodityAverages();
  const { data: estimates = [] } = useMarketEstimates();
  // wishlist reservations: locked lines / free-stock view on the table
  // — plus the hard subset (pledges + org custody), which shouts
  const reserved = useAllReservations(versionId);
  const hard = useHardClaims(versionId);
  const boxes = useHoldingBoxes().data;

  const [dialog, setDialog] = useState<'sell' | 'buy' | null>(null);

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const storageLocations = useMemo(
    () => storageLocationsOf(locations),
    [locations],
  );
  const commodityByItem = useMemo(
    () =>
      new Map(
        items.filter((i) => i.commodity_uuid).map((i) => [i.uuid, i.commodity_uuid!]),
      ),
    [items],
  );
  const book = useMemo(
    () => buildPriceBook(marketPrices, commodityPrices, estimates),
    [marketPrices, commodityPrices, estimates],
  );
  // the buy picker offers the same curated universe as the Materials
  // table / bulk-add — one row per manageable form, no raw/refined
  // display-name doubles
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

  if (!TABS.includes(tabParam as Tab)) {
    return <Navigate to="/trade/market" replace />;
  }
  const tab = tabParam as Tab;

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  const pricesSynced = marketPrices.length > 0 || commodityPrices.length > 0;

  return (
    <div className={styles.page}>
      <nav className={styles.tabs}>
        <TradeTab to="/trade/market" label="Market" />
        <TradeTab to="/trade/log" label="Log" />
        <span className={styles.tabAction}>
          <button className={styles.sellBtn} onClick={() => setDialog('sell')}>
            Sell…
          </button>
          <button className={styles.buyBtn} onClick={() => setDialog('buy')}>
            Buy…
          </button>
        </span>
      </nav>

      {!pricesSynced && (
        <p className={styles.hint}>
          No price data synced yet — the UEX price sync hasn&rsquo;t run.
          Assessment shows quantities only until it does.
        </p>
      )}

      {tab === 'market' && (
        <TradeMarketView
          holdings={holdings}
          materials={materials}
          items={items}
          allTiers={allTiers}
          reserved={reserved}
          hard={hard}
          boxes={boxes}
          commodityByItem={commodityByItem}
          book={book}
        />
      )}
      {tab === 'log' && (
        <TradeLogView
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          locationsByUuid={locationsByUuid}
        />
      )}

      {dialog !== null && (
        <TradeDialog
          initialMode={dialog}
          holdings={holdings}
          transits={transits}
          storageLocations={storageLocations}
          locationsByUuid={locationsByUuid}
          materials={materials}
          resources={resources}
          commodityMaterials={commodityMaterials}
          pieceUuids={pieceUuids}
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          commodityByItem={commodityByItem}
          allTiers={allTiers}
          book={book}
          recordedBuild={currentBuild}
          boxes={boxes}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function TradeTab({ to, label }: { to: string; label: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
      data-label={typeof label === 'string' ? label : undefined}
    >
      {label}
    </NavLink>
  );
}
