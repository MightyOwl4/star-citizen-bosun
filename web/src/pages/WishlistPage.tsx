/**
 * Wishlist (feature 015): the crafting planning surface. Entries are
 * blueprint × count × a LIVE preset link, ordered inside three
 * importance tiers. Allocation is global — every entry competes for
 * the same stock per material in (offset DESC, tier, position) order —
 * and pricing answers both "what does the gap cost to buy" and "what
 * is the product worth", per click for range presets.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sinceFocusSync } from '@/lib/query';
import { Link, Navigate, NavLink, useParams } from 'react-router';
import { useArchiveWishlistEntry } from '@/lib/api/craftLog';
import { CraftLogView } from './CraftLogView';
import { useGameVersion } from '@/app/gameVersion';
import { useSettings } from '@/app/settings';
import { useUexWishes } from '@/app/useUexWishes';
import { Loading } from '@/components/Loading/Loading';
import { Switch } from '@/components/Switch/Switch';
import type { UexWishStatus } from '@/lib/uexWishes';
import { useCurrentBuild } from '@/lib/currentBuild';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useItemStatsByKey,
  useLocations,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { MAPPED_STAT_KEYS, statTextFor } from '@/lib/componentStats';
import type { ItemStatRow } from '@/types/crafting';
import { evaluatePiecewise, formatDelta, modifierDelta } from '@/lib/craftQuality';
import { buildSlotMeta, type SlotMeta } from '@/lib/slotMeta';
import { TierMark } from '@/components/TierMark/TierMark';
import { storageLocationsOf } from '@/lib/locationPicker';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { minusClaims, useLeadCustody } from '@/lib/api/reservations';
import { useBlueprintFlags } from '@/lib/api/blueprintFlags';
import { useCommodityAverages, useMarketAverages, useMarketEstimates } from '@/lib/api/prices';
import {
  useAllPresets,
  useBreakUpSet,
  useRemoveSet,
  useRemoveWishlistEntry,
  useSetSetCount,
  useSetSetMeta,
  useSetWishlistPositions,
  useTakeOutOfSet,
  useSetWishlistOffset,
  useSwapWishlistPositions,
  useUpdateWishlistEntry,
  useWishlist,
  type WishlistEntryRow,
  type WishlistPreset,
} from '@/lib/api/wishlist';
import { formatAuec } from '@/lib/auec';
import { formatQty } from '@/lib/quantity';
import {
  buildPriceBook,
  resolveBuyPrice,
  resolveSellPrice,
} from '@/lib/trade';
import {
  allocateWishlist,
  bestFulfillableQuality,
  dynamicStep,
  slotSteps,
  type AllocEntry,
  type DynamicStep,
  type EntryAllocation,
  type SlotStep,
  type StockRow,
} from '@/lib/wishlistAllocation';
import { buildAllocEntries, holdingsToStock, makeStopsFor } from '@/lib/wishlistResolve';
import { liveSetGroups, moveFragment, setFragments } from '@/lib/wishlistSet';
import { WishlistCraftDialog } from './WishlistCraftDialog';
import { WishlistSetCraftDialog } from './WishlistSetCraftDialog';
import styles from './WishlistPage.module.scss';

const TIER_LABEL = ['must have', 'desired', 'nice to have'] as const;
const TABS = ['plan', 'log'] as const;
/** 071: a wish's note is one short line (the database's cap, 00127) */
const NOTE_MAX = 60;

/** what a card or a set header writes of its 071 facts */
type WishMeta = { note?: string | null; uex?: boolean; uex_min_stock?: number | null };

interface ResolvedEntry {
  row: WishlistEntryRow;
  alloc: AllocEntry;
  outputItemUuid: string;
  outputName: string;
  preset: WishlistPreset | null;
  /** the linked preset id points at a deleted preset */
  presetGone: boolean;
  mode: 'precise' | 'range';
  slotMeta: Map<number, SlotMeta>;
}

