/**
 * Storage → Commodities (023): the flat sell-or-hold goods — gases,
 * food, vice, organics, processed goods, bulk supplies… everything the
 * catalog carries that has no quality ladder, no refine link, and no
 * crafting use. Full catalog listed (the shared meaningful-rows
 * preference hides zero rows); holdings record at the shop quality q0
 * (018) so the mandatory-quality rule stands untouched.
 */
import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { aggregateCommodities } from '@/lib/commodities';
import { useCurrentBuild } from '@/lib/currentBuild';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { storageLocationsOf } from '@/lib/locationPicker';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import { BulkAddDialog } from './BulkAddDialog';
import { NewTransitDialog } from './NewTransitDialog';
import { TradeLauncher } from './TradeLauncher';
import { CommoditiesView } from './CommoditiesView';
import { StorageTabs } from './StorageTabs';
import styles from './CommoditiesPage.module.scss';

export function CommoditiesPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isPending } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);

  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const storageLocations = useMemo(() => storageLocationsOf(locations), [locations]);
  const rows = useMemo(() => aggregateCommodities(holdings, materials), [holdings, materials]);
  const commodityMaterials = useMemo(() => rows.map((r) => r.material), [rows]);
  // hand-gathered goods count in pieces — the add dialog asks for pcs
  // and keeps the cSCU divisor off them
  const pieceMaterials = useMemo(
    () => new Set(rows.filter((r) => r.unit === 'count').map((r) => r.material.uuid)),
    [rows],
  );

  const [addOpen, setAddOpen] = useState(false);
  const [transitOpen, setTransitOpen] = useState(false);
  const [nameFilter, setNameFilter] = useState('');
  const [namePicked, setNamePicked] = useState<string | null>(null);
  const [filterLocUuid, setFilterLocUuid] = useState<string | null>(null);
  const prefs = usePreferences();
  const [meaningfulOnly, setMeaningfulOnly] = useState(() => prefs.meaningfulRowsDefault);

  // the location filter scopes the holdings BEFORE aggregation (the
  // Materials idiom): rows keep only that location's cell and total,
  // and meaningful-only then hides what's stored elsewhere
  const scopedRows = useMemo(
    () =>
      filterLocUuid
        ? aggregateCommodities(
            holdings.filter((h) => h.location_uuid === filterLocUuid),
            materials,
          )
        : rows,
    [rows, holdings, materials, filterLocUuid],
  );

  const visibleRows = useMemo(() => {
    // word-start strictness, like the Materials filter: "oz" finds Oza,
    // not every -oz- substring
    let out = nameFilter.trim()
      ? scopedRows.filter(
          (r) =>
            fuzzyScore(nameFilter, displayMaterialName(r.material.name)) >= WORD_START_SCORE,
        )
      : scopedRows;
    if (meaningfulOnly) out = out.filter((r) => r.total > 0);
    return out;
  }, [scopedRows, nameFilter, meaningfulOnly]);

  const nameSuggestions = useMemo(() => {
    if (!nameFilter.trim()) return [];
    const names = rows.map((r) => displayMaterialName(r.material.name));
    return fuzzyFilter(nameFilter, names, (n) => n, 8, WORD_START_SCORE).filter(
      (n) => n.toLowerCase() !== nameFilter.trim().toLowerCase(),
    );
  }, [rows, nameFilter]);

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
          <TradeLauncher initialKind="commodity" />
          <button
            className={styles.addBtn}
            title="Add commodities"
            onClick={() => setAddOpen(true)}
          >
            + Add
          </button>
          </>
        }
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
                placeholder="Commodity name…"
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
            <LocationPicker
              locations={storageLocations}
              picked={filterLocUuid ? (locationsByUuid.get(filterLocUuid) ?? null) : null}
              onPick={(l) => setFilterLocUuid(l?.uuid ?? null)}
              placeholder="Location…"
            />
          </div>
          <label
            className={styles.switchWrap}
            title="Hide commodities with nothing held"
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
        </div>

        {isPending && <p className={styles.hint}>loading holdings…</p>}
        {!isPending && visibleRows.length === 0 && (
          <p className={styles.hint}>
            {meaningfulOnly && !nameFilter.trim()
              ? filterLocUuid
                ? 'Nothing held at this location — pick another, or flip the switch to browse the full catalog.'
                : 'Nothing held yet — add commodities, or flip the switch to browse the full catalog.'
              : 'No commodities match.'}
          </p>
        )}
        {!isPending && visibleRows.length > 0 && (
          <CommoditiesView rows={visibleRows} locationsByUuid={locationsByUuid} />
        )}
      </section>

      {transitOpen && (
        <NewTransitDialog
          holdings={holdings}
          storageLocations={storageLocations}
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          initialKind="commodity"
          onClose={() => setTransitOpen(false)}
        />
      )}
      {addOpen && (
        <BulkAddDialog
          resources={commodityMaterials}
          pieceMaterials={pieceMaterials}
          materials={materials}
          storageLocations={storageLocations}
          allTiers={allTiers}
          recordedBuild={currentBuild}
          title="Add commodities"
          fixedMaterialQuality={SHOP_QUALITY}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  );
}
