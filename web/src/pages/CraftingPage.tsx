import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { FilterBar } from '@/components/FilterBar/FilterBar';
import { useOptionalAuth } from '@/lib/auth';
import { useBlueprintFlags, useSetBlueprintFlags } from '@/lib/api/blueprintFlags';
import { useIntegration } from '@/lib/api/integrations';
import { facetMatches, facetOptions, type FacetDef } from '@/lib/facets';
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

// the data tops out at 4 slots (31 sniper-rifle recipes; nothing has 5+)
const INGREDIENT_COLUMNS = 4;
// rendering the whole library (1000+ rows × 10 cells) lags the page —
// paginate; the page number lives in the URL (?page=N) so refresh and
// Back-from-detail land where you were
const PAGE_SIZE = 50;

interface LibraryRow {
  bpUuid: string;
  name: string;
  type: string;
  subtype: string;
  classifier: string;
  grade: string;
  size: string;
  craftTime: number;
  /** per slot: "Stileron 0.56 SCU" + affected property */
  ingredients: Array<{ label: string; property: string | null }>;
}

// '—' is the internal missing-value sentinel (kept out of the filter
// dropdowns); cells render it as a uniform muted "n/a"
const na = <span className={styles.na}>n/a</span>;
const cell = (v: string) => (v === '—' ? na : v);

// faceted selects: each offers only values reachable under the other
// active filters (see lib/facets); an empty list disables the control
const FACETS: Array<FacetDef<LibraryRow>> = [
  { key: 'type', all: 'all types', get: (r) => r.type },
  { key: 'sub', all: 'all subtypes', get: (r) => r.subtype },
  { key: 'class', all: 'all classes', get: (r) => r.classifier },
  { key: 'grade', all: 'all grades', get: (r) => r.grade },
  { key: 'size', all: 'all sizes', get: (r) => r.size, sort: (a, b) => Number(a) - Number(b) },
];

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

  // favorite/owned marks (scmdb-style) are signed-in-only
  const signedIn = Boolean(useOptionalAuth()?.session);
  const { data: flags } = useBlueprintFlags(signedIn);
  const setFlags = useSetBlueprintFlags();
  // SCMDB replica mode (010): OWNED marks mirror scmdb.net and are
  // read-only; favorites never flow through their sink and stay ours
  const { data: integ, isPending: integPending } = useIntegration('scmdb', signedIn);
  const replicated = integ?.enabled === true;
  const replicaTooltip =
    'Governed by your selection on scmdb.net — we copy any changes you make there';
  const toggleFlag = (bpUuid: string, which: 'favorite' | 'owned') => {
    if (replicated && which === 'owned') return;
    const f = flags?.get(bpUuid) ?? { favorite: false, owned: false };
    setFlags.mutate({ blueprintUuid: bpUuid, flags: { ...f, [which]: !f[which] } });
  };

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
  const ownedOnly = searchParams.get('owned') === '1';
  const favoritesOnly = searchParams.get('fav') === '1';
  const facetValues = Object.fromEntries(
    FACETS.map((f) => [f.key, searchParams.get(f.key) ?? '']),
  );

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

  const facetOpts = useMemo(
    () => facetOptions(rows, FACETS, facetValues),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [rows, searchParams],
  );

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (nameFilter.trim() && fuzzyScore(nameFilter, r.name) < WORD_START_SCORE)
          return false;
        const f = flags?.get(r.bpUuid);
        if (ownedOnly && !f?.owned) return false;
        if (favoritesOnly && !f?.favorite) return false;
        return facetMatches(r, FACETS, facetValues);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [rows, nameFilter, ownedOnly, favoritesOnly, flags, searchParams],
  );

  const anyFilter =
    nameFilter !== '' || ownedOnly || favoritesOnly ||
    Object.values(facetValues).some(Boolean);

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

  const toggleParam = (key: string) => () =>
    update((p) => {
      if (p.get(key) === '1') p.delete(key);
      else p.set(key, '1');
      p.delete('page');
    }, true);

  return (
    <div className={styles.page}>
      {signedIn && !integPending && integ === null && (
        <div className={styles.promo}>
          Hunting blueprints?{' '}
          <a href="https://scmdb.net" target="_blank" rel="noreferrer noopener">
            SCMDB
          </a>
          &apos;s mission database tracks rep, XP and BP awards live while you play —
          far better than anything Bosun does. Connect it once and your owned
          blueprints mirror here automatically.{' '}
          <Link to="/settings/integrations/scmdb">Set it up ›</Link>
        </div>
      )}
      <FilterBar
        search={{ value: nameFilter, placeholder: 'Item name…', onChange: setFilter('q') }}
        selects={[
          ...FACETS.map((f) => ({
            key: f.key,
            all: f.all,
            options: facetOpts.get(f.key) ?? [],
            value: facetValues[f.key],
            onChange: setFilter(f.key),
          })),
        ]}
        toggles={
          signedIn
            ? [
                { key: 'owned', label: 'Owned', active: ownedOnly, onToggle: toggleParam('owned') },
                { key: 'fav', label: 'Favorites', active: favoritesOnly, onToggle: toggleParam('fav') },
              ]
            : []
        }
        anyActive={anyFilter}
        onClear={() => setSearchParams({}, { replace: true })}
        count={{ visible: visible.length, total: rows.length }}
      />

      {isPending && <p className={styles.hint}>loading dataset…</p>}

      {!isPending && (
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {signedIn && <th className={styles.flagCol} aria-label="flags" />}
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
                onClick={() =>
                  navigate(`/crafting/${r.bpUuid}`, {
                    state: { librarySearch: searchParams.toString() },
                  })
                }
              >
                {signedIn && (
                  <td className={styles.flagCol}>
                    <button
                      className={flags?.get(r.bpUuid)?.favorite ? styles.flagOn : styles.flagBtn}
                      title="favorite"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFlag(r.bpUuid, 'favorite');
                      }}
                    >
                      ★
                    </button>
                    <button
                      className={flags?.get(r.bpUuid)?.owned ? styles.flagOwned : styles.flagBtn}
                      title={replicated ? replicaTooltip : 'owned'}
                      disabled={replicated}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFlag(r.bpUuid, 'owned');
                      }}
                    >
                      ✔
                    </button>
                  </td>
                )}
                <td className={styles.nameCol}>{r.name}</td>
                <td>{cell(r.type)}</td>
                <td>{cell(r.subtype)}</td>
                <td>{cell(r.classifier)}</td>
                <td className={styles.narrowCol}>{cell(r.grade)}</td>
                <td className={styles.narrowCol}>{cell(r.size)}</td>
                {Array.from({ length: INGREDIENT_COLUMNS }, (_, i) => {
                  const ing = r.ingredients[i];
                  return (
                    <td key={i} className={styles.ingCol}>
                      {ing ? (
                        <>
                          <span className={styles.ingLabel}>{cell(ing.label)}</span>
                          {ing.property && (
                            <span className={styles.ingProperty}>{ing.property}</span>
                          )}
                        </>
                      ) : (
                        na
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