export function WishlistPage() {
  const { tab: tabParam } = useParams();
  const tab = tabParam ?? 'plan';
  const { selected: version } = useGameVersion();
  const currentBuild = useCurrentBuild(version?.build);
  const versionId = version?.id ?? null;
  const blueprintsQ = useBlueprints(versionId);
  const itemsQ = useItems(versionId);
  const materialsQ = useMaterials(versionId);
  const slotsQ = useBlueprintSlots(versionId);
  const optionsQ = useSlotOptions(versionId);
  const modifiersQ = useSlotModifiers(versionId);
  const propertiesQ = useCraftingProperties(versionId);
  // the output items' base stats — the per-slot value can then say
  // what the piece ACTUALLY does (46% DR, 128 °C), not just the delta
  const { data: statsByItem } = useItemStatsByKey(versionId, MAPPED_STAT_KEYS);
  const tiersQ = useAllQualityTiers(versionId);
  const holdingsQ = useHoldings();
  const wishlistQ = useWishlist();
  const presetsQ = useAllPresets();
  const marketQ = useMarketAverages();
  const commodityQ = useCommodityAverages();
  const estimatesQ = useMarketEstimates();
  const locationsQ = useLocations(versionId);
  const archive = useArchiveWishlistEntry();

  // a focus revalidation that actually changed something announces
  // itself — structural sharing means a NEW reference IS a real
  // change, and only changes landing right after a tab focus pulse
  // (own in-page mutations stay quiet)
  const [refreshPulse, setRefreshPulse] = useState(false);
  const seenData = useRef<{ w: unknown; p: unknown; h: unknown } | null>(null);
  useEffect(() => {
    const now = { w: wishlistQ.data, p: presetsQ.data, h: holdingsQ.data };
    const prev = seenData.current;
    seenData.current = now;
    if (prev === null) return;
    const changed = (['w', 'p', 'h'] as const).some(
      (k) => prev[k] !== undefined && now[k] !== undefined && prev[k] !== now[k],
    );
    if (changed && sinceFocusSync() < 5_000) setRefreshPulse(true);
  }, [wishlistQ.data, presetsQ.data, holdingsQ.data]);
  useEffect(() => {
    if (!refreshPulse) return;
    const t = setTimeout(() => setRefreshPulse(false), 1200);
    return () => clearTimeout(t);
  }, [refreshPulse]);
  const pageClass = refreshPulse ? `${styles.page} ${styles.pageRefreshed}` : styles.page;
  const blueprints = blueprintsQ.data ?? [];
  const items = itemsQ.data ?? [];
  const materials = materialsQ.data ?? [];
  const slots = slotsQ.data ?? [];
  const options = optionsQ.data ?? [];
  const modifiers = modifiersQ.data ?? [];
  const properties = propertiesQ.data ?? [];
  const allTiers = tiersQ.data ?? [];
  const holdings = holdingsQ.data ?? [];
  const wishlist = wishlistQ.data;
  const presets = presetsQ.data ?? [];
  const marketPrices = marketQ.data ?? [];
  const commodityPrices = commodityQ.data ?? [];
  const estimates = estimatesQ.data ?? [];
  // hard refresh paints in waves (cards → mats → chevrons) as each
  // query lands — gate the whole page until the heavy lifting is done;
  // warm-cache navigation never sees the spinner
  const calculating = [
    blueprintsQ, itemsQ, materialsQ, slotsQ, optionsQ, modifiersQ,
    propertiesQ, tiersQ, holdingsQ, wishlistQ, presetsQ, marketQ, commodityQ,
    estimatesQ, locationsQ,
  ].some((q) => q.isPending);
  // owned marks: a wish whose blueprint you don't hold gets a warning
  const { data: bpFlags } = useBlueprintFlags();
  const update = useUpdateWishlistEntry();
  const swap = useSwapWishlistPositions();
  const remove = useRemoveWishlistEntry();
  const setOffset = useSetWishlistOffset();
  // sets (048): the pieces of a fan-out stay linked
  const removeSet = useRemoveSet();
  const breakUpSet = useBreakUpSet();
  const takeOut = useTakeOutOfSet();
  const setPositions = useSetWishlistPositions();
  const setSetCount = useSetSetCount();
  const setSetMeta = useSetSetMeta();
  // 071: wishes made for UEX — what they can craft, what is in stock
  const uexWishes = useUexWishes().report;
  const { prefs, setPref } = useSettings();
  const showUex = prefs.wishlistShowUex;
  const collapsedSets = useMemo(
    () => new Set(prefs.wishlistCollapsedSets.split(',').filter(Boolean)),
    [prefs.wishlistCollapsedSets],
  );
  const toggleSet = (group: string) => {
    const next = new Set(collapsedSets);
    if (!next.delete(group)) next.add(group);
    // sets that are gone drop out of the memory as it is rewritten
    const known = new Set((wishlist?.entries ?? []).map((e) => e.set_group));
    setPref('wishlistCollapsedSets', [...next].filter((g) => known.has(g)).join(','));
  };

  const book = useMemo(
    () => buildPriceBook(marketPrices, commodityPrices, estimates),
    [marketPrices, commodityPrices, estimates],
  );
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const commodityByItem = useMemo(
    () =>
      new Map(
        items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
      ),
    [items],
  );

  // tier stops keyed by the RAW ore (same linkage as the configurator)
  const stopsFor = useMemo(
    () => makeStopsFor(allTiers, materials, items),
    [allTiers, materials, items],
  );

  const resolved = useMemo<ResolvedEntry[]>(() => {
    if (!wishlist) return [];
    const propNameByKey = new Map(properties.map((p) => [p.key, p.name ?? p.key]));
    const rowById = new Map(wishlist.entries.map((e) => [e.id, e]));
    // the allocation entries come from the shared resolver (also the
    // Materials page's reservation source); UI extras ride on top
    return buildAllocEntries(
      wishlist, presets, blueprints, slots, options, items, materials, stopsFor,
    ).map((a) => {
      const row = rowById.get(a.alloc.id)!;
      return {
        row,
        alloc: a.alloc,
        outputItemUuid: a.outputItemUuid,
        outputName: itemsByUuid.get(a.outputItemUuid)?.name ?? '(unknown item)',
        preset: a.preset,
        presetGone: a.presetGone,
        mode: a.mode,
        slotMeta: buildSlotMeta(
          row.blueprint_uuid, slots, modifiers, propNameByKey,
          itemsByUuid.get(a.outputItemUuid)?.type ?? null,
        ),
      };
    });
  }, [wishlist, presets, blueprints, slots, options, modifiers, properties, itemsByUuid, items, materials, stopsFor]);

  // lead custody (org deliveries I confirmed) outranks my own plans —
  // the personal allocator never sees those holdings
  const custody = useLeadCustody(versionId);
  const stock = useMemo<StockRow[]>(
    () => holdingsToStock(minusClaims(holdings, custody), items),
    [holdings, custody, items],
  );
  // crafting is location-specific: the craft dialog reallocates
  // against ONE location's stock, so pre-group it by location
  const stockByLocation = useMemo(() => {
    const by = new Map<string, typeof stock>();
    for (const h of holdings) {
      const row = holdingsToStock([h], items)[0];
      const list = by.get(h.location_uuid) ?? [];
      list.push(row);
      by.set(h.location_uuid, list);
    }
    return by;
  }, [holdings, items]);

  const allocations = useMemo(() => {
    const out = new Map<number, EntryAllocation>();
    for (const a of allocateWishlist(resolved.map((r) => r.alloc), stock)) {
      out.set(a.entryId, a);
    }
    return out;
  }, [resolved, stock]);

  const buyUuids = (subjectUuid: string): string[] => {
    const commodity = commodityByItem.get(subjectUuid);
    return commodity ? [subjectUuid, commodity] : [subjectUuid];
  };
  /** aUEC to buy the missing mats at their target qualities; null when
   * any missing slot has no known price */
  const missingCost = (
    alloc: EntryAllocation,
    at?: (ordinal: number) => { quality: number; missing: number },
  ): { total: number; unknown: boolean; lines: string[] } => {
    let total = 0;
    let unknown = false;
    // 067: what the total is made of, one line per missing slot — a
    // single thin listing can carry the whole figure, and it must show
    const lines: string[] = [];
    for (const s of alloc.slots) {
      const c = at ? at(s.ordinal) : { quality: s.targetQuality, missing: s.missing };
      if (c.missing <= 0) continue;
      const p = resolveBuyPrice(book, buyUuids(s.subjectUuid), c.quality);
      const what = `${s.name} q${c.quality}, ${s.unit === 'scu' ? `${formatQty(c.missing)} SCU` : `×${formatQty(c.missing)}`}`;
      if (p.unitPrice === null) {
        unknown = true;
        lines.push(`${what}: no price`);
      } else {
        total += p.unitPrice * c.missing;
        lines.push(
          `${what}: ≈ ${formatAuec(Math.round(p.unitPrice * c.missing))} aUEC` +
            ` (${formatAuec(Math.round(p.unitPrice))} per ${s.unit === 'scu' ? 'SCU' : 'piece'})` +
            (p.lowEvidence ? ` ⚠ ${p.reason ?? 'thin evidence'}` : ''),
        );
      }
    }
    return { total: Math.round(total), unknown, lines };
  };
  const productValue = (r: ResolvedEntry, quality: number): number | null => {
    const p = resolveSellPrice(book, buyUuids(r.outputItemUuid), quality);
    return p.unitPrice === null ? null : Math.round(p.unitPrice);
  };
  const slotBuyPrice = (subjectUuid: string, quality: number): number | null =>
    resolveBuyPrice(book, buyUuids(subjectUuid), quality).unitPrice;

  const byTier = useMemo(
    () =>
      [0, 1, 2].map((tier) =>
        resolved
          .filter((r) => r.row.tier === tier)
          .sort((a, b) => a.row.position - b.row.position),
      ),
    [resolved],
  );

  // one footer widget per card: opening another closes the current one
  // (the Map holds the open widget's name per entry)
  const [openWidgets, setOpenWidgets] = useState<Map<number, string>>(new Map());
  // the craft flow (Stash intake): which entry's craft dialog is open
  const [craftFor, setCraftFor] = useState<number | null>(null);
  // 048: the set whose craft dialog / remove confirm is open
  const [craftSetFor, setCraftSetFor] = useState<string | null>(null);
  const [removeSetFor, setRemoveSetFor] = useState<string | null>(null);
  const liveSets = useMemo(() => liveSetGroups(resolved.map((r) => r.row)), [resolved]);
  const piecesOf = (group: string) => resolved.filter((r) => r.row.set_group === group);
  const craftedIn = (group: string) =>
    (wishlist?.entries ?? []).filter((e) => e.set_group === group && e.count - e.crafted_count <= 0).length;
  const storageLocations = useMemo(
    () =>
      storageLocationsOf(locationsQ.data ?? []),
    [locationsQ.data],
  );
  const setWidget = (id: number, w: string | null) =>
    setOpenWidgets((prev) => {
      const next = new Map(prev);
      if (w === null) next.delete(id);
      else next.set(id, w);
      return next;
    });

  const move = (list: ResolvedEntry[], index: number, dir: -1 | 1) => {
    const other = list[index + dir];
    if (!other) return;
    swap.mutate({
      a: { id: list[index].row.id, position: list[index].row.position },
      b: { id: other.row.id, position: other.row.position },
    });
  };
  const moveTier = (r: ResolvedEntry, tier: number) => {
    const positions = resolved
      .filter((e) => e.row.tier === tier)
      .map((e) => e.row.position);
    const end = Math.max(-1, ...positions) + 1;
    // a set travels whole (user, 2026-12-05): re-tiering one piece
    // takes every piece along, in the order they stood
    const group = r.row.set_group;
    if (group !== null && liveSets.has(group)) {
      const pieces = piecesOf(group).sort(
        (a, b) => a.row.tier - b.row.tier || a.row.position - b.row.position,
      );
      setPositions.mutate(pieces.map((p, i) => ({ id: p.row.id, position: end + i, tier })));
      return;
    }
    update.mutate({ id: r.row.id, tier, position: end });
  };

  if (!(TABS as readonly string[]).includes(tab)) return <Navigate to="/wishlist/plan" replace />;
  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  const tabs = (
    <nav className={styles.tabs}>
      <NavLink to="/wishlist/plan" className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}>
        Wishlist
      </NavLink>
      <NavLink to="/wishlist/log" className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}>
        Craft log
      </NavLink>
      {tab === 'plan' && (
        <span className={styles.tabAction}>
          <Switch
            checked={showUex}
            onChange={(on) => setPref('wishlistShowUex', on)}
            title="Show the wishes made for UEX. Off hides their cards only — they keep reserving materials, feeding their listings and warning."
          >
            show UEX wishes
          </Switch>
        </span>
      )}
    </nav>
  );

  if (calculating) {
    return (
      <div className={pageClass}>
        {tabs}
        <Loading label="calculating …" />
      </div>
    );
  }

  if (tab === 'log') {
    const locationsByUuid = new Map((locationsQ.data ?? []).map((l) => [l.uuid, l]));
    const materialsByUuid = new Map(materials.map((m) => [m.uuid, m]));
    return (
      <div className={pageClass}>
        {tabs}
        <CraftLogView
          itemsByUuid={itemsByUuid}
          materialsByUuid={materialsByUuid}
          locationsByUuid={locationsByUuid}
          options={options}
          book={book}
          buyUuids={buyUuids}
        />
      </div>
    );
  }

  return (
    <div className={pageClass}>
      {tabs}
      {resolved.length === 0 && (
        <p className={styles.hint}>
          Nothing planned yet. Open a blueprint in Crafting, dial in the
          qualities, and hit “+ Wishlist” — entries land here with have/need
          against your stock and the cost of what&apos;s missing.
        </p>
      )}
      {!showUex && resolved.some((r) => r.row.uex) && (
        <p className={styles.hint}>
          {resolved.filter((r) => r.row.uex).length} wishes made for UEX are hidden — “show UEX wishes” brings
          them back. They still reserve materials and feed their listings.
        </p>
      )}
      {byTier.map((tierAll, tier) => {
        // 071: the UEX wishes can be put out of sight (cards only)
        const list = showUex ? tierAll : tierAll.filter((r) => !r.row.uex);
        return list.length === 0 ? null : (
          <section key={tier} className={styles.tierSection}>
            <header className={styles.tierHead}>
              <h2 className={styles.tierTitle}>{TIER_LABEL[tier]}</h2>
              <span className={styles.tierTotal}>
                {(() => {
                  const t = list.reduce(
                    (acc, r) => acc + missingCost(allocations.get(r.row.id)!).total,
                    0,
                  );
                  return t > 0 ? `missing ≈ ${formatAuec(t)} aUEC` : 'fully stocked';
                })()}
              </span>
            </header>
            {(() => {
              // the arrows never break a set (user, 2026-12-05): a piece
              // moves among its siblings only, a free entry steps past a
              // whole set — both callers hand in what ↑↓ may do
              const card = (
                r: ResolvedEntry,
                inSet: boolean,
                up: (() => void) | null,
                down: (() => void) | null,
              ) => {
                return (
              <EntryCard
                key={r.row.id}
                r={r}
                alloc={allocations.get(r.row.id)!}
                openWidget={openWidgets.get(r.row.id) ?? null}
                onWidget={(w) => setWidget(r.row.id, w)}
                onCount={(count) => update.mutate({ id: r.row.id, count })}
                onMoveUp={up}
                onMoveDown={down}
                onTier={(t) => moveTier(r, t)}
                onRemove={() => remove.mutate(r.row.id)}
                onOffset={(slotOrdinal, subjectUuid, offset) =>
                  setOffset.mutate({ entryId: r.row.id, slotOrdinal, subjectUuid, offset })
                }
                missingCost={missingCost}
                productValue={productValue}
                slotBuyPrice={slotBuyPrice}
                statMap={statsByItem?.get(r.outputItemUuid)}
                outputType={itemsByUuid.get(r.outputItemUuid)?.type ?? null}
                onCraft={() => setCraftFor(r.row.id)}
                onMeta={(patch) => update.mutate({ id: r.row.id, ...patch })}
                uexStatus={uexWishes.byEntry.get(r.row.id)}
                inSet={inSet}
                onTakeOut={inSet ? () => takeOut.mutate(r.row.id) : null}
                bpMissing={bpFlags !== undefined && bpFlags.get(r.row.blueprint_uuid)?.owned !== true}
              />
                );
              };
              const fragments = setFragments(list, (r) => r.row.set_group, liveSets);
              return fragments.map((f, fi) => {
                const shift = (dir: -1 | 1) => {
                  const moves = moveFragment(fragments, fi, dir, (e) => ({ id: e.row.id, position: e.row.position }));
                  if (moves && moves.length > 0) setPositions.mutate(moves);
                };
                const blockUp = fi > 0 ? () => shift(-1) : null;
                const blockDown = fi < fragments.length - 1 ? () => shift(1) : null;
                if (f.group === null) return card(f.entries[0], false, blockUp, blockDown);
                const group = f.group;
                const all = piecesOf(group);
                return (
                  <SetBlock
                    key={`set-${group}-${f.entries[0].row.id}`}
                    name={all.find((r) => r.preset !== null)?.preset?.name ?? ''}
                    total={all.length}
                    here={f.entries.length}
                    crafted={craftedIn(group)}
                    counts={all.map((r) => r.row.count)}
                    onCount={(count) => setSetCount.mutate({ setGroup: group, count })}
                    onMoveUp={blockUp}
                    onMoveDown={blockDown}
                    onCraft={() => setCraftSetFor(group)}
                    onBreakUp={() => breakUpSet.mutate(group)}
                    onRemove={() => setRemoveSetFor(group)}
                    note={all.find((r) => r.row.note !== null)?.row.note ?? null}
                    uex={all.some((r) => r.row.uex)}
                    minStock={all.find((r) => r.row.uex_min_stock !== null)?.row.uex_min_stock ?? null}
                    uexStatus={uexWishes.bySet.get(group)}
                    onMeta={(patch) => setSetMeta.mutate({ setGroup: group, patch })}
                    collapsed={collapsedSets.has(group)}
                    onToggle={() => toggleSet(group)}
                  >
                    {f.entries.map((r, k) =>
                      card(
                        r,
                        true,
                        k > 0 ? () => move(f.entries, k, -1) : null,
                        k < f.entries.length - 1 ? () => move(f.entries, k, 1) : null,
                      ),
                    )}
                  </SetBlock>
                );
              });
            })()}
          </section>
        );
      })}

      {(() => {
        // fulfilled wishes: closed entries reserve nothing and rest here
        const closed = (wishlist?.entries ?? []).filter(
          (e) => e.count - e.crafted_count <= 0 && (showUex || !e.uex),
        );
        if (closed.length === 0) return null;
        const nameOf = (bpUuid: string) =>
          itemsByUuid.get(
            blueprints.find((b) => b.uuid === bpUuid)?.output_item_uuid ?? '',
          )?.name ?? '(unknown item)';
        return (
          <section className={styles.tierSection}>
            <header className={styles.tierHead}>
              <h2 className={styles.tierTitle}>Crafted</h2>
              <span className={styles.tierTotal}>{closed.length} fulfilled</span>
            </header>
            {closed.map((e) => (
              <div key={e.id} className={styles.closedRow}>
                <Link className={styles.cardName} to={`/crafting/${e.blueprint_uuid}`}>
                  {nameOf(e.blueprint_uuid)}
                </Link>
                <span className={styles.closedMeta}>
                  ×{e.count} crafted
                  {e.last_crafted_at &&
                    ` · ${new Date(e.last_crafted_at).toLocaleDateString()}`}
                </span>
                <span className={styles.headControls}>
                  <button
                    className={styles.ctl}
                    title={
                      e.set_group !== null && liveSets.has(e.set_group)
                        ? 'part of a set — its quantity is set on the set header'
                        : 'wish one more — reopens the entry'
                    }
                    disabled={e.set_group !== null && liveSets.has(e.set_group)}
                    onClick={() => update.mutate({ id: e.id, count: e.count + 1 })}
                  >
                    +1
                  </button>
                  <button
                    className={styles.ctl}
                    title="move to the craft log — the wish leaves this list, its crafts stay logged"
                    disabled={archive.isPending}
                    onClick={() => archive.mutate(e.id)}
                  >
                    Archive
                  </button>
                  <button
                    className={styles.ctlDanger}
                    title="remove from the log"
                    onClick={() => remove.mutate(e.id)}
                  >
                    ✕
                  </button>
                </span>
              </div>
            ))}
          </section>
        );
      })()}

      {craftSetFor !== null && piecesOf(craftSetFor).length >= 2 && (
        <WishlistSetCraftDialog
          name={piecesOf(craftSetFor).find((r) => r.preset !== null)?.preset?.name ?? ''}
          pieces={piecesOf(craftSetFor).map((r) => ({
            entry: r.alloc,
            itemUuid: r.outputItemUuid,
            itemName: r.outputName,
          }))}
          craftedCount={craftedIn(craftSetFor)}
          stockByLocation={stockByLocation}
          storageLocations={storageLocations}
          recordedBuild={currentBuild}
          onClose={() => setCraftSetFor(null)}
        />
      )}
      {removeSetFor !== null && (
        <div className={styles.confirmOverlay} onClick={() => setRemoveSetFor(null)}>
          <div
            className={styles.confirmDialog}
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className={styles.confirmTitle}>Remove the set?</h3>
            <p className={styles.confirmText}>
              These wishes leave the wishlist — presets are kept, crafted pieces stay in the log:
            </p>
            <ul className={styles.confirmList}>
              {piecesOf(removeSetFor).map((r) => (
                <li key={r.row.id}>{r.outputName}</li>
              ))}
            </ul>
            <footer className={styles.confirmFoot}>
              <button className={styles.ctl} onClick={() => setRemoveSetFor(null)}>
                Keep
              </button>
              <button
                className={styles.confirmDanger}
                disabled={removeSet.isPending}
                onClick={() =>
                  removeSet.mutate(
                    { setGroup: removeSetFor, entryIds: piecesOf(removeSetFor).map((r) => r.row.id) },
                    { onSettled: () => setRemoveSetFor(null) },
                  )
                }
              >
                Remove {piecesOf(removeSetFor).length} pieces
              </button>
            </footer>
          </div>
        </div>
      )}
      {craftFor !== null &&
        (() => {
          const r = resolved.find((x) => x.row.id === craftFor);
          if (!r) return null;
          return (
            <WishlistCraftDialog
              entryId={r.row.id}
              itemName={itemsByUuid.get(r.outputItemUuid)?.name ?? '(unknown item)'}
              itemUuid={r.outputItemUuid}
              entry={r.alloc}
              stockByLocation={stockByLocation}
              storageLocations={storageLocations}
              recordedBuild={currentBuild}
              onClose={() => setCraftFor(null)}
            />
          );
        })()}
    </div>
  );
}

