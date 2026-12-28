/**
 * Trade (feature 008): pricing over holdings + the trade ledger.
 * Sub-tabs are router-based (/trade/market | /trade/log); the sell/buy
 * actions live at the tab row's right end.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, NavLink, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { ApertureIcon } from '@/components/Icons/Icons';
import { UexMark } from '@/components/UexMark/UexMark';
import { UexMonitorBadge } from '@/app/UexMonitorNotifier';
import { useLensFeedWanted } from '@/app/useUexWanted';
import {
  forcePushMemoKey,
  pushFeed,
  statusText,
  useForcePushMemo,
  useListingsCheck,
  useUexAccount,
  useUexFeeds,
  useUexItemIds,
  writeWanted,
  type ForcePushMemo,
} from '@/lib/api/uex';
import { currentUserId } from '@/lib/session';
import { tierIndexFor } from '@/lib/quality';
import { feedsByCell } from '@/lib/uex';
import { useCurrentBuild } from '@/lib/currentBuild';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import { lensesOfKind, toRuleSpecs, useLenses, useLensExposure } from '@/lib/api/lenses';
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
import type { HoldingRow } from '@/types/materials';
import { TradeDialog } from './TradeDialog';
import { TradeLogView } from './TradeLogView';
import { TradeMarketView } from './TradeMarketView';
import { UexFeedsDialog } from './UexFeedsDialog';
import { UexMonitorView, type WatchGood } from './UexMonitorView';
import styles from './TradePage.module.scss';

const TABS = ['market', 'log', 'monitor'] as const;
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

  // ---- lenses (021 / 045 v2): evaluate the stock THROUGH a lens — the
  // Materials page's filter, here for the market grid: what a lens
  // exposes, free stock already, locations aggregated away
  const [activeLensId, setActiveLensId] = useState<number | null>(null);
  const { data: lensData } = useLenses();
  const prefs = usePreferences();
  // 050: the market grid is the materials shelf — its lenses only
  const shelfLenses = useMemo(() => lensesOfKind(lensData?.lenses, 'materials'), [lensData]);
  const activeLens = shelfLenses.find((l) => l.id === activeLensId) ?? null;
  const lensSpecs = useMemo(
    () => (activeLens && lensData ? toRuleSpecs(lensData.rules, activeLens.id) : null),
    [lensData, activeLens],
  );
  const lensView = useLensExposure(lensSpecs, versionId);
  const lensHoldings = useMemo<HoldingRow[]>(
    () =>
      lensView.exposed.map((l, i) => ({
        // synthetic rows: negative ids never collide with real holdings
        id: -1 - i,
        user_id: '',
        material_uuid: materialsByUuid.has(l.subjectUuid) ? l.subjectUuid : null,
        item_uuid: materialsByUuid.has(l.subjectUuid) ? null : l.subjectUuid,
        location_uuid: '',
        quality: l.quality,
        quantity: l.quantity,
        unit: l.unit,
        recorded_build: '',
        updated_at: '',
      })),
    [lensView, materialsByUuid],
  );
  const noClaims = useMemo(() => new Map<number, number>(), []);

  // ---- 045 v3: validation tools, on the UEX lens only ---------------
  const isUexLens = activeLens !== null && activeLens.id === prefs.uexLensId;
  const { data: account } = useUexAccount();
  const { data: feeds = [] } = useUexFeeds();
  const lensFeeds = useMemo(
    () => (activeLens ? feeds.filter((f) => f.lens_id === activeLens.id) : []),
    [feeds, activeLens],
  );
  const check = useListingsCheck(isUexLens ? (account?.uex_username ?? null) : null);
  const { wanted } = useLensFeedWanted(isUexLens ? activeLens.id : null, lensFeeds);
  const heldById = useMemo(() => new Map((wanted ?? []).filter((w) => w.held).map((w) => [w.feed.id, w.held])), [wanted]);
  const cellFeeds = useMemo(() => feedsByCell(lensFeeds, tierIndexFor), [lensFeeds]);
  const [uexOpen, setUexOpen] = useState(false);
  const { data: uexItemIds } = useUexItemIds();
  const cellCorner = (materialUuid: string, tier: number): ReactNode | null => {
    if (!isUexLens || !check.data) return null;
    const fs = cellFeeds.get(`${materialUuid}:${tier}`);
    if (!fs || fs.length === 0) return null;
    const refused = fs.find((f) => f.error !== null);
    const title = fs
      .map((f) => {
        const held = heldById.get(f.id);
        return `${f.listing_title ?? `listing #${f.listing_id}`}${f.error ? ` — ${statusText(f.error)}` : held ? ` — held, ${held}` : ''}`;
      })
      .join('\n');
    return (
      <span data-error={refused ? '' : undefined} data-testid="uex-corner">
        <UexMark title={title} />
      </span>
    );
  };
  const checkCaption = (() => {
    if (!check.data) return check.isFetching ? 'checking…' : 'Show listings';
    const live = check.data.filter((l) => (l.operation ?? 'sell') === 'sell');
    const fedIds = new Set(feeds.map((f) => f.listing_id));
    const tied = live.filter((l) => fedIds.has(l.id)).length;
    return `${live.length} listings · ${tied} tied · ${live.length - tied} without a line`;
  })();

  const pushable = (wanted ?? []).filter((w) => w.wanted !== null);
  const pushSig = JSON.stringify(pushable.map((w) => [w.feed.id, w.wanted]));
  const memo = useForcePushMemo().data;
  const qc = useQueryClient();
  const [pushing, setPushing] = useState(false);
  const canPush =
    isUexLens && account?.status === 'ok' && pushable.length > 0 && !pushing && memo?.sig !== pushSig;
  const forcePush = async () => {
    setPushing(true);
    const at = new Date().toLocaleTimeString('en-GB', { timeStyle: 'short' });
    let note: string;
    let sig = pushSig;
    try {
      const ids = await writeWanted(pushable.map((w) => ({ id: w.feed.id, wanted: w.wanted as number, note: w.note })));
      const refused: string[] = [];
      for (const id of ids) {
        const a = await pushFeed(id, true);
        if (!a.ok) {
          const f = lensFeeds.find((x) => x.id === id);
          refused.push(`${f?.listing_title ?? `#${id}`}: ${statusText(a.status)}`);
        }
      }
      note = refused.length === 0 ? `pushed ${ids.length} · ${at}` : `refused — ${refused.join('; ')}`;
      // a refused round may be retried: no signature is remembered
      if (refused.length > 0) sig = '';
    } catch (e) {
      note = (e as Error).message;
      sig = '';
    } finally {
      setPushing(false);
    }
    qc.setQueryData<ForcePushMemo>(forcePushMemoKey(currentUserId()), { sig, at, note });
    void qc.invalidateQueries({ queryKey: ['uex', currentUserId(), 'feeds'] });
  };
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

  // 072: what a watch can name — every good of this build UEX knows by an item id
  const watchGoods = useMemo((): WatchGood[] => {
    if (!uexItemIds) return [];
    const out: WatchGood[] = [];
    for (const g of [...materials, ...items]) {
      const uexItemId = uexItemIds.get(g.uuid);
      if (uexItemId !== undefined) out.push({ uuid: g.uuid, name: g.name, uexItemId });
    }
    return out;
  }, [materials, items, uexItemIds]);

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
        <TradeTab
          to="/trade/monitor"
          label={
            <>
              UEX monitor
              <UexMonitorBadge />
            </>
          }
        />
        <span className={styles.tabAction}>
          {isUexLens && (
            <>
              <button
                className={styles.toolBtn}
                title="read your live UEX listings and mark every cell one answers for"
                disabled={check.isFetching || !account?.uex_username}
                onClick={() => void check.refetch()}
              >
                {checkCaption}
              </button>
              <button
                className={styles.toolBtn}
                title={
                  memo?.sig === pushSig
                    ? 'pushed already — enabled again when the stock behind a listing changes'
                    : 'push every tied listing’s number to UEX now'
                }
                disabled={!canPush}
                onClick={() => void forcePush()}
              >
                {pushing ? 'pushing…' : memo?.note && memo.sig === pushSig ? memo.note : 'Update stock'}
              </button>
              {memo?.note && memo.sig !== pushSig && memo.sig === '' && (
                <span className={styles.toolNote} title={memo.note}>
                  {memo.note}
                </span>
              )}
              <button
                className={styles.toolBtn}
                title="the listings this lens feeds — ties, places, minimums"
                onClick={() => setUexOpen(true)}
              >
                UEX listings…{lensFeeds.length > 0 ? ` (${lensFeeds.length})` : ''}
              </button>
            </>
          )}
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
          cellCorner={isUexLens ? cellCorner : undefined}
          holdings={activeLens ? lensHoldings : holdings}
          materials={materials}
          items={items}
          allTiers={allTiers}
          reserved={activeLens ? noClaims : reserved}
          hard={activeLens ? noClaims : hard}
          boxes={activeLens ? undefined : boxes}
          commodityByItem={commodityByItem}
          book={book}
          lensed={activeLens !== null}
          aside={
            <span className={styles.lensRow}>
              {activeLens && (
                <span className={styles.lensNote}>
                  what “{activeLens.name}” exposes — free stock only, all locations
                </span>
              )}
              {shelfLenses.length === 0 ? (
                <span className={styles.lensNote}>
                  define lenses in the <Link to="/storage/lenses">Lenses tab</Link>
                </span>
              ) : (
                shelfLenses.map((l) => (
                  <button
                    key={l.id}
                    className={l.id === activeLensId ? styles.lensChipActive : styles.lensChip}
                    title="evaluate your stock through this lens"
                    onClick={() => setActiveLensId(activeLensId === l.id ? null : l.id)}
                  >
                    {l.name}
                    {l.id === prefs.uexLensId && <UexMark />}
                  </button>
                ))
              )}
              <Link
                className={styles.lensIcon}
                to="/storage/lenses"
                title="Lenses — what of yours the world may see"
              >
                <ApertureIcon size={18} />
              </Link>
            </span>
          }
        />
      )}
      {tab === 'monitor' && <UexMonitorView goods={watchGoods} />}

      {tab === 'log' && (
        <TradeLogView
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          locationsByUuid={locationsByUuid}
        />
      )}

      {uexOpen && activeLens && (
        <UexFeedsDialog
          lensId={activeLens.id}
          lensName={activeLens.name}
          exposure={lensView}
          nameOf={(uuid) => materialsByUuid.get(uuid)?.name ?? itemsByUuid.get(uuid)?.name ?? uuid}
          uexItemIdOf={(uuid) => uexItemIds?.get(uuid) ?? null}
          onClose={() => setUexOpen(false)}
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
      {/* one box: the tab stacks its children (the hidden bold copy sits
          under the label), so a badge beside the text must not be a
          child of its own */}
      <span className={styles.tabLabel}>{label}</span>
    </NavLink>
  );
}
