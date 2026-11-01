/**
 * Wishlist (feature 015): the crafting planning surface. Entries are
 * blueprint × count × a LIVE preset link, ordered inside three
 * importance tiers. Allocation is global — every entry competes for
 * the same stock per material in (offset DESC, tier, position) order —
 * and pricing answers both "what does the gap cost to buy" and "what
 * is the product worth", per click for range presets.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { sinceFocusSync } from '@/lib/query';
import { Link, Navigate, NavLink, useParams } from 'react-router';
import { useArchiveWishlistEntry } from '@/lib/api/craftLog';
import { CraftLogView } from './CraftLogView';
import { useGameVersion } from '@/app/gameVersion';
import { Loading } from '@/components/Loading/Loading';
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
  useRemoveWishlistEntry,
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
import { WishlistCraftDialog } from './WishlistCraftDialog';
import styles from './WishlistPage.module.scss';

const TIER_LABEL = ['must have', 'desired', 'nice to have'] as const;
const TABS = ['plan', 'log'] as const;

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
  ): { total: number; unknown: boolean } => {
    let total = 0;
    let unknown = false;
    for (const s of alloc.slots) {
      const c = at ? at(s.ordinal) : { quality: s.targetQuality, missing: s.missing };
      if (c.missing <= 0) continue;
      const p = resolveBuyPrice(book, buyUuids(s.subjectUuid), c.quality);
      if (p.unitPrice === null) unknown = true;
      else total += p.unitPrice * c.missing;
    }
    return { total: Math.round(total), unknown };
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
    update.mutate({ id: r.row.id, tier, position: Math.max(-1, ...positions) + 1 });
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
      {byTier.map((list, tier) =>
        list.length === 0 ? null : (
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
            {list.map((r, i) => (
              <EntryCard
                key={r.row.id}
                r={r}
                alloc={allocations.get(r.row.id)!}
                openWidget={openWidgets.get(r.row.id) ?? null}
                onWidget={(w) => setWidget(r.row.id, w)}
                onCount={(count) => update.mutate({ id: r.row.id, count })}
                onMoveUp={i > 0 ? () => move(list, i, -1) : null}
                onMoveDown={i < list.length - 1 ? () => move(list, i, 1) : null}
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
                bpMissing={bpFlags !== undefined && bpFlags.get(r.row.blueprint_uuid)?.owned !== true}
              />
            ))}
          </section>
        ),
      )}

      {(() => {
        // fulfilled wishes: closed entries reserve nothing and rest here
        const closed = (wishlist?.entries ?? []).filter(
          (e) => e.count - e.crafted_count <= 0,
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
                    title="wish one more — reopens the entry"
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
  bpMissing,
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
  ) => { total: number; unknown: boolean };
  productValue: (r: ResolvedEntry, quality: number) => number | null;
  slotBuyPrice: (subjectUuid: string, quality: number) => number | null;
  /** the output item's base stats (grp|key → row) — absolute values */
  statMap: Map<string, ItemStatRow> | undefined;
  /** the output item's raw type — guns resolve their keys differently */
  outputType: string | null;
  onCraft: () => void;
  /** the blueprint is not marked Owned — you cannot start this craft */
  bpMissing: boolean;
}) {
  const cost = missingCost(alloc);
  const value = productValue(r, alloc.productQuality);
  // the property value shown after the name follows the hovered
  // chevron; at rest it sits on the best fulfillable tier
  const [hoverStep, setHoverStep] = useState<{ ordinal: number; quality: number } | null>(null);
  const totalValue = value === null ? null : value * r.row.count;
  // per-unit craft gap vs buying the item outright
  const buyBeats =
    value !== null && cost.total > 0 && value * r.row.count < cost.total;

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

  return (
    <article className={styles.card}>
      <header className={styles.cardHead}>
        <Link className={styles.cardName} to={`/crafting/${r.row.blueprint_uuid}`}>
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
        <span className={styles.presetChip}>
          {r.preset ? r.preset.name : 'T3 baseline'}
          {r.presetGone && <span className={styles.presetGone}> · linked preset gone</span>}
        </span>
        <span className={styles.counter}>
          <button
            className={styles.counterBtn}
            disabled={r.row.count <= 1}
            onClick={() => onCount(r.row.count - 1)}
          >
            −
          </button>
          ×{r.row.count}
          <button className={styles.counterBtn} onClick={() => onCount(r.row.count + 1)}>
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
          <button className={styles.ctlDanger} title="remove from wishlist" onClick={onRemove}>
            ✕
          </button>
        </span>
      </header>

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
        <span className={cost.total > 0 ? styles.costWarn : styles.costOk}>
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
          <span className={styles.buyBadge} title="the missing mats cost more than the product's market price — buying may beat crafting">
            buying beats crafting
          </span>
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