/**
 * A set on the wishlist (048): no box — a rule header (tick, label,
 * fading line, the bulk actions on the right) over the pieces, which
 * keep their full width and stack tighter than free-standing entries.
 */
function SetBlock({
  name,
  total,
  here,
  crafted,
  counts,
  onCount,
  onMoveUp,
  onMoveDown,
  onCraft,
  onBreakUp,
  onRemove,
  note,
  uex,
  minStock,
  uexStatus,
  onMeta,
  collapsed,
  onToggle,
  children,
}: {
  name: string;
  /** open pieces of the whole set */
  total: number;
  /** pieces under THIS header (a moved-away piece heads its own) */
  here: number;
  /** pieces already fulfilled */
  crafted: number;
  /** the open pieces' quantities — they may differ */
  counts: number[];
  /** write ONE quantity over every piece */
  onCount: (count: number) => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onCraft: () => void;
  onBreakUp: () => void;
  onRemove: () => void;
  /** 071: ONE note, UEX switch and minimum for the whole set */
  note: string | null;
  uex: boolean;
  minStock: number | null;
  uexStatus: UexWishStatus | undefined;
  onMeta: (patch: WishMeta) => void;
  /** 071: the pieces are folded away (remembered) */
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const [noteEditing, setNoteEditing] = useState(false);
  // the set's quantity is THE quantity: the pieces' own counters are
  // off. Counts that differ (from before the header ruled) are
  // levelled by the first press
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  const mixed = lo !== hi;
  return (
    <section className={styles.setBlock} aria-label={`set ${name}`}>
      <header className={styles.setHead}>
        <button
          className={styles.setLabel}
          aria-expanded={!collapsed}
          title={collapsed ? 'show the pieces' : 'fold the pieces away — remembered'}
          onClick={onToggle}
        >
          <span className={styles.setFold} aria-hidden="true">
            {collapsed ? '▸' : '▾'}
          </span>
          Set{name ? ` · ${name}` : ''} · {total} piece{total === 1 ? '' : 's'}
          {here < total && ` · ${here} here`}
          {crafted > 0 && ` · ${crafted} crafted`}
        </button>
        <span className={styles.setActions}>
          {note === null && !noteEditing && (
            <button className={styles.setAction} title="a short note on the set — why it is wished" onClick={() => setNoteEditing(true)}>
              + note
            </button>
          )}
          <UexControls on={uex} minStock={minStock} status={uexStatus} onMeta={onMeta} what="set" />
          <span className={styles.setCounter} aria-label="set quantity">
            <button
              className={styles.counterBtn}
              title={mixed ? `set every piece to ×${lo}` : 'one fewer of every piece'}
              disabled={!mixed && lo <= 1}
              onClick={() => onCount(mixed ? lo : lo - 1)}
            >
              −
            </button>
            <span title={mixed ? 'the pieces differ — − or + levels them' : 'quantity of every piece'}>
              {mixed ? `×${lo}–${hi}` : `×${lo}`}
            </span>
            <button
              className={styles.counterBtn}
              title={mixed ? `set every piece to ×${hi}` : 'one more of every piece'}
              onClick={() => onCount(mixed ? hi : hi + 1)}
            >
              +
            </button>
          </span>
          <button className={styles.ctl} title="move the set up" disabled={!onMoveUp} onClick={onMoveUp ?? undefined}>
            ↑
          </button>
          <button className={styles.ctl} title="move the set down" disabled={!onMoveDown} onClick={onMoveDown ?? undefined}>
            ↓
          </button>
          <button
            className={styles.setAction}
            title="craft every piece, one suit or several — only out of the same materials at the same exact qualities; opens the plan first"
            onClick={onCraft}
          >
            Craft set
          </button>
          <button
            className={styles.setAction}
            title="cut the link — the pieces stay on the wishlist as separate entries"
            onClick={onBreakUp}
          >
            Break up
          </button>
          <button
            className={styles.setActionDanger}
            title="remove every piece of the set from the wishlist — asks first"
            onClick={onRemove}
          >
            Remove
          </button>
        </span>
      </header>
      <NoteLine note={note} editing={noteEditing} onEditing={setNoteEditing} onSave={(n) => onMeta({ note: n })} />
      {!collapsed && children}
    </section>
  );
}

/** -5…+5 priority slider: live thumb + value, committed on release —
 * spamming a mutation per drag tick would thrash the query cache. */
function OffsetSlider({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (n: number) => void;
}) {
  const [v, setV] = useState(value);
  // resync when the server value changes underneath
  useEffect(() => setV(value), [value]);
  const commit = () => {
    if (v !== value) onCommit(v);
  };
  return (
    <>
      <input
        className={styles.offsetSlider}
        type="range"
        min={-5}
        max={5}
        step={1}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className={styles.offsetValue}>{v > 0 ? `+${v}` : v}</span>
    </>
  );
}

function EntryCard({
  r,
  alloc,
  openWidget,
  onWidget,
  onCount,
  onMoveUp,
  onMoveDown,
  onTier,
  onRemove,
  onOffset,
  missingCost,
  productValue,
  slotBuyPrice,
  statMap,
  outputType,
  onCraft,
  onMeta,
  uexStatus,
  bpMissing,
  inSet = false,
  onTakeOut = null,
}: {
  r: ResolvedEntry;
  alloc: EntryAllocation;
  /** name of the open footer widget, or null */
  openWidget: string | null;
  onWidget: (w: string | null) => void;
  onCount: (count: number) => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onTier: (tier: number) => void;
  onRemove: () => void;
  onOffset: (slotOrdinal: number, subjectUuid: string, offset: number) => void;
  missingCost: (
    alloc: EntryAllocation,
    at?: (ordinal: number) => { quality: number; missing: number },
  ) => { total: number; unknown: boolean; lines: string[] };
  productValue: (r: ResolvedEntry, quality: number) => number | null;
  slotBuyPrice: (subjectUuid: string, quality: number) => number | null;
  /** the output item's base stats (grp|key → row) — absolute values */
  statMap: Map<string, ItemStatRow> | undefined;
  /** the output item's raw type — guns resolve their keys differently */
  outputType: string | null;
  onCraft: () => void;
  /** 071: the wish's note, UEX switch and minimum (a set's are on its header) */
  onMeta: (patch: WishMeta) => void;
  uexStatus: UexWishStatus | undefined;
  /** the blueprint is not marked Owned — you cannot start this craft */
  bpMissing: boolean;
  /** a piece of a set (048): accent edge, and it can be taken out */
  inSet?: boolean;
  onTakeOut?: (() => void) | null;
}) {
  const cost = missingCost(alloc);
  const value = productValue(r, alloc.productQuality);
  // the property value shown after the name follows the hovered
  // chevron; at rest it sits on the best fulfillable tier
  const [hoverStep, setHoverStep] = useState<{ ordinal: number; quality: number } | null>(null);
  const totalValue = value === null ? null : value * r.row.count;
  // Buying the item crafted vs buying its missing mats — like for
  // like (067). The market prices a crafted item by BRACKET ("950+"),
  // and a bracket's listings are mostly made of mats near its floor;
  // setting that against mats at the range's top (q1000) compares a
  // cheap item with the dearest mats. So the mats are priced at the
  // cheapest step of the range whose product still sells for the same
  // price as the target's — the item that listing actually is.
  const fair = (() => {
    let best = cost;
    let bestStep: number | null = null;
    for (const c of alloc.clicks ?? []) {
      if (productValue(r, c.productQuality) !== value) continue;
      const byOrdinal = new Map(c.slots.map((s) => [s.ordinal, s]));
      const at = missingCost(alloc, (ordinal) => {
        const s = byOrdinal.get(ordinal);
        return s ? { quality: s.quality, missing: s.missing } : { quality: 0, missing: 0 };
      });
      // a step with a price missing where the target has one would
      // only look cheaper for knowing less
      if (at.unknown && !cost.unknown) continue;
      if (at.total < best.total) {
        best = at;
        bestStep = c.productQuality;
      }
    }
    return { cost: best, step: bestStep };
  })();
  const buyBeats =
    value !== null && fair.cost.total > 0 && value * r.row.count < fair.cost.total;

  const fmt = (qty: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(qty)} SCU` : `×${formatQty(qty)}`;

  // a click is as available as its scarcest slot
  const requiredByOrdinal = new Map(alloc.slots.map((s) => [s.ordinal, s.required]));
  const clickCoverage = (c: NonNullable<EntryAllocation['clicks']>[number]): number =>
    c.slots.length === 0
      ? 1
      : Math.min(
          ...c.slots.map((s) => {
            const req = requiredByOrdinal.get(s.ordinal) ?? 0;
            return req > 0 ? Math.min(1, s.usable / req) : 1;
          }),
        );

  const presetState = r.preset ? { presetId: r.preset.id } : undefined;
  const [noteEditing, setNoteEditing] = useState(false);
  return (
    <article className={inSet ? `${styles.card} ${styles.cardInSet}` : styles.card}>
      <header className={styles.cardHead}>
        {/* both links open the blueprint with THIS wish's preset loaded
            (not the starred one) — the way back to what the wish targets */}
        <Link
          className={styles.cardName}
          to={`/crafting/${r.row.blueprint_uuid}`}
          state={presetState}
        >
          {r.outputName}
        </Link>
        {bpMissing && (
          <span
            className={styles.bpWarn}
            title="blueprint not owned — unlock it in game (and mark it Owned on Crafting) before this can be crafted"
          >
            ⚠
          </span>
        )}
        {r.preset ? (
          <Link
            className={`${styles.presetChip} ${styles.presetChipLink}`}
            to={`/crafting/${r.row.blueprint_uuid}`}
            state={presetState}
            title="open this preset on the blueprint's page"
          >
            {r.preset.name}
          </Link>
        ) : (
          <span className={styles.presetChip}>
            T3 baseline
            {r.presetGone && <span className={styles.presetGone}> · linked preset gone</span>}
          </span>
        )}
        <span
          className={inSet ? `${styles.counter} ${styles.counterOff}` : styles.counter}
          title={inSet ? 'a set is counted on its header — take the piece out to count it alone' : undefined}
        >
          <button
            className={styles.counterBtn}
            disabled={inSet || r.row.count <= 1}
            onClick={() => onCount(r.row.count - 1)}
          >
            −
          </button>
          ×{r.row.count}
          <button className={styles.counterBtn} disabled={inSet} onClick={() => onCount(r.row.count + 1)}>
            +
          </button>
        </span>
        {r.row.crafted_count > 0 && (
          <span className={styles.craftedChip} title="crafted so far — the rest still allocates">
            ⚒ {r.row.crafted_count}/{r.row.count}
          </span>
        )}
        {r.mode === 'range' ? (
          <span className={styles.productSteps}>
            {/* the possible climbs only — a rung lights up when real
                stock covers it (no missing-mats projections; the old
                lead chevron padded gaps at the range minimum and lied) */}
            {alloc.clicks?.map((c) => {
                const ratio = clickCoverage(c);
                const covered = ratio >= 1;
                return (
                  <span key={c.click} className={styles.step}>
                    <span
                      className={covered ? styles.stepOk : styles.stepMiss}
                      title={c.slots.map((s) => `q${s.quality}`).join(' · ')}
                    >
                      q{c.productQuality}
                      {(covered || ratio > 0) && (
                        <span className={styles.stepTip}>
                          {covered ? '✓' : `${Math.round(ratio * 100)}%`}
                        </span>
                      )}
                    </span>
                  </span>
                );
              })}
          </span>
        ) : (
          <span className={styles.q}>q{alloc.productQuality}</span>
        )}
        <span className={styles.headControls}>
          {!inSet && r.row.note === null && !noteEditing && (
            <button
              className={styles.ctl}
              title="a short note on the wish — why it is here"
              onClick={() => setNoteEditing(true)}
            >
              + note
            </button>
          )}
          <button className={styles.ctl} disabled={!onMoveUp} onClick={onMoveUp ?? undefined}>
            ↑
          </button>
          <button
            className={styles.ctl}
            disabled={!onMoveDown}
            onClick={onMoveDown ?? undefined}
          >
            ↓
          </button>
          <select
            className={styles.tierSelect}
            value={r.row.tier}
            onChange={(e) => onTier(Number(e.target.value))}
          >
            {TIER_LABEL.map((label, t) => (
              <option key={t} value={t}>
                {label}
              </option>
            ))}
          </select>
          {onTakeOut && (
            <button
              className={styles.ctl}
              title="take this piece out of the set — it stays on the wishlist as its own entry"
              onClick={onTakeOut}
            >
              ⤴ out
            </button>
          )}
          <button className={styles.ctlDanger} title="remove from wishlist" onClick={onRemove}>
            ✕
          </button>
        </span>
      </header>
      {!inSet && (
        <NoteLine
          note={r.row.note}
          editing={noteEditing}
          onEditing={setNoteEditing}
          onSave={(n) => onMeta({ note: n })}
        />
      )}

      <div className={styles.slots}>
        {alloc.slots.map((s) => {
          const def = r.alloc.slots.find((d) => d.ordinal === s.ordinal)!;
          const meta = r.slotMeta.get(s.ordinal);
          // property value at a quality, as "+7.3%"
          const pctAt = (quality: number): string | null => {
            if (!meta || meta.segs.length === 0) return null;
            const m = evaluatePiecewise(meta.segs, quality);
            return m === null ? null : formatDelta(meta.key, modifierDelta(meta.key, m), 1);
          };
          // the item's ACTUAL stat with THIS slot at q and every sibling
          // moving the same property at its own fulfillable tier — two
          // slots can share a property (the A03's Recoil Kick), so the
          // real number is the sum, applied to the output's base stat
          const deltaTotalAt = (q: number): number | null => {
            if (!meta) return null;
            let total = 0;
            for (const sib of alloc.slots) {
              const sm = r.slotMeta.get(sib.ordinal);
              if (!sm || sm.key !== meta.key || sm.segs.length === 0) continue;
              const sibDef = r.alloc.slots.find((d) => d.ordinal === sib.ordinal)!;
              const refQ =
                sib.ordinal === s.ordinal
                  ? q
                  : (bestFulfillableQuality(sibDef, sib) ?? sib.blendedQuality);
              const m = evaluatePiecewise(sm.segs, refQ);
              if (m === null) return null;
              total += modifierDelta(sm.key, m);
            }
            return total;
          };
          const statAt = (q: number): string | null => {
            if (!meta || meta.key === null) return null;
            const total = deltaTotalAt(q);
            return total === null ? null : statTextFor(outputType, meta.key, statMap, total);
          };
          // the * mark: this value hides more than it shows — the slot
          // moves several stats (a Riccite frame turns all three recoil
          // axes) or several materials move this one stat (item total)
          const multiEffect = (meta?.movedKeyCount ?? 0) > 1;
          const sharedProp =
            meta !== undefined &&
            meta.key !== null &&
            alloc.slots.filter((x) => r.slotMeta.get(x.ordinal)?.key === meta.key).length > 1;
          const markNote = [
            ...(multiEffect
              ? ['this material moves more than one stat — open the blueprint in Crafting for the full picture']
              : []),
            ...(sharedProp ? ['item total — more than one material moves this stat'] : []),
          ].join('; ');
          // the calculated value after the property name (QoL,
          // 2026-09-07): the best fulfillable tier's number at rest,
          // the hovered chevron's while pointing — keyed so the flash
          // animation replays on every transition
          const nameCellFor = (valQ: number | null, hovered: boolean) => {
            const pct = valQ !== null ? pctAt(valQ) : null;
            // the absolute stat leads when the base is mapped (46%,
            // 128 °C); the bare delta is the fallback
            const abs = valQ !== null ? statAt(valQ) : null;
            const shown = abs ?? pct;
            return (
              <span className={styles.slotName}>
                {/* the NAME may ellipsize under pressure; the value never */}
                <span className={styles.slotNameText}>
                  {s.name}
                  {meta?.propName && (
                    <span className={styles.slotProp}>
                      {' / '}
                      <TierMark tier={meta.tier} />
                      {meta.propName}
                    </span>
                  )}
                </span>
                {shown !== null && (
                  <span
                    key={`${valQ}|${hovered}`}
                    className={hovered ? styles.propValHover : styles.propVal}
                    title={
                      (hovered ? `at q${valQ}` : `at q${valQ} — the best fulfillable tier`) +
                      (abs !== null && pct !== null ? ` · Δ ${pct}` : '') +
                      (markNote ? ` · ${markNote}` : '')
                    }
                  >
                    {shown}
                    {markNote && <sup className={styles.propMark}>*</sup>}
                  </span>
                )}
              </span>
            );
          };
          if (def.max <= def.min) {
            return (
              <div key={s.ordinal} className={styles.slotRow}>
                {nameCellFor(s.missing > 0 ? null : s.targetQuality, false)}
                <span className={styles.slotTarget}>q{s.targetQuality}</span>
                <span className={styles.slotHave}>
                  {fmt(s.reservedTotal, s.unit)} / {fmt(s.required, s.unit)}
                </span>
                <span className={s.missing > 0 ? styles.slotMissing : styles.slotOk}>
                  {s.missing > 0 ? `missing ${fmt(s.missing, s.unit)}` : 'stocked'}
                </span>
              </div>
            );
          }
          // ranged slot: the chevron ladder — one step per snap stop,
          // lowest quality first, with the property value AT the stop.
          // ✓ = stock exactly at this tier covers it; gray ✗ = covered
          // only by higher-quality stock jumping down; partial stops
          // carry a coin whose popover prices the remainder in buyable
          // quantities (0.02 SCU is rarely a thing you can buy). A "Σ"
          // chevron is the fabricator's calculated mix — the blend
          // quality of the reserved pile, sorted into place.
          const dyn = dynamicStep(def, s);
          const steps = slotSteps(def, s);
          const ladder: Array<
            | { kind: 'stop'; quality: number; st: SlotStep }
            | { kind: 'calc'; quality: number; dyn: DynamicStep }
          > = [
            ...steps.map((st) => ({ kind: 'stop' as const, quality: st.quality, st })),
            ...(dyn ? [{ kind: 'calc' as const, quality: dyn.quality, dyn }] : []),
          ].sort((a, b) => a.quality - b.quality || (a.kind === 'calc' ? 1 : -1));
          const bestQ = bestFulfillableQuality(def, s);
          const hovered = hoverStep !== null && hoverStep.ordinal === s.ordinal;
          const hoverFor = (quality: number) => ({
            onMouseEnter: () => setHoverStep({ ordinal: s.ordinal, quality }),
            onMouseLeave: () => setHoverStep(null),
          });
          return (
            <div key={s.ordinal} className={styles.slotRowRange}>
              {nameCellFor(hovered ? hoverStep.quality : bestQ, hovered)}
              <span className={styles.steps}>
                {ladder.map((step) => {
                  if (step.kind === 'calc') {
                    const { dyn: d } = step;
                    const full = d.coverage >= 1;
                    // Σ means AVERAGED — a single-quality pile that merely
                    // sits off the ladder is literal stock, not a calc
                    const mixed = d.mix.length > 1;
                    const propPct = pctAt(d.quality);
                    const mixText = d.mix
                      .map((m) => `${fmt(m.qty, s.unit)} q${m.quality}`)
                      .join(' + ');
                    return (
                      <span key="calc" className={styles.step}>
                        <span
                          className={full ? styles.stepNow : styles.stepPart}
                          {...hoverFor(d.quality)}
                          title={
                            (mixed
                              ? `calculated — the fabricator averages the reserved mix: ${mixText} → q${d.quality}`
                              : `the reserve sits entirely at q${d.quality}, off the preset's ladder`) +
                            (full
                              ? ''
                              : ` — ${fmt(s.reservedTotal, s.unit)} of ${fmt(s.required, s.unit)} reserved`)
                          }
                        >
                          {mixed ? 'Σ' : ''}q{d.quality}
                          {propPct ? ` → ${propPct}` : ''}
                          {/* a Σ is always backed by real stock — never ✗ */}
                          <span className={styles.stepTip}>
                            {full ? '✓' : `${Math.round(d.coverage * 100)}%`}
                          </span>
                        </span>
                      </span>
                    );
                  }
                  const { st } = step;
                  const covered = st.missing <= 0;
                  // the fully-reservable mix climbs PAST lower stops —
                  // they're green (progress made), even when their own
                  // bracket is thin or empty
                  const surpassed =
                    !covered && dyn !== null && dyn.coverage >= 1 && st.quality <= dyn.quality;
                  // in-progress = this stop's OWN bracket holds reserved
                  // stock; its percent is the contribution to the mix,
                  // not cumulative coverage (that's the Σ's business)
                  const partial = !covered && st.reservedAt > 0;
                  const price = covered || surpassed ? null : slotBuyPrice(s.subjectUuid, st.quality);
                  const propPct = pctAt(st.quality);
                  const sharePct =
                    s.required > 0
                      ? Math.round(Math.min(1, st.reservedAt / s.required) * 100)
                      : 100;
                  return (
                    <span key={st.quality} className={styles.step}>
                      <span
                        className={
                          covered || surpassed
                            ? styles.stepOk
                            : partial
                              ? styles.stepPart
                              : styles.stepMiss
                        }
                        {...hoverFor(st.quality)}
                        title={
                          covered
                            ? st.anchored
                              ? `q${st.quality} — stock covers this stop (${fmt(st.usable, s.unit)} usable)`
                              : `q${st.quality} — covered by higher-quality stock; none of the reserve sits exactly at q${st.quality}`
                            : surpassed
                              ? `q${st.quality} — the mix crafts past this stop (Σq${dyn.quality}); ` +
                                (st.reservedAt > 0
                                  ? `${fmt(st.reservedAt, s.unit)} of it reserved at this tier`
                                  : 'nothing reserved at this tier')
                              : `q${st.quality} — ${fmt(st.reservedAt, s.unit)} reserved at this tier; ` +
                                `${fmt(st.usable, s.unit)} of ${fmt(s.required, s.unit)} usable toward the stop` +
                                (price === null
                                  ? '; no market price for this bracket'
                                  : '')
                        }
                      >
                        q{st.quality}
                        {propPct ? ` → ${propPct}` : ''}
                        {covered ? (
                          // covered is binary territory: ✓/✗, never a
                          // percent — a covered stop needs no progress bar
                          st.anchored ? (
                            <span className={styles.stepTip}>✓</span>
                          ) : (
                            <span className={styles.stepTipX}>✗</span>
                          )
                        ) : surpassed ? (
                          st.reservedAt > 0 ? (
                            // percent keeps the incomplete-step amber, the
                            // chevron's green says the mix moved past it
                            <span className={styles.stepTipWarn}>{sharePct}%</span>
                          ) : (
                            <span className={styles.stepTipX}>✗</span>
                          )
                        ) : (
                          partial && (
                            <span className={styles.stepTip}>{sharePct}%</span>
                          )
                        )}
                      </span>
                      {!covered && price !== null && (
                        <span className={styles.pricePop} role="tooltip">
                          <span className={styles.popRowMain}>
                            <span>{fmt(st.missing, s.unit)}</span>
                            <span>{formatAuec(price * st.missing)}</span>
                          </span>
                          {(s.unit === 'scu' ? [0.1, 0.5, 1] : [1]).map((q) => (
                            <span key={q} className={styles.popRow}>
                              <span>{s.unit === 'scu' ? `${q} SCU` : `×${q}`}</span>
                              <span>{formatAuec(price * q)}</span>
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  );
                })}
              </span>
              {/* the ladder carries per-tier availability — only the
                  recipe's required amount is meaningful here */}
              <span className={styles.slotHave}>{fmt(s.required, s.unit)}</span>
            </div>
          );
        })}
      </div>

      <footer className={styles.cardFoot}>
        <span
          className={cost.total > 0 ? styles.costWarn : styles.costOk}
          title={
            cost.lines.length > 0
              ? `What is missing, priced at each slot's target quality (the top of a range):\n${cost.lines.join('\n')}`
              : undefined
          }
        >
          {cost.total > 0
            ? `missing ≈ ${formatAuec(cost.total)} aUEC${cost.unknown ? ' (+unpriced)' : ''}`
            : cost.unknown
              ? 'missing mats unpriced'
              : 'fully stocked'}
        </span>
        <span className={styles.value}>
          {totalValue !== null
            ? `product ≈ ${formatAuec(totalValue)} aUEC${r.row.count > 1 ? ` (×${r.row.count})` : ''}`
            : 'no product price'}
        </span>
        {buyBeats && (
          <span
            className={styles.buyBadge}
            title={
              `Buying the missing materials (≈ ${formatAuec(fair.cost.total)} aUEC) costs more than buying the finished item crafted (≈ ${formatAuec(totalValue ?? 0)} aUEC).` +
              (fair.step !== null
                ? ` Compared like for like: the materials are priced for the cheapest craft that sells at the same price (a q${fair.step} item), not for the top of your range.`
                : '') +
              `\n${fair.cost.lines.join('\n')}`
            }
          >
            buying crafted beats buying mats
          </span>
        )}
        {!inSet && (
          <UexControls
            on={r.row.uex}
            minStock={r.row.uex_min_stock}
            status={uexStatus}
            onMeta={onMeta}
            what="item"
          />
        )}
        {/* actuator: fixed label, only the chevron breathes; a second
            press (or the widget's ✕) closes */}
        <button
          className={styles.expandBtn}
          onClick={() => onWidget(openWidget === 'priorities' ? null : 'priorities')}
        >
          material priorities {openWidget === 'priorities' ? '▴' : '▾'}
        </button>
        <button
          className={styles.craftBtn}
          title="craft this entry — pick a location in the dialog"
          onClick={onCraft}
        >
          ⚒ Craft
        </button>
      </footer>

      {openWidget === 'priorities' && (
        <div className={styles.widget}>
          <div className={styles.widgetHead}>
            <span className={styles.widgetTitle}>material priorities</span>
            <span className={styles.widgetHint}>
              higher claims its material first — within this tier
            </span>
            <button
              className={styles.widgetClose}
              title="close"
              onClick={() => onWidget(null)}
            >
              ✕
            </button>
          </div>
          {r.alloc.slots.map((s) => {
            // per-slot sliders (00034): the prop name tells twin
            // material slots apart (FR-76's Stileron × 2)
            const slotMeta = r.slotMeta.get(s.ordinal);
            const prop = slotMeta?.propName;
            return (
              <label key={s.ordinal} className={styles.offsetRow}>
                <span className={styles.offsetName}>
                  {s.name}
                  {prop && (
                    <span className={styles.slotProp}>
                      {' / '}
                      <TierMark tier={slotMeta!.tier} />
                      {prop}
                    </span>
                  )}
                </span>
                <OffsetSlider
                  value={Math.max(-5, Math.min(5, s.offset))}
                  onCommit={(n) => onOffset(s.ordinal, s.subjectUuid, n)}
                />
              </label>
            );
          })}
        </div>
      )}
    </article>
  );
}

