import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
} from '@/lib/api/materials';
import { minusClaims, useAllReservations, useHardClaims } from '@/lib/api/reservations';
import { lensesOfKind, toRuleSpecs, useLenses, useLensExposure } from '@/lib/api/lenses';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useRefineryOrders } from '@/lib/api/refinery';
import type { HoldingRow } from '@/types/materials';
import { ApertureIcon } from '@/components/Icons/Icons';
import { BulkAddDialog } from './BulkAddDialog';
import { NewTransitDialog } from './NewTransitDialog';
import { TradeLauncher } from './TradeLauncher';
import { CraftingMaterialsView } from './CraftingMaterialsView';
import { RefineryOrdersPanel } from './RefineryOrdersPanel';
import { StorageTabs } from './StorageTabs';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { storageLocationsOf } from '@/lib/locationPicker';
import { usePreferences } from '@/app/settings';
import { UexMark } from '@/components/UexMark/UexMark';
import { useCurrentBuild } from '@/lib/currentBuild';
import styles from './MaterialsPage.module.scss';

export function MaterialsPage() {
  // Storage → Materials (020): this page is the materials tab only —
  // Stash/Logistics/Refinement are sibling routes with their own hooks
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isPending } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);

  const { data: refineryOrders = [] } = useRefineryOrders();
  // wishlist reservations: what the plans have spoken for — and the
  // hard subset (pledges + org custody) that shouting is reserved for
  const reserved = useAllReservations(versionId);
  const hard = useHardClaims(versionId);
  // box rows (042): with them the lock is asked of the boxes (043)
  const boxes = useHoldingBoxes().data;
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  // Only places with actual inventory storage (hangars/pads/freight
  // elevators — 00012) are valid for holdings; clinics etc. stay out,
  // as do the source's junk records (see storageLocationsOf).
  const storageLocations = useMemo(
    () => storageLocationsOf(locations),
    [locations],
  );

  // bulk add-holdings dialog (replaced the inline add form 2026-07-19)
  const [bulkOpen, setBulkOpen] = useState(false);
  const [transitOpen, setTransitOpen] = useState(false);

  // ---- lenses (021): view the table THROUGH a lens — free stock its
  // rules expose, wishlist already subtracted, locations aggregated
  // away. Managing lenses lives on its own tab (/storage/lenses);
  // here they are strictly a view filter.
  const [activeLensId, setActiveLensId] = useState<number | null>(null);
  const { data: lensData } = useLenses();
  // 050: this shelf's lenses only — a stash lens never filters materials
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

  // ---- filters (also scope the per-location dialog: it renders from
  // the filtered aggregation's entries)
  const [nameFilter, setNameFilter] = useState('');
  // set when the name came from picking a suggestion — renders as a
  // chip with ✕, same interaction as the location picker
  const [namePicked, setNamePicked] = useState<string | null>(null);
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
    // through a lens the rows are synthetic and location-less — the
    // location filter is hidden in that mode, never silently empty
    const source = activeLens ? lensHoldings : holdings;
    return source.filter((h) => {
      if (!activeLens && filterLocUuid && h.location_uuid !== filterLocUuid) return false;
      if (min !== null || max !== null) {
        // a quality range never matches quality-less holdings
        if (h.quality === null) return false;
        if (min !== null && h.quality < min) return false;
        if (max !== null && h.quality > max) return false;
      }
      return true;
    });
  }, [holdings, lensHoldings, activeLens, filterLocUuid, qMin, qMax]);

  const craftingRows = useMemo(() => {
    if (activeLens) {
      // lens view: already free stock through the lens; entries carry
      // no locations, so the per-location and edit affordances disable
      return aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers).map(
        (r) => ({ ...r, entries: [] }),
      );
    }
    if (!excludeReserved) {
      return aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers, reserved, hard, boxes);
    }
    return aggregateCraftingMaterials(minusClaims(filteredHoldings, reserved, boxes), materials, items, allTiers);
  }, [filteredHoldings, materials, items, allTiers, reserved, hard, boxes, excludeReserved, activeLens]);
  // gems count in pieces — the dialog must not ask for SCU or apply
  // the cSCU divisor to them
  const pieceMaterials = useMemo(
    () => new Set(craftingRows.filter((r) => r.unit === 'count').map((r) => r.material.uuid)),
    [craftingRows],
  );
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

  const anyFilter =
    nameFilter !== '' || filterLocUuid !== null || qMin !== '' || qMax !== '';
  const clearFilters = () => {
    setNameFilter('');
    setNamePicked(null);
    setFilterLocUuid(null);
    setQMin('');
    setQMax('');
  };

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <StorageTabs
        action={
          <>
          <button
            className={styles.transferBtn}
            title="move holdings between locations"
            onClick={() => setTransitOpen(true)}
          >
            ⇄ Transfer
          </button>
          <TradeLauncher initialKind="material" />
          <button
            className={styles.addBtn}
            title="Add materials in bulk"
            onClick={() => setBulkOpen(true)}
          >
            + Add
          </button>
          </>
        }
      />
      <RefineryOrdersPanel
        orders={refineryOrders}
        locationsByUuid={locationsByUuid}
        storageLocations={storageLocations}
        materialsByUuid={materialsByUuid}
        recordedBuild={currentBuild}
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
          {!activeLens && (
            <div className={styles.field}>
              <LocationPicker
                locations={storageLocations}
                picked={
                  filterLocUuid ? (locationsByUuid.get(filterLocUuid) ?? null) : null
                }
                onPick={(l) => setFilterLocUuid(l?.uuid ?? null)}
                placeholder="Location…"
              />
            </div>
          )}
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
          {!activeLens && (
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
          )}
        </div>

        {isPending && <p className={styles.hint}>loading holdings…</p>}
        {!isPending && (
          <CraftingMaterialsView
            rows={visibleRows}
            locationsByUuid={locationsByUuid}
            materials={materials}
            allTiers={allTiers}
            aside={
              /* the lens picker rides the first group-title line: view
                 your stock through a saved lens — management is a tab
                 away */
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
                      title="view your stock through this lens"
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
      </section>

      {transitOpen && (
        <NewTransitDialog
          holdings={holdings}
          storageLocations={storageLocations}
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          initialKind="material"
          boxes={boxes}
          onClose={() => setTransitOpen(false)}
        />
      )}
      {bulkOpen && (
        <BulkAddDialog
          resources={craftingRows.map((r) => r.material)}
          pieceMaterials={pieceMaterials}
          materials={materials}
          storageLocations={storageLocations}
          allTiers={allTiers}
          recordedBuild={currentBuild}
          onClose={() => setBulkOpen(false)}
        />
      )}
    </div>
  );
}
