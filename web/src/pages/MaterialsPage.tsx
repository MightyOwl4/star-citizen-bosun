import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
  useQualityTiers,
  useUpsertHolding,
} from '@/lib/api/materials';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useRefineryOrders } from '@/lib/api/refinery';
import { CraftingMaterialsView } from './CraftingMaterialsView';
import { RefineryOrdersPanel } from './RefineryOrdersPanel';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import styles from './MaterialsPage.module.scss';

type SubjectPick =
  | { kind: 'material'; uuid: string; name: string; matKind: string }
  | { kind: 'item'; uuid: string; name: string };

export function MaterialsPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isPending } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const upsert = useUpsertHolding();

  const { data: refineryOrders = [] } = useRefineryOrders();
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  // Only places with actual inventory storage (hangars/pads/freight
  // elevators — 00012) are valid for holdings; clinics etc. stay out,
  // as do the source's unnamed "<= PLACEHOLDER =>" records.
  const storageLocations = useMemo(
    () => locations.filter((l) => l.has_storage && !l.name.includes('PLACEHOLDER')),
    [locations],
  );

  // ---- add form state
  const [subjectQuery, setSubjectQuery] = useState('');
  const [subject, setSubject] = useState<SubjectPick | null>(null);
  const [quality, setQuality] = useState<string>(''); // '' = unspecified
  const [locationQuery, setLocationQuery] = useState('');
  const [locationUuid, setLocationUuid] = useState<string | null>(null);
  const [qty, setQty] = useState<string>('');

  const subjectPool = useMemo<SubjectPick[]>(
    () => [
      ...materials.map((m) => ({
        kind: 'material' as const, uuid: m.uuid, name: m.name, matKind: m.kind,
      })),
      ...items.map((i) => ({ kind: 'item' as const, uuid: i.uuid, name: i.name })),
    ],
    [materials, items],
  );
  const subjectHits = useMemo(
    () => (subject ? [] : fuzzyFilter(subjectQuery, subjectPool, (s) => s.name, 8)),
    [subjectQuery, subjectPool, subject],
  );
  // word-start strictness: location names are typed as prefixes —
  // subsequence noise ("tres" surfacing half the verse) helps nobody
  const locationHits = useMemo(
    () =>
      locationUuid
        ? []
        : fuzzyFilter(locationQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE),
    [locationQuery, storageLocations, locationUuid],
  );
  const { data: tiers = [] } = useQualityTiers(
    versionId,
    subject?.kind === 'material' ? subject.uuid : null,
  );

  const canAdd = subject && locationUuid && Number(qty) > 0 && version;
  const submit = () => {
    if (!canAdd) return;
    upsert.mutate({
      material_uuid: subject.kind === 'material' ? subject.uuid : null,
      item_uuid: subject.kind === 'item' ? subject.uuid : null,
      location_uuid: locationUuid,
      quality: quality === '' ? null : Number(quality),
      quantity: Number(qty),
      unit: subject.kind === 'material' ? 'scu' : 'count',
      recorded_build: version.build,
    });
    setSubject(null); setSubjectQuery(''); setQuality('');
    setLocationUuid(null); setLocationQuery(''); setQty('');
  };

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
  // filter active this also hides everything stored only elsewhere
  const [meaningfulOnly, setMeaningfulOnly] = useState(true);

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

  const craftingRows = useMemo(
    () => aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers),
    [filteredHoldings, materials, items, allTiers],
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

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <section className={styles.addCard}>
        <h2 className={styles.section}>Add holding</h2>
        <div className={styles.formRow}>
          <div className={styles.field}>
            {subject ? (
              <button
                className={styles.picked}
                onClick={() => {
                  setSubject(null);
                  setSubjectQuery('');
                }}
              >
                {subject.name} ✕
              </button>
            ) : (
              <Autocomplete
                placeholder="Material or item…"
                query={subjectQuery}
                onQuery={setSubjectQuery}
                hits={subjectHits}
                keyOf={(s) => s.uuid}
                onPick={setSubject}
                renderHit={(s) => (
                  <>
                    {s.name}
                    <span className={styles.meta}>
                      {s.kind === 'material' ? s.matKind.replace('_', ' ') : 'item'}
                    </span>
                  </>
                )}
              />
            )}
          </div>

          {subject?.kind === 'material' && tiers.length > 0 ? (
            <select
              className={styles.input}
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
            >
              <option value="">quality: n/a</option>
              {tiers.map((t) => (
                <option key={t.tier_index} value={t.quality_value}>
                  q{t.quality_value}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={styles.inputSmall}
              placeholder="q (0–1000)"
              inputMode="numeric"
              value={quality}
              onChange={(e) => setQuality(e.target.value.replace(/\D/g, ''))}
            />
          )}

          <div className={styles.field}>
            {locationUuid ? (
              <button
                className={styles.picked}
                onClick={() => {
                  setLocationUuid(null);
                  setLocationQuery('');
                }}
              >
                {locationsByUuid.get(locationUuid)?.name} ✕
              </button>
            ) : (
              <Autocomplete
                placeholder="Location…"
                query={locationQuery}
                onQuery={setLocationQuery}
                hits={locationHits}
                keyOf={(l) => l.uuid}
                onPick={(l) => setLocationUuid(l.uuid)}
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
            className={styles.inputSmall}
            placeholder={subject?.kind === 'item' ? 'count' : 'SCU'}
            inputMode="decimal"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
          <button className={styles.primary} disabled={!canAdd} onClick={submit}>
            Add
          </button>
        </div>
      </section>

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
    </div>
  );
}
