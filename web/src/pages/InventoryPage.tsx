import { Fragment, useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useCompositions,
  useDeleteComposition,
  useDeleteHolding,
  useHoldings,
  useQualityTiers,
  useSetComposition,
  useSetHoldingQuantity,
  useUpsertHolding,
} from '@/lib/api/inventory';
import { CraftingMaterialsView } from './CraftingMaterialsView';
import { fuzzyFilter } from '@/lib/fuzzy';
import type { CompositionRow, HoldingRow } from '@/types/inventory';
import type { MaterialRow } from '@/types/crafting';
import styles from './InventoryPage.module.scss';

type SubjectPick =
  | { kind: 'material'; uuid: string; name: string; matKind: string }
  | { kind: 'item'; uuid: string; name: string };

const KIND_FILTERS = ['all', 'raw', 'refined', 'items'] as const;

export function InventoryPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [], isPending } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const { data: compositions = [] } = useCompositions();
  const upsert = useUpsertHolding();
  const setQuantity = useSetHoldingQuantity();
  const del = useDeleteHolding();
  const setComposition = useSetComposition();
  const deleteComposition = useDeleteComposition();

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);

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
  const locationHits = useMemo(
    () => (locationUuid ? [] : fuzzyFilter(locationQuery, locations, (l) => l.name, 8)),
    [locationQuery, locations, locationUuid],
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

  // ---- list state
  const [view, setView] = useState<'crafting' | 'location' | 'material'>('crafting');
  const [kindFilter, setKindFilter] = useState<(typeof KIND_FILTERS)[number]>('all');
  const [expandedComp, setExpandedComp] = useState<number | null>(null);

  const craftingRows = useMemo(
    () => aggregateCraftingMaterials(holdings, materials, items, allTiers),
    [holdings, materials, items, allTiers],
  );
  const compsByHolding = useMemo(() => {
    const map = new Map<number, CompositionRow[]>();
    for (const c of compositions) {
      const list = map.get(c.holding_id) ?? [];
      list.push(c);
      map.set(c.holding_id, list);
    }
    return map;
  }, [compositions]);

  const describe = (h: HoldingRow) => {
    if (h.material_uuid) {
      const m = materialsByUuid.get(h.material_uuid);
      return { name: m?.name ?? `(legacy: ${h.recorded_build})`, kind: m?.kind ?? 'legacy' };
    }
    const i = itemsByUuid.get(h.item_uuid!);
    return { name: i?.name ?? `(legacy: ${h.recorded_build})`, kind: 'item' };
  };

  const filtered = useMemo(
    () =>
      holdings.filter((h) => {
        if (kindFilter === 'all') return true;
        if (kindFilter === 'items') return h.item_uuid !== null;
        const kind = h.material_uuid ? materialsByUuid.get(h.material_uuid)?.kind : null;
        return kindFilter === 'raw' ? kind === 'raw_resource' : kind === 'refined';
      }),
    [holdings, kindFilter, materialsByUuid],
  );

  const groups = useMemo(() => {
    const key = (h: HoldingRow) =>
      view === 'location' ? h.location_uuid : (h.material_uuid ?? h.item_uuid!);
    const label = (h: HoldingRow) =>
      view === 'location'
        ? (locationsByUuid.get(h.location_uuid)?.name ?? '(unknown location)')
        : describe(h).name;
    const map = new Map<string, { label: string; rows: HoldingRow[] }>();
    for (const h of filtered) {
      const g = map.get(key(h)) ?? { label: label(h), rows: [] };
      g.rows.push(h);
      map.set(key(h), g);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [filtered, view, locationsByUuid, materialsByUuid, itemsByUuid]);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <section className={styles.addCard}>
        <h2 className={styles.section}>Add holding</h2>
        <div className={styles.formRow}>
          <div className={styles.field}>
            {subject ? (
              <button className={styles.picked} onClick={() => setSubject(null)}>
                {subject.name} ✕
              </button>
            ) : (
              <>
                <input
                  className={styles.input}
                  placeholder="Material or item…"
                  value={subjectQuery}
                  onChange={(e) => setSubjectQuery(e.target.value)}
                />
                {subjectHits.length > 0 && (
                  <ul className={styles.dropdown}>
                    {subjectHits.map((s) => (
                      <li key={s.uuid}>
                        <button onClick={() => setSubject(s)}>
                          {s.name}
                          <span className={styles.meta}>
                            {s.kind === 'material' ? s.matKind.replace('_', ' ') : 'item'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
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
              <button className={styles.picked} onClick={() => setLocationUuid(null)}>
                {locationsByUuid.get(locationUuid)?.name} ✕
              </button>
            ) : (
              <>
                <input
                  className={styles.input}
                  placeholder="Location…"
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                />
                {locationHits.length > 0 && (
                  <ul className={styles.dropdown}>
                    {locationHits.map((l) => (
                      <li key={l.uuid}>
                        <button onClick={() => setLocationUuid(l.uuid)}>
                          {l.name}
                          <span className={styles.meta}>
                            {[l.classification, l.parent_name].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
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

      <section>
        <div className={styles.controls}>
          <div className={styles.toggle}>
            <button
              className={view === 'crafting' ? styles.toggleActive : styles.toggleBtn}
              onClick={() => setView('crafting')}
            >
              Crafting materials
            </button>
            <button
              className={view === 'location' ? styles.toggleActive : styles.toggleBtn}
              onClick={() => setView('location')}
            >
              By location
            </button>
            <button
              className={view === 'material' ? styles.toggleActive : styles.toggleBtn}
              onClick={() => setView('material')}
            >
              By material
            </button>
          </div>
          {view !== 'crafting' && (
            <div className={styles.filters}>
              {KIND_FILTERS.map((k) => (
                <button
                  key={k}
                  className={k === kindFilter ? styles.filterActive : styles.filter}
                  onClick={() => setKindFilter(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>

        {isPending && <p className={styles.hint}>loading holdings…</p>}

        {view === 'crafting' && !isPending && (
          <CraftingMaterialsView rows={craftingRows} locationsByUuid={locationsByUuid} />
        )}

        {view !== 'crafting' && !isPending && groups.length === 0 && (
          <p className={styles.hint}>Nothing here yet — add your first holding above.</p>
        )}

        {view !== 'crafting' &&
          groups.map((g) => (
            <div key={g.label} className={styles.group}>
              <h3 className={styles.groupTitle}>
                {g.label}
                <span className={styles.meta}>
                  {' '}
                  · {g.rows.length} entr{g.rows.length === 1 ? 'y' : 'ies'}
                </span>
              </h3>
              <table className={styles.table}>
                <tbody>
                  {g.rows.map((h) => {
                    const comps = compsByHolding.get(h.id) ?? [];
                    const displayQuality =
                      comps.length > 0
                        ? Math.round(
                            comps.reduce((a, c) => a + c.quality, 0) / comps.length,
                          )
                        : h.quality;
                    return (
                      <Fragment key={h.id}>
                        <tr>
                          <td>
                            {view === 'location'
                              ? describe(h).name
                              : (locationsByUuid.get(h.location_uuid)?.name ??
                                '(unknown location)')}
                          </td>
                          <td className={styles.quality}>
                            {displayQuality !== null ? `q${displayQuality}` : '—'}
                            {comps.length > 0 && <span title="from composition">*</span>}
                          </td>
                          <td className={styles.num}>
                            <input
                              className={styles.qtyInput}
                              defaultValue={h.quantity}
                              key={`${h.id}-${h.quantity}`}
                              onBlur={(e) => {
                                const v = Number(e.target.value);
                                if (v > 0 && v !== Number(h.quantity)) {
                                  setQuantity.mutate({ id: h.id, quantity: v });
                                }
                              }}
                            />{' '}
                            {h.unit === 'scu' ? 'SCU' : '×'}
                          </td>
                          <td className={styles.rowActions}>
                            {h.item_uuid !== null && (
                              <button
                                className={styles.compToggle}
                                title="quality composition"
                                onClick={() =>
                                  setExpandedComp(expandedComp === h.id ? null : h.id)
                                }
                              >
                                ◇
                              </button>
                            )}
                            <button className={styles.delete} onClick={() => del.mutate(h.id)}>
                              ✕
                            </button>
                          </td>
                        </tr>
                        {expandedComp === h.id && (
                          <tr>
                            <td colSpan={4}>
                              <CompositionEditor
                                holdingId={h.id}
                                comps={comps}
                                materials={materials}
                                onSet={(row) => setComposition.mutate(row)}
                                onDelete={(materialUuid) =>
                                  deleteComposition.mutate({
                                    holding_id: h.id,
                                    material_uuid: materialUuid,
                                  })
                                }
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
      </section>
    </div>
  );
}

/**
 * "Undercover" per-material quality composition of an item holding
 * (002b): each constituent material with its own 0–1000 quality —
 * 700-500-500 ≠ 500-700-500 despite equal averages.
 */
function CompositionEditor({
  holdingId,
  comps,
  materials,
  onSet,
  onDelete,
}: {
  holdingId: number;
  comps: CompositionRow[];
  materials: MaterialRow[];
  onSet: (row: CompositionRow) => void;
  onDelete: (materialUuid: string) => void;
}) {
  const [matQuery, setMatQuery] = useState('');
  const [matUuid, setMatUuid] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const byUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const hits = useMemo(
    () => (matUuid ? [] : fuzzyFilter(matQuery, materials, (m) => m.name, 6)),
    [matQuery, materials, matUuid],
  );
  const canAdd = matUuid !== null && q !== '' && Number(q) <= 1000;

  return (
    <div className={styles.compEditor}>
      <span className={styles.meta}>quality composition (per material):</span>
      {comps.map((c) => (
        <span key={c.material_uuid} className={styles.compChip}>
          {byUuid.get(c.material_uuid)?.name ?? c.material_uuid.slice(0, 8)} q{c.quality}
          <button onClick={() => onDelete(c.material_uuid)}>✕</button>
        </span>
      ))}
      <span className={styles.compAdd}>
        {matUuid ? (
          <button className={styles.compChip} onClick={() => setMatUuid(null)}>
            {byUuid.get(matUuid)?.name} ✕
          </button>
        ) : (
          <span className={styles.compSearch}>
            <input
              placeholder="material…"
              value={matQuery}
              onChange={(e) => setMatQuery(e.target.value)}
            />
            {hits.length > 0 && (
              <ul className={styles.dropdown}>
                {hits.map((m) => (
                  <li key={m.uuid}>
                    <button onClick={() => setMatUuid(m.uuid)}>{m.name}</button>
                  </li>
                ))}
              </ul>
            )}
          </span>
        )}
        <input
          placeholder="q"
          inputMode="numeric"
          value={q}
          onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))}
        />
        <button
          disabled={!canAdd}
          onClick={() => {
            if (!canAdd || !matUuid) return;
            onSet({ holding_id: holdingId, material_uuid: matUuid, quality: Number(q) });
            setMatUuid(null);
            setMatQuery('');
            setQ('');
          }}
        >
          set
        </button>
      </span>
    </div>
  );
}