/**
 * The one-line note of a wish or a set (071): notice styled, under the
 * header's separator. A click edits it in place; emptied, it is gone.
 */
export function NoteLine({
  note,
  editing,
  onEditing,
  onSave,
}: {
  note: string | null;
  editing: boolean;
  onEditing: (on: boolean) => void;
  onSave: (note: string | null) => void;
}) {
  const [text, setText] = useState(note ?? '');
  useEffect(() => {
    if (editing) setText(note ?? '');
  }, [editing, note]);
  if (!editing) {
    return note === null ? null : (
      <button className={styles.noteLine} title="edit the note" onClick={() => onEditing(true)}>
        {note}
      </button>
    );
  }
  const commit = () => {
    const next = text.trim().slice(0, NOTE_MAX) || null;
    if (next !== note) onSave(next);
    onEditing(false);
  };
  return (
    <span className={styles.noteEdit}>
      <input
        className={styles.noteInput}
        autoFocus
        maxLength={NOTE_MAX}
        placeholder="a short note — for my guardian, for trade on UEX…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') onEditing(false);
        }}
      />
      <span className={styles.noteCount}>
        {text.length}/{NOTE_MAX}
      </span>
    </span>
  );
}

/**
 * A wish made for UEX (071): the switch, the minimum to keep in stock,
 * and what stands behind it right now — how many the reserved
 * materials can make (counted as available on the fed listing) and how
 * many finished ones are in the Stash.
 */
