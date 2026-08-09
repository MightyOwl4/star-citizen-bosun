/**
 * Wishlist (feature 015): the crafting planning surface. Entries are
 * blueprint × count × a LIVE preset link, ordered inside three
 * importance tiers. Allocation is global — every entry competes for
 * the same stock per material in (offset DESC, tier, position) order —
 * and pricing answers both "what does the gap cost to buy" and "what
 * is the product worth", per click for range presets.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useLocations,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { evaluatePiecewise, signedPct } from '@/lib/craftQuality';
import { buildSlotMeta, type SlotMeta } from '@/lib/slotMeta';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { useCommodityAverages, useMarketAverages } from '@/lib/api/prices';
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
import { displayMaterialName } from '@/lib/elementCodes';
import { formatQty } from '@/lib/quantity';
import {
  buildPriceBook,
  resolveBuyPrice,
  resolveSellPrice,
} from '@/lib/trade';
import {
  allocateWishlist,
  dynamicStep,
  planEntryCrafts,
  slotSteps,
  uniqueItemByCommodity,
  type AllocEntry,
  type AllocSlot,
  type DynamicStep,
  type EntryAllocation,
  type SlotStep,
  type StockRow,
} from '@/lib/wishlistAllocation';
import { WishlistCraftDialog } from './WishlistCraftDialog';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import styles from './WishlistPage.module.scss';

const TIER_LABEL = ['must have', 'desired', 'nice to have'] as const;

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
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const blueprintsQ = useBlueprints(versionId);
  const itemsQ = useItems(versionId);
  const materialsQ = useMaterials(versionId);
  const slotsQ = useBlueprintSlots(versionId);
  const optionsQ = useSlotOptions(versionId);
  const modifiersQ = useSlotModifiers(versionId);
  const propertiesQ = useCraftingProperties(versionId);
  const tiersQ = useAllQualityTiers(versionId);
  const holdingsQ = useHoldings();
  const wishlistQ = useWishlist();
  const presetsQ = useAllPresets();
  const marketQ = useMarketAverages();
  const commodityQ = useCommodityAverages();
  const locationsQ = useLocations(versionId);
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
  // hard refresh paints in waves (cards → mats → chevrons) as each
  // query lands — gate the whole page until the heavy lifting is done;
  // warm-cache navigation never sees the spinner
  const calculating = [
    blueprintsQ, itemsQ, materialsQ, slotsQ, optionsQ, modifiersQ,
    propertiesQ, tiersQ, holdingsQ, wishlistQ, presetsQ, marketQ, commodityQ,
    locationsQ,
  ].some((q) => q.isPending);
  const update = useUpdateWishlistEntry();
  const swap = useSwapWishlistPositions();
  const remove = useRemoveWishlistEntry();
  const setOffset = useSetWishlistOffset();

  const book = useMemo(
    () => buildPriceBook(marketPrices, commodityPrices),
    [marketPrices, commodityPrices],
  );
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const materialsByUuid = useMemo(
    () => new Map(materials.map((m) => [m.uuid, m])),
    [materials],
  );
  const commodityByItem = useMemo(
    () =>
      new Map(
        items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
      ),
    [items],
  );

  // tier stops keyed by the RAW ore (same linkage as the configurator)
  const stopsFor = useMemo(() => {
    const byMaterial = new Map<string, number[]>();
    for (const t of allTiers) {
      const list = byMaterial.get(t.material_uuid) ?? [];
      list.push(t.quality_value);
      byMaterial.set(t.material_uuid, list);
    }
    for (const list of byMaterial.values()) list.sort((a, b) => a - b);
    const rawByRefined = new Map(
      materials
        .filter((m) => m.refines_to_uuid !== null)
        .map((m) => [m.refines_to_uuid!, m.uuid]),
    );
    return (subjectUuid: string, isItem: boolean): number[] => {
      const commodity = isItem ? commodityByItem.get(subjectUuid) : undefined;
      const uuid = commodity ?? subjectUuid;
      const synced = byMaterial.get(rawByRefined.get(uuid) ?? uuid);
      if (synced && synced.length > 0) return synced;
      // curated vocab polyfills materials the wiki has no tier data for
      const name = materialsByUuid.get(uuid)?.name;
      const curated = name ? curatedQualityTiers(name) : null;
      return curated?.map((t) => t.value) ?? [];
    };
  }, [allTiers, materials, commodityByItem, materialsByUuid]);

  const resolved = useMemo<ResolvedEntry[]>(() => {
    if (!wishlist) return [];
    const presetById = new Map(presets.map((p) => [p.id, p]));
    const defaultByItem = new Map(
      presets.filter((p) => p.is_default).map((p) => [p.item_uuid, p]),
    );
    // per-SLOT offsets (00034) — ordinal-keyed within the entry
    const offsetsByEntry = new Map<number, Map<number, number>>();
    for (const o of wishlist.offsets) {
      const rec = offsetsByEntry.get(o.entry_id) ?? new Map<number, number>();
      rec.set(o.slot_ordinal, o.priority_offset);
      offsetsByEntry.set(o.entry_id, rec);
    }

    const propNameByKey = new Map(properties.map((p) => [p.key, p.name ?? p.key]));
    return wishlist.entries.flatMap((row) => {
      const bp = blueprints.find((b) => b.uuid === row.blueprint_uuid);
      if (!bp) return [];
      const slotMeta = buildSlotMeta(bp.uuid, slots, modifiers, propNameByKey);
      const output = itemsByUuid.get(bp.output_item_uuid);
      const linked = row.preset_id !== null ? (presetById.get(row.preset_id) ?? null) : null;
      const preset = linked ?? defaultByItem.get(bp.output_item_uuid) ?? null;
      const presetGone = row.preset_id !== null && linked === null;
      const mode: 'precise' | 'range' = preset?.mode ?? 'precise';

      const allocSlots: AllocSlot[] = slots
        .filter((s) => s.blueprint_uuid === bp.uuid)
        .sort((a, b) => a.ordinal - b.ordinal)
        .flatMap((s) => {
          const option =
            options.find(
              (o) => o.blueprint_uuid === bp.uuid && o.slot_ordinal === s.ordinal,
            ) ?? null;
          if (!option) return [];
          const subjectUuid = option.material_uuid ?? option.item_uuid!;
          const isItem = option.material_uuid === null;
          const stops = stopsFor(subjectUuid, isItem);
          const minQuality = option.min_quality ?? 0;
          // preset value → precise or [min,max]; fallback = the T3
          // baseline (the configurator's default)
          const v = preset?.values.get(s.ordinal);
          const t3 = stops[3] ?? stops[stops.length - 1] ?? 500;
          const lo = Math.max(minQuality, v?.min ?? t3);
          const hi = mode === 'range' && v?.max != null ? Math.max(lo, v.max) : lo;
          const name = isItem
            ? (itemsByUuid.get(subjectUuid)?.name ?? '(unknown)')
            : displayMaterialName(materialsByUuid.get(subjectUuid)?.name ?? '(unknown)');
          return [
            {
              ordinal: s.ordinal,
              subjectUuid,
              name,
              qtyPerUnit: option.quantity,
              unit: option.kind === 'item' ? ('count' as const) : ('scu' as const),
              min: lo,
              max: hi,
              stops,
              offset: offsetsByEntry.get(row.id)?.get(s.ordinal) ?? 0,
            },
          ];
        });

      return [
        {
          row,
          outputItemUuid: bp.output_item_uuid,
          outputName: output?.name ?? '(unknown item)',
          preset,
          presetGone,
          mode,
          slotMeta,
          alloc: {
            id: row.id,
            tier: row.tier,
            position: row.position,
            count: row.count,
            slots: allocSlots,
          },
        },
      ];
    });
  }, [wishlist, presets, blueprints, slots, options, modifiers, properties, itemsByUuid, materialsByUuid, stopsFor]);

  // gem holdings live under the commodity material's uuid while the
  // blueprint slot claims the gem ITEM — re-key them into the slots'
  // subject space or the allocator never sees them
  const itemByCommodity = useMemo(() => uniqueItemByCommodity(items), [items]);
  const stock = useMemo<StockRow[]>(
    () =>
      holdings.map((h) => ({
        id: h.id,
        subjectUuid:
          h.material_uuid !== null
            ? (itemByCommodity.get(h.material_uuid) ?? h.material_uuid)
            : h.item_uuid!,
        quality: h.quality,
        quantity: Number(h.quantity),
      })),
    [holdings, itemByCommodity],
  );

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
      (locationsQ.data ?? []).filter(
        (l) => l.has_storage && !l.name.includes('PLACEHOLDER'),
      ),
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

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  if (calculating) {
    return (
      <div className={styles.page}>
        <div className={styles.loading} role="status">
          <span className={styles.spinner} aria-hidden />
          <span className={styles.loadingLabel}>calculating …</span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <p className={styles.priceWarn}>
        <strong>Unreliable pricing</strong> — the UEX integration is in
        its early days. Read every aUEC figure as a rumour, not a quote.
      </p>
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
                craftable={planEntryCrafts(r.alloc, allocations.get(r.row.id)!).length}
                onCraft={() => setCraftFor(r.row.id)}
              />
            ))}
          </section>
        ),
      )}

      {craftFor !== null &&
        (() => {
          const r = resolved.find((x) => x.row.id === craftFor);
          if (!r) return null;
          return (
            <WishlistCraftDialog
              itemName={itemsByUuid.get(r.outputItemUuid)?.name ?? '(unknown item)'}
              itemUuid={r.outputItemUuid}
              units={planEntryCrafts(r.alloc, allocations.get(r.row.id)!)}
              storageLocations={storageLocations}
              recordedBuild={version?.build ?? ''}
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
  craftable,
  onCraft,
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
  /** units craftable at exact pinned qualities from current stock */
  craftable: number;
  onCraft: () => void;
}) {
  const cost = missingCost(alloc);
  const value = productValue(r, alloc.productQuality);
  const totalValue = value === null ? null : value * r.row.count;
  // per-unit craft gap vs buying the item outright
  const buyBeats =
    value !== null && cost.total > 0 && value * r.row.count < cost.total;

  const fmt = (qty: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(qty)} SCU` : `×${formatQty(qty)}`;

  // "what could I craft right now": the blend with missing units
  // counted at their range MINIMUM (the honest floor), per slot, then
  // the plain craft-model mean
  const currentQuality = (() => {
    if (alloc.slots.length === 0) return 0;
    const perSlot = alloc.slots.map((s) => {
      const def = r.alloc.slots.find((d) => d.ordinal === s.ordinal)!;
      if (s.required <= 0) return def.min;
      const sum =
        s.reserved.reduce((acc, x) => acc + x.quality * x.qty, 0) + s.missing * def.min;
      return Math.round(sum / s.required);
    });
    return Math.round(perSlot.reduce((a, b) => a + b, 0) / perSlot.length);
  })();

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
        {r.mode === 'range' ? (
          <span className={styles.productSteps}>
            {/* the "now" chevron leads the ladder — same shape, green:
                what the stock crafts today */}
            <span className={styles.step}>
              <span
                className={styles.stepNow}
                title="craftable right now — missing materials counted at their range minimum"
              >
                q{currentQuality}
              </span>
            </span>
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
          <button
            className={styles.ctl}
            disabled={craftable === 0}
            title={
              craftable > 0
                ? `craft up to ×${craftable} at exact pinned qualities`
                : 'nothing craftable at exact qualities from current stock'
            }
            onClick={onCraft}
          >
            ⚒
          </button>
          <button className={styles.ctlDanger} title="remove from wishlist" onClick={onRemove}>
            ✕
          </button>
        </span>
      </header>

      <div className={styles.slots}>
        {alloc.slots.map((s) => {
          const def = r.alloc.slots.find((d) => d.ordinal === s.ordinal)!;
          const meta = r.slotMeta.get(s.ordinal);
          const nameCell = (
            <span className={styles.slotName}>
              {s.name}
              {meta?.propName && (
                <span className={styles.slotProp}> / {meta.propName}</span>
              )}
            </span>
          );
          // property value at a quality, as "+7.3%"
          const pctAt = (quality: number): string | null => {
            if (!meta || meta.segs.length === 0) return null;
            const m = evaluatePiecewise(meta.segs, quality);
            return m === null ? null : signedPct((m - 1) * 100, 1);
          };
          if (def.max <= def.min) {
            return (
              <div key={s.ordinal} className={styles.slotRow}>
                {nameCell}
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
          const ladder: Array<
            | { kind: 'stop'; quality: number; st: SlotStep }
            | { kind: 'calc'; quality: number; dyn: DynamicStep }
          > = [
            ...slotSteps(def, s).map((st) => ({ kind: 'stop' as const, quality: st.quality, st })),
            ...(dyn ? [{ kind: 'calc' as const, quality: dyn.quality, dyn }] : []),
          ].sort((a, b) => a.quality - b.quality || (a.kind === 'calc' ? 1 : -1));
          return (
            <div key={s.ordinal} className={styles.slotRowRange}>
              {nameCell}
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
            const prop = r.slotMeta.get(s.ordinal)?.propName;
            return (
              <label key={s.ordinal} className={styles.offsetRow}>
                <span className={styles.offsetName}>
                  {s.name}
                  {prop && <span className={styles.slotProp}> / {prop}</span>}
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
