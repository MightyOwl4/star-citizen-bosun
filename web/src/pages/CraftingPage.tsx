import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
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
  useItemStatsByKey,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { Loading } from '@/components/Loading/Loading';
import { PageHelp } from '@/components/PageHelp/PageHelp';
import { TierMark } from '@/components/TierMark/TierMark';
import { COMPONENT_STAT_MAP, primaryReadout, type PrimaryReadout } from '@/lib/componentStats';
import { formatCraftTime } from '@/lib/craftQuality';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { allPrimaryKeys, headlineKey, tierOf, type StatTier } from '@/lib/statPriority';
import { PAGE_SIZE, useUrlTableState } from '@/lib/urlTableState';
import type { SlotModifierRow, SlotOptionRow, SlotRow } from '@/types/crafting';
import styles from './CraftingPage.module.scss';

// the data tops out at 4 slots (31 sniper-rifle recipes; nothing has 5+)
const INGREDIENT_COLUMNS = 4;

// the base stats behind every curated primary (026) — one bulk read so
// each row can say where its best craft lands
const PRIMARY_STAT_KEYS = [
  ...new Set(
    allPrimaryKeys()
      .map((k) => COMPONENT_STAT_MAP[k])
      .filter((spec) => spec && !spec.deltaOnly)
      .map((spec) => spec.stat.split('|')[1]),
  ),
];

