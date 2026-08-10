import { useMemo, useState, type ReactNode } from 'react';
import { Navigate, NavLink, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
  useBlueprintSlots,
  useItems,
  useLocations,
  useMaterials,
  useSlotOptions,
} from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
} from '@/lib/api/materials';
import { useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { allocateWishlist } from '@/lib/wishlistAllocation';
import {
  buildAllocEntries,
  holdingsToStock,
  makeStopsFor,
  reservedByHolding,
} from '@/lib/wishlistResolve';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useTransits } from '@/lib/api/logistics';
import { useRefineryOrders } from '@/lib/api/refinery';
import { BulkAddDialog } from './BulkAddDialog';
import { CraftingMaterialsView } from './CraftingMaterialsView';
import { LogisticsView } from './LogisticsView';
import { RefinementLogView } from './RefinementLogView';
import { RefineryOrdersPanel } from './RefineryOrdersPanel';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { round2 } from '@/lib/quantity';
import { usePreferences } from '@/app/settings';
import styles from './MaterialsPage.module.scss';

const TABS = ['holdings', 'logistics', 'refinement'] as const;
type Tab = (typeof TABS)[number];

export function MaterialsPage() {
  // second-tier navigation lives in the URL (/materials/<tab>) so a
  // refresh or shared link lands on the same tab
  const { tab: tabParam } = useParams();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isPending } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);

  const { data: refineryOrders = [] } = useRefineryOrders();
  // wishlist reservations (global — the allocator sees ALL holdings,
  // never the filtered view): what the plans have spoken for
  const { data: wishlistData } = useWishlist();
  const { data: allPresets = [] } = useAllPresets();
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: bpSlots = [] } = useBlueprintSlots(versionId);
  const { data: slotOptions = [] } = useSlotOptions(versionId);
  const reserved = useMemo(() => {
    if (!wishlistData) return new Map<number, number>();
    const entries = buildAllocEntries(
      wishlistData, allPresets, blueprints, bpSlots, slotOptions, items, materials,
      makeStopsFor(allTiers, materials, items),
    );
    const allocations = allocateWishlist(
      entries.map((e) => e.alloc),
      holdingsToStock(holdings, items),
    );
    return reservedByHolding(allocations);
  }, [wishlistData, allPresets, blueprints, bpSlots, slotOptions, items, materials, allTiers, holdings]);
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  // Only places with actual inventory storage (hangars/pads/freight
  // elevators — 00012) are valid for holdings; clinics etc. stay out,
  // as do the source's unnamed "<= PLACEHOLDER =>" records.
  const storageLocations = useMemo(
    () => locations.filter((l) => l.has_storage && !l.name.includes('PLACEHOLDER')),
    [locations],
  );

  // bulk add-holdings dialog (replaced the inline add form 2026-07-19)
  const [bulkOpen, setBulkOpen] = useState(false);

  // ---- filters (also scope the per-location dialog: it renders from
  // the filtered aggregation's entries)
  const [nameFilter, setNameFilter] = useState('');
  // set when the name came from picking a suggestion — renders as a
  // chip with ✕, same interaction as the location picker
  const [namePicked, setNamePicked] = useState<string | null>(null);
  const [filterLocQuery, setFilterLocQuery] = useState('');
  const [filterLocUuid, setFilterLocUuid] = useState<string | null>(null);
  const [qMin, setQMin] = useState('');
  const [qMax, setQMax] = useState('');
  // view preference, not a filter (survives "clear"): hide materials
  // with nothing held under the current filters — with a location
  // filter active this also hides everything stored only elsewhere.
  // Initial state comes from Settings → Preferences (off by default).
  const prefs = usePreferences();
  const [meaningfulOnly, setMeaningfulOnly] = useState(() => prefs.meaningfulRowsDefault);
  // off (default): reserved amounts ride along as locked second lines;
  // on: the table shows free stock only (inventory − reservations)
  const [excludeReserved, setExcludeReserved] = useState(false);

  const filteredHoldings = useMemo(() => {
    const min = qMin === '' ? null : Number(qMin);
    const max = qMax === '' ? null : Number(qMax);
    return holdings.filter((h) => {
      if (filterLocUuid && h.location_uuid !== filterLocUuid) return false;
      if (min !== null || max !== null) {
        // a quality range never matches quality-less holdings
        if (h.quality === null) return false;
        if (min !== null && h.quality < min) return false;
        if (max !== null && h.quality > max) return false;
      }
      return true;
    });
  }, [holdings, filterLocUuid, qMin, qMax]);

  const craftingRows = useMemo(() => {
    if (!excludeReserved) {
      return aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers, reserved);
    }
    const net = filteredHoldings.flatMap((h) => {
      const left = round2(Number(h.quantity) - (reserved.get(h.id) ?? 0));
      return left > 0 ? [{ ...h, quantity: left }] : [];
    });
    return aggregateCraftingMaterials(net, materials, items, allTiers);
  }, [filteredHoldings, materials, items, allTiers, reserved, excludeReserved]);
  // Word-start strictness: a FILTER for "iron" must match Iron, not
  // Stileron — unlike the typo-tolerant search boxes.
  const visibleRows = useMemo(() => {
    let rows = nameFilter.trim()
      ? craftingRows.filter(
          (r) =>
            fuzzyScore(nameFilter, displayMaterialName(r.material.name)) >=
            WORD_START_SCORE,
        )
      : craftingRows;
    if (meaningfulOnly) rows = rows.filter((r) => r.total > 0);
    return rows;
  }, [craftingRows, nameFilter, meaningfulOnly]);

  const nameSuggestions = useMemo(() => {
    if (!nameFilter.trim()) return [];
    const names = [...new Set(craftingRows.map((r) => displayMaterialName(r.material.name)))];
    return fuzzyFilter(nameFilter, names, (n) => n, 8, WORD_START_SCORE).filter(
      (n) => n.toLowerCase() !== nameFilter.trim().toLowerCase(),
    );
  }, [craftingRows, nameFilter]);

  const filterLocHits = useMemo(
    () =>
      filterLocUuid
        ? []
        : fuzzyFilter(filterLocQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE),
    [filterLocQuery, storageLocations, filterLocUuid],
  );

  const anyFilter =
    nameFilter !== '' || filterLocUuid !== null || qMin !== '' || qMax !== '';
  const clearFilters = () => {
    setNameFilter('');
    setNamePicked(null);
    setFilterLocQuery('');
    setFilterLocUuid(null);
    setQMin('');
    setQMax('');
  };

  if (!TABS.includes(tabParam as Tab)) {
    return <Navigate to="/materials/holdings" replace />;
  }
  const tab = tabParam as Tab;

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  if (tab === 'logistics') {
    return (
      <div className={styles.page}>
        <MaterialsTabs action={null} />
        <LogisticsView
          holdings={holdings}
          locationsByUuid={locationsByUuid}
          storageLocations={storageLocations}
          materialsByUuid={materialsByUuid}
          items={items}
        />
      </div>
    );
  }

  if (tab === 'refinement') {
    return (
      <div className={styles.page}>
        <MaterialsTabs action={null} />
        <RefinementLogView
          locationsByUuid={locationsByUuid}
          materialsByUuid={materialsByUuid}
          materialOptions={aggregateCraftingMaterials(holdings, materials, items, allTiers)
            .filter((r) => r.group === 'mineral')
            .map((r) => r.material)}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <MaterialsTabs
        action={
          <button
            className={styles.addBtn}
            title="Add materials in bulk"
            onClick={() => setBulkOpen(true)}
          >
            + Add
          </button>
        }
      />
      <RefineryOrdersPanel
        orders={refineryOrders}
        locationsByUuid={locationsByUuid}
        storageLocations={storageLocations}
        materialsByUuid={materialsByUuid}
        recordedBuild={version.build}
      />

      <section>
        <div className={styles.filterBar}>
          <span className={styles.filterLabel}>filter</span>
          <div className={styles.field}>
            {namePicked ? (
              <button
                className={styles.picked}
                onClick={() => {
                  setNamePicked(null);
                  setNameFilter('');
                }}
              >
                {namePicked} ✕
              </button>
            ) : (
              <Autocomplete
                placeholder="Material name…"
                query={nameFilter}
                onQuery={setNameFilter}
                hits={nameSuggestions}
                keyOf={(n) => n}
                onPick={(n) => {
                  setNameFilter(n);
                  setNamePicked(n);
                }}
                renderHit={(n) => n}
              />
            )}
          </div>
          <div className={styles.field}>
            {filterLocUuid ? (
              <button
                className={styles.picked}
                onClick={() => {
                  setFilterLocUuid(null);
                  setFilterLocQuery('');
                }}
              >
                {locationsByUuid.get(filterLocUuid)?.name} ✕
              </button>
            ) : (
              <Autocomplete
                placeholder="Location…"
                query={filterLocQuery}
                onQuery={setFilterLocQuery}
                hits={filterLocHits}
                keyOf={(l) => l.uuid}
                onPick={(l) => setFilterLocUuid(l.uuid)}
                renderHit={(l) => (
                  <>
                    {l.name}
                    <span className={styles.meta}>
                      {[l.classification, l.parent_name].filter(Boolean).join(' · ')}
                    </span>
                  </>
                )}
              />
            )}
          </div>
          <input
            className={styles.inputQ}
            placeholder="q ≥"
            inputMode="numeric"
            value={qMin}
            onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
          />
          <input
            className={styles.inputQ}
            placeholder="q ≤"
            inputMode="numeric"
            value={qMax}
            onChange={(e) => setQMax(e.target.value.replace(/\D/g, ''))}
          />
          {anyFilter && (
            <button className={styles.clearBtn} onClick={clearFilters}>
              clear ✕
            </button>
          )}
          <label
            className={styles.switchWrap}
            title="Hide materials with nothing held under the current filters"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={meaningfulOnly}
              onChange={(e) => setMeaningfulOnly(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            meaningful rows only
          </label>
          <label
            className={styles.switchWrap}
            title="Subtract wishlist reservations — show only what is free to spend"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={excludeReserved}
              onChange={(e) => setExcludeReserved(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            free stock only
          </label>
        </div>

        {isPending && <p className={styles.hint}>loading holdings…</p>}
        {!isPending && (
          <CraftingMaterialsView
            rows={visibleRows}
            locationsByUuid={locationsByUuid}
            materials={materials}
            allTiers={allTiers}
          />
        )}
      </section>

      {bulkOpen && (
        <BulkAddDialog
          resources={craftingRows.map((r) => r.material)}
          materials={materials}
          storageLocations={storageLocations}
          allTiers={allTiers}
          recordedBuild={version.build}
          onClose={() => setBulkOpen(false)}
        />
      )}
    </div>
  );
}

/** Tab bar with an optional context action pinned to its right end.
 * The Logistics tab wears the active-transit count — cargo on the
 * move is invisible in Holdings, so the badge is the passive signal
 * that stock is riding somewhere. */
function MaterialsTabs({ action }: { action: ReactNode }) {
  const { data: transits = [] } = useTransits();
  const active = transits.filter((t) => t.status === 'in_transit').length;
  return (
    <nav className={styles.tabs}>
      <NavLink
        to="/materials/holdings"
        className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
        data-label="Holdings"
      >
        Holdings
      </NavLink>
      <NavLink
        to="/materials/logistics"
        className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
        data-label="Logistics"
      >
        Logistics
        {active > 0 && <span className={styles.tabBadge}>{active}</span>}
      </NavLink>
      <NavLink
        to="/materials/refinement"
        className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
        data-label="Refinement log"
      >
        Refinement log
      </NavLink>
      {action !== null && <span className={styles.tabAction}>{action}</span>}
    </nav>
  );
}