export function UexControls({
  on,
  minStock,
  status,
  onMeta,
  what,
}: {
  on: boolean;
  minStock: number | null;
  status: UexWishStatus | undefined;
  onMeta: (patch: WishMeta) => void;
  what: 'item' | 'set';
}) {
  const [text, setText] = useState(minStock === null ? '' : String(minStock));
  // resync when the server value changes underneath
  useEffect(() => setText(minStock === null ? '' : String(minStock)), [minStock]);
  const commit = () => {
    const n = Math.min(9999, Math.floor(Number(text)));
    const next = text.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : n;
    setText(next === null ? '' : String(next));
    if (next !== minStock) onMeta({ uex_min_stock: next });
  };
  const many = what === 'set' ? 'sets' : 'items';
  return (
    <span className={styles.uexBox}>
      <Switch
        checked={on}
        onChange={(v) => onMeta({ uex: v })}
        title={
          `Made for sale on UEX: the ${many} the reserved materials can make count as available on the fed ` +
          `listing of this ${what}, at the exact quality the craft comes out at.`
        }
      >
        UEX
      </Switch>
      {on && (
        <>
          <label
            className={styles.uexMin}
            title={`Finished ${many} to keep in the Stash. Under it, a notice on every page reminds to craft. Empty = no minimum.`}
          >
            min
            <input
              className={styles.uexMinInput}
              inputMode="numeric"
              placeholder="—"
              value={text}
              onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
          </label>
          {status && (
            <span
              className={status.short > 0 ? styles.uexShort : styles.uexStatus}
              title={
                `${status.craftable} craftable from the reserved materials` +
                (status.quality !== null ? ` at q${status.quality}` : '') +
                `; ${status.stock} finished in the Stash` +
                (status.minStock !== null && status.stock < status.minStock
                  ? ` — under the minimum of ${status.minStock}` +
                    (status.short > 0 ? `, craft ${status.short}` : ', and nothing can be crafted yet')
                  : '') +
                (what === 'set' && status.craftable > 0 && status.stashSet === null
                  ? '. No Stash set lists these pieces at these qualities yet, so no listing is fed — a set craft makes one.'
                  : what === 'set' && status.stashSet
                    ? `. Added to the listing fed by the Stash set “${status.stashSet}”.`
                    : '')
              }
            >
              {status.craftable} craftable
              {status.quality !== null && ` q${status.quality}`} · {status.stock} in stock
              {status.short > 0 && ` · craft ${status.short}`}
            </span>
          )}
        </>
      )}
    </span>
  );
}