interface LibraryRow {
  bpUuid: string;
  name: string;
  type: string;
  subtype: string;
  classifier: string;
  grade: string;
  size: string;
  craftTime: number;
  /** per slot: "Stileron 0.56 SCU" + the headline property it moves, ranked (026) */
  ingredients: Array<{ label: string; property: string | null; tier: StatTier }>;
  /** the primary's craftability under the name: "+14% [+15%] → 45% [46%]" */
  readout?: PrimaryReadout;
  /** every material any slot option accepts (the material facet) */
  materials: string[];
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
  { key: 'mat', all: 'all materials', get: (r) => r.materials[0] ?? '—', values: (r) => r.materials },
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
  const { data: modifiers = [], isPending: modsPending } = useSlotModifiers(versionId);
  const { data: properties = [], isPending: propsPending } = useCraftingProperties(versionId);
  const { data: statsByItem, isPending: statsPending } = useItemStatsByKey(versionId, PRIMARY_STAT_KEYS);
  // the queries land WHOLE but at different times — a partial render
  // shows "(unnamed)" rows or chevrons/readouts popping in late; hold
  // the table until everything it draws is in (paging fetches the big
  // tables in parallel batches, so the wait is round-trips, not rows)
  const isPending =
    itemsPending || bpsPending || matsPending || slotsPending || optsPending ||
    modsPending || propsPending || statsPending;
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
    // the material facet sees EVERY option a slot accepts, not just the shown one
    const matsByBp = new Map<string, Set<string>>();
    for (const o of options) {
      if (!o.material_uuid) continue;
      const set = matsByBp.get(o.blueprint_uuid) ?? new Set<string>();
      set.add(displayMaterialName(materialsByUuid.get(o.material_uuid)?.name ?? '?'));
      matsByBp.set(o.blueprint_uuid, set);
    }
    const modsByBp = new Map<string, SlotModifierRow[]>();
    for (const m of modifiers) {
      const list = modsByBp.get(m.blueprint_uuid) ?? [];
      list.push(m);
      modsByBp.set(m.blueprint_uuid, list);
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
        const mods = modsByBp.get(bp.uuid) ?? [];
        const readout = primaryReadout(item?.type, mods, statsByItem?.get(bp.output_item_uuid));
        const ingredients = bpSlots.map((s) => {
          const o = optionByKey.get(`${bp.uuid}|${s.ordinal}`);
          const key = headlineKey(
            item?.type,
            mods.filter((m) => m.slot_ordinal === s.ordinal).map((m) => m.property_key),
          );
          const tier: StatTier = key ? tierOf(item?.type, key) : 'tertiary';
          if (!o) return { label: s.name ?? '—', property: null, tier };
          const subject = o.material_uuid
            ? displayMaterialName(materialsByUuid.get(o.material_uuid)?.name ?? '?')
            : (itemsByUuid.get(o.item_uuid ?? '')?.name ?? '?');
          const qty = o.kind === 'resource' ? `${o.quantity} SCU` : `×${o.quantity}`;
          return {
            label: `${subject} ${qty}`,
            property: key ? (propName.get(key) ?? key) : null,
            tier,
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
          readout: readout ?? undefined,
          materials: [...(matsByBp.get(bp.uuid) ?? [])].sort(),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [blueprints, items, materials, slots, options, modifiers, properties, statsByItem]);

  // ---- filters + page, all URL-backed (?q=&type=&class=&grade=&size=
  // &page=) — see lib/urlTableState
  const {
    searchParams, nameFilter, facetValues,
    setFilter, setPage, toggleParam, clearAll, flag, pageFor,
  } = useUrlTableState(FACETS.map((f) => f.key));
  const ownedOnly = flag('owned');
  const favoritesOnly = flag('fav');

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

  const { page, pageCount } = pageFor(visible.length);
  const paged = useMemo(
    () => visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [visible, page],
  );

  if (!version) {
    return <p className={styles.hint}>No dataset synced yet — run the data sync first.</p>;
  }

  return (
    <div className={styles.page}>
      <PageHelp title="Reading a recipe row">
        <p className={styles.helpText}>
          The chevrons rank what a recipe moves, the same marks as the workbench:{' '}
          <span className={styles.helpMark}><TierMark tier="primary" /></span> the stat that
          matters for this kind of item, <span className={styles.helpMark}><TierMark tier="secondary" /></span>{' '}
          a nice-to-have. Each ingredient is tagged with the stat it drives.
        </p>
        <p className={styles.helpSample}>
          <TierMark tier="primary" />
          +13.5% <span className={styles.readoutMax}>[+15%]</span> {'→'} 45%{' '}
          <span className={styles.readoutMax}>[46%]</span>
        </p>
        <p className={styles.helpText}>
          Under the name: how well the primary stat can be crafted.
        </p>
        <ul className={styles.helpList}>
          <li>
            <b>+13.5%</b> — the hard-but-realistic ceiling, crafted from <b>q950</b> materials
            — high-tier drops you can farm or trade for.
          </li>
          <li>
            <b className={styles.readoutMax}>[+15%]</b> — the maximum with perfect q1000
            materials. They do drop — but so rarely that they are hard to obtain, so it
            stays dimmed.
          </li>
          <li>
            <b>{'→'} 45% [46%]</b> — where each lands the item&apos;s stat, from its base
            (a 40% heavy core, in this example).
          </li>
        </ul>
      </PageHelp>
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
        onClear={clearAll}
        count={{ visible: visible.length, total: rows.length }}
      />

      {isPending && <Loading label="loading dataset …" />}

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
                <td className={styles.nameCol}>
                  {r.name}
                  {r.readout && (
                    <span className={styles.readout}>
                      <TierMark tier="primary" />
                      {r.readout.realistic}
                      {r.readout.theoretical !== r.readout.realistic && (
                        <span className={styles.readoutMax}>{` [${r.readout.theoretical}]`}</span>
                      )}
                      {r.readout.crafted && (
                        <>
                          {' → '}
                          {r.readout.crafted.realistic}
                          {r.readout.crafted.theoretical !== r.readout.crafted.realistic && (
                            <span className={styles.readoutMax}>{` [${r.readout.crafted.theoretical}]`}</span>
                          )}
                        </>
                      )}
                    </span>
                  )}
                </td>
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
                            <span className={styles.ingProperty}>
                              <TierMark tier={ing.tier} />
                              {ing.property}
                            </span>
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
