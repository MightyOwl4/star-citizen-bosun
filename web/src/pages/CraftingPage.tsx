import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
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
  const { data: items = [], isPending } = useItems(versionId);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: slots = [] } = useBlueprintSlots(versionId);
  const { data: options = [] } = useSlotOptions(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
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

    return blueprints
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

  // ---- filters
  const [nameFilter, setNameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [classifierFilter, setClassifierFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');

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
          onChange={(e) => setNameFilter(e.target.value)}
        />
        <Select value={typeFilter} onChange={setTypeFilter} all="all types" options={distinct.types} />
        <Select value={classifierFilter} onChange={setClassifierFilter} all="all classes" options={distinct.classifiers} />
        <Select value={gradeFilter} onChange={setGradeFilter} all="grade" options={distinct.grades} />
        <Select value={sizeFilter} onChange={setSizeFilter} all="size" options={distinct.sizes} />
        {anyFilter && (
          <button
            className={styles.clearBtn}
            onClick={() => {
              setNameFilter(''); setTypeFilter(''); setClassifierFilter('');
              setGradeFilter(''); setSizeFilter('');
            }}
          >
            clear ✕
          </button>
        )}
        <span className={styles.count}>
          {visible.length} / {rows.length}
        </span>
      </div>

      {isPending && <p className={styles.hint}>loading dataset…</p>}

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
            {visible.map((r) => (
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
