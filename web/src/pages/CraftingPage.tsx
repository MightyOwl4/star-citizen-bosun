import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { formatCraftTime } from '@/lib/craftQuality';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import type { SlotModifierRow, SlotOptionRow, SlotRow } from '@/types/crafting';
import styles from './CraftingPage.module.scss';

const INGREDIENT_COLUMNS = 3;
// rendering the whole library (1000+ rows × 10 cells) lags the page —
// paginate; the page number lives in the URL (?page=N) so refresh and
// Back-from-detail land where you were
const PAGE_SIZE = 50;

interface LibraryRow {
  bpUuid: string;
  name: string;
  imageUrl: string | null;
  type: string;
  subtype: string;
  classifier: string;
  grade: string;
  size: string;
  craftTime: number;
  /** per slot: "Stileron 0.56 SCU" + affected property */
  ingredients: Array<{ label: string; property: string | null }>;
}

/** The Crafting Library (feature 004): every craftable as a table row. */
export function CraftingPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [], isPending: itemsPending } = useItems(versionId);
  const { data: blueprints = [], isPending: bpsPending } = useBlueprints(versionId);
  const { data: materials = [], isPending: matsPending } = useMaterials(versionId);
  const { data: slots = [], isPending: slotsPending } = useBlueprintSlots(versionId);
  const { data: options = [], isPending: optsPending } = useSlotOptions(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
  // the queries land WHOLE but at different times — rendering rows
  // before items arrive shows a page of "(unnamed)" (which sorts
  // first); hold the table until the identity data is in
  const isPending = itemsPending || bpsPending || matsPending || slotsPending || optsPending;
  const navigate = useNavigate();

  const rows = useMemo<LibraryRow[]>(() => {
    const itemsByUuid = new Map(items.map((i) => [i.uuid, i]));
    const materialsByUuid = new Map(materials.map((m) => [m.uuid, m]));
    const propName = new Map(properties.map((p) => [p.key, p.name ?? p.key]));
    const slotsByBp = new Map<string, SlotRow[]>();
    for (const s of slots) {
      const list = slotsByBp.get(s.blueprint_uuid) ?? [];
      list.push(s);
      slotsByBp.set(s.blueprint_uuid, list);
    }
    const optionByKey = new Map<string, SlotOptionRow>();
    for (const o of options) {
      const key = `${o.blueprint_uuid}|${o.slot_ordinal}`;
      if (!optionByKey.has(key)) optionByKey.set(key, o); // first option
    }
    const modByKey = new Map<string, SlotModifierRow>();
    for (const m of modifiers) {
      const key = `${m.blueprint_uuid}|${m.slot_ordinal}`;
      if (!modByKey.has(key)) modByKey.set(key, m);
    }

    // dev-artifact outputs leak through the upstream data: blueprints
    // whose product has no name (stubbed "(unnamed)" by the sync) or
    // CIG's own "<= PLACEHOLDER =>" items. Not craftable goals — hide
    // them from the library (same treatment as placeholder locations).
    const artifact = (name: string) =>
      name === '(unnamed)' || name.includes('PLACEHOLDER');

    return blueprints
      .filter((bp) => !artifact(itemsByUuid.get(bp.output_item_uuid)?.name ?? '(unnamed)'))
      .map((bp) => {
        const item = itemsByUuid.get(bp.output_item_uuid);
        const bpSlots = (slotsByBp.get(bp.uuid) ?? []).sort((a, b) => a.ordinal - b.ordinal);
        const ingredients = bpSlots.map((s) => {
          const o = optionByKey.get(`${bp.uuid}|${s.ordinal}`);
          const m = modByKey.get(`${bp.uuid}|${s.ordinal}`);
          if (!o) return { label: s.name ?? '—', property: null };
          const subject = o.material_uuid
            ? displayMaterialName(materialsByUuid.get(o.material_uuid)?.name ?? '?')
            : (itemsByUuid.get(o.item_uuid ?? '')?.name ?? '?');
          const qty = o.kind === 'resource' ? `${o.quantity} SCU` : `×${o.quantity}`;
          return {
            label: `${subject} ${qty}`,
            property: m ? (propName.get(m.property_key) ?? m.property_key) : null,
          };
        });
        return {
          bpUuid: bp.uuid,
          name: item?.name ?? '(unnamed)',
          imageUrl: item?.image_url ?? null,
          type: item?.type_label ?? bp.fab_type ?? '—',
          subtype: item?.sub_type_label ?? bp.fab_subtype ?? '—',
          classifier: item?.classifier ?? '—',
          grade: item?.grade ?? '—',
          size: item?.size !== null && item?.size !== undefined ? String(item.size) : '—',
          craftTime: bp.craft_time_seconds,
          ingredients,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [blueprints, items, materials, slots, options, modifiers, properties]);

  // ---- filters + page, all URL-backed (?q=&type=&class=&grade=&size=
  // &page=): refresh, share, and Back-from-detail all restore the view.
  // Filter edits replace history (no entry per keystroke); page moves
  // push. Any filter change resets to page 1.
  const [searchParams, setSearchParams] = useSearchParams();
  const nameFilter = searchParams.get('q') ?? '';
  const typeFilter = searchParams.get('type') ?? '';
  const classifierFilter = searchParams.get('class') ?? '';
  const gradeFilter = searchParams.get('grade') ?? '';
  const sizeFilter = searchParams.get('size') ?? '';

  const update = (mutate: (p: URLSearchParams) => void, replace: boolean) => {
    const p = new URLSearchParams(searchParams);
    mutate(p);
    setSearchParams(p, { replace });
  };
  const setFilter = (key: string) => (v: string) =>
    update((p) => {
      if (v) p.set(key, v);
      else p.delete(key);
      p.delete('page');
    }, true);
  const setPage = (n: number) =>
    update((p) => {
      if (n <= 1) p.delete('page');
      else p.set('page', String(n));
    }, false);

  const distinct = useMemo(() => {
    const pick = (f: (r: LibraryRow) => string) =>
      [...new Set(rows.map(f))].filter((v) => v !== '—').sort();
    return {
      types: pick((r) => r.type),
      classifiers: pick((r) => r.classifier),
      grades: pick((r) => r.grade),
      sizes: pick((r) => r.size).sort((a, b) => Number(a) - Number(b)),
    };
  }, [rows]);

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (nameFilter.trim() && fuzzyScore(nameFilter, r.name) < WORD_START_SCORE)
          return false;
        if (typeFilter && r.type !== typeFilter) return false;
        if (classifierFilter && r.classifier !== classifierFilter) return false;
        if (gradeFilter && r.grade !== gradeFilter) return false;
        if (sizeFilter && r.size !== sizeFilter) return false;
        return true;
      }),
    [rows, nameFilter, typeFilter, classifierFilter, gradeFilter, sizeFilter],
  );

  const anyFilter =
    nameFilter !== '' || typeFilter !== '' || classifierFilter !== '' ||
    gradeFilter !== '' || sizeFilter !== '';

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(
    Math.max(1, Number(searchParams.get('page')) || 1),
    pageCount,
  );
  const paged = useMemo(
    () => visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [visible, page],
  );

  if (!version) {
    return <p className={styles.hint}>No dataset synced yet — run the data sync first.</p>;
  }

  return (
    <div className={styles.page}>
      <div className={styles.filterBar}>
        <span className={styles.filterLabel}>filter</span>
        <input
          className={styles.nameInput}
          placeholder="Item name…"
          value={nameFilter}
          onChange={(e) => setFilter('q')(e.target.value)}
        />
        <Select value={typeFilter} onChange={setFilter('type')} all="all types" options={distinct.types} />
        <Select value={classifierFilter} onChange={setFilter('class')} all="all classes" options={distinct.classifiers} />
        <Select value={gradeFilter} onChange={setFilter('grade')} all="grade" options={distinct.grades} />
        <Select value={sizeFilter} onChange={setFilter('size')} all="size" options={distinct.sizes} />
        {anyFilter && (
          <button
            className={styles.clearBtn}
            onClick={() => setSearchParams({}, { replace: true })}
          >
            clear ✕
          </button>
        )}
        <span className={styles.count}>
          {visible.length} / {rows.length}
        </span>
      </div>

      {isPending && <p className={styles.hint}>loading dataset…</p>}

      {!isPending && (
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.nameCol}>Name</th>
              <th>Type</th>
              <th>Subtype</th>
              <th>Class</th>
              <th className={styles.narrowCol}>Grade</th>
              <th className={styles.narrowCol}>Size</th>
              {Array.from({ length: INGREDIENT_COLUMNS }, (_, i) => (
                <th key={i} className={styles.ingCol}>
                  Ingredient {i + 1}
                </th>
              ))}
              <th className={styles.timeCol}>Time</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((r) => (
              <tr
                key={r.bpUuid}
                className={styles.row}
                onClick={() => navigate(`/crafting/${r.bpUuid}`)}
              >
                <td className={styles.nameCol}>
                  {r.imageUrl ? (
                    <img className={styles.thumb} src={r.imageUrl} alt="" loading="lazy" />
                  ) : (
                    <span className={styles.thumbEmpty} aria-hidden />
                  )}
                  {r.name}
                </td>
                <td>{r.type}</td>
                <td>{r.subtype}</td>
                <td>{r.classifier}</td>
                <td className={styles.narrowCol}>{r.grade}</td>
                <td className={styles.narrowCol}>{r.size}</td>
                {Array.from({ length: INGREDIENT_COLUMNS }, (_, i) => {
                  const ing = r.ingredients[i];
                  return (
                    <td key={i} className={styles.ingCol}>
                      {ing ? (
                        <>
                          <span className={styles.ingLabel}>{ing.label}</span>
                          {ing.property && (
                            <span className={styles.ingProperty}>{ing.property}</span>
                          )}
                        </>
                      ) : (
                        <span className={styles.zero}>·</span>
                      )}
                    </td>
                  );
                })}
                <td className={styles.timeCol}>{formatCraftTime(r.craftTime)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {!isPending && pageCount > 1 && (
        <nav className={styles.pager}>
          <button
            className={styles.pageBtn}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ‹ prev
          </button>
          <span className={styles.pageInfo}>
            page {page} / {pageCount}
          </span>
          <button
            className={styles.pageBtn}
            disabled={page >= pageCount}
            onClick={() => setPage(page + 1)}
          >
            next ›
          </button>
        </nav>
      )}
    </div>
  );
}

function Select({
  value,
  onChange,
  all,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  all: string;
  options: string[];
}) {
  return (
    <select className={styles.select} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}
