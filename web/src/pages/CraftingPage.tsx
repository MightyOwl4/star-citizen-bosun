import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  CraftAdvancedSearch,
  type PropChip,
  type PropState,
  type SourceKind,
} from '@/components/CraftAdvancedSearch/CraftAdvancedSearch';
import { CraftLensesBridge, CraftStockBridge } from '@/components/CraftAdvancedSearch/CraftStockBridge';
import { CraftUseSummary } from '@/components/CraftUseSummary/CraftUseSummary';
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
import type { CraftSource } from '@/lib/api/craftStock';
import {
  buildUses, coverage, isActiveQuery, matchUses, summarize,
  type Coverage, type CraftStock, type RankFilter, type Use, type UseQuery,
} from '@/lib/craftUses';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { round3 } from '@/lib/quantity';
import { allPrimaryKeys, headlineKey, tierOf, TIER_RANK, type StatTier } from '@/lib/statPriority';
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
  ingredients: Array<{ slot: number; label: string; property: string | null; tier: StatTier }>;
  /** 053: every slot option as a use — the advanced search reads these */
  uses: Use[];
  /** the primary's craftability under the name: "+14% [+15%] → 45% [46%]" */
  readout?: PrimaryReadout;
  /** every material any slot option accepts (the material facet) */
  materials: string[];
  /** 073: nothing in the game is known to give this blueprint */
  noSource: boolean;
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

/** a visible row plus what the advanced search (053) found in it */
interface Hit {
  row: LibraryRow;
  /** slot ordinal → the use that matched there; null when not searching */
  matched: Map<number, Use> | null;
  cover: Coverage | null;
  rank: StatTier | null;
}

const NO_PROPS: ReadonlySet<string> = new Set();
const csv = (v: string | null) => (v ?? '').split(',').filter(Boolean);
const useLabelQty = (u: Use) => (u.kind === 'resource' ? `${u.quantity} SCU` : `×${u.quantity}`);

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

  // 053: one name per canonical subject (a gem item reads as its commodity)
  const subjectNames = useMemo(() => {
    const names = new Map<string, string>(items.map((i) => [i.uuid, i.name]));
    for (const m of materials) names.set(m.uuid, displayMaterialName(m.name));
    return names;
  }, [items, materials]);
  const nameOf = (uuid: string) => subjectNames.get(uuid) ?? '?';
  const usesByBp = useMemo(
    () => buildUses(blueprints, items, options, modifiers),
    [blueprints, items, options, modifiers],
  );

  const allRows = useMemo<LibraryRow[]>(() => {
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
          if (!o) return { slot: s.ordinal, label: s.name ?? '—', property: null, tier };
          const subject = o.material_uuid
            ? displayMaterialName(materialsByUuid.get(o.material_uuid)?.name ?? '?')
            : (itemsByUuid.get(o.item_uuid ?? '')?.name ?? '?');
          const qty = o.kind === 'resource' ? `${o.quantity} SCU` : `×${o.quantity}`;
          return {
            slot: s.ordinal,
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
          uses: usesByBp.get(bp.uuid) ?? [],
          noSource: bp.source_state === 'none',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [blueprints, items, materials, slots, options, modifiers, properties, statsByItem, usesByBp]);

  // ---- filters + page, all URL-backed (?q=&type=&class=&grade=&size=
  // &page=) — see lib/urlTableState
  const {
    searchParams, nameFilter, facetValues,
    setFilter, setPage, toggleParam, patch, clearAll, flag, pageFor,
  } = useUrlTableState(FACETS.map((f) => f.key));
  const ownedOnly = flag('owned');
  const favoritesOnly = flag('fav');
  // 073: blueprints nothing is known to give are hidden unless asked
  // for (?nosrc=1) — from the list, its facets and the advanced search
  // alike. One the player owns is never hidden.
  const showNoSource = flag('nosrc');
  const { rows, hiddenNoSource } = useMemo(() => {
    const kept = allRows.filter((r) => !r.noSource || flags?.get(r.bpUuid)?.owned === true);
    return {
      rows: showNoSource ? allRows : kept,
      hiddenNoSource: allRows.length - kept.length,
    };
  }, [allRows, flags, showNoSource]);

  // ---- 053 advanced search: all of it in the URL (?adv=&src=&m=&rank=
  // &prop=&xprop=&cov=), see specs/web/053
  const formOpen = flag('adv');
  const [stock, setStock] = useState<CraftStock | null>(null);
  const [lenses, setLenses] = useState<Array<{ id: number; name: string }>>([]);
  const srcParam = searchParams.get('src') ?? 'pick';
  const source: SourceKind = !signedIn
    ? 'pick'
    : srcParam === 'mine' ? 'mine' : srcParam.startsWith('lens') ? 'lens' : 'pick';
  const lensParam = srcParam.startsWith('lens:') ? Number(srcParam.slice(5)) : null;
  const lensId = source === 'lens' ? (lensParam ?? lenses[0]?.id ?? null) : null;
  const stockSource = useMemo<CraftSource | null>(
    () =>
      !formOpen ? null
      : source === 'mine' ? { kind: 'mine' }
      : source === 'lens' && lensId !== null ? { kind: 'lens', lensId }
      : null,
    [formOpen, source, lensId],
  );
  const stockPending = stockSource !== null && stock === null;
  // Picked searches no stock, but the summary still says what I hold of
  // each material — so a signed-in form always has my free Materials
  // loaded, for display only
  const bridgeSource = useMemo<CraftSource | null>(
    () => stockSource ?? (formOpen && signedIn ? { kind: 'mine' } : null),
    [stockSource, formOpen, signedIn],
  );
  const pickedParam = searchParams.get('m');
  const picked = useMemo(() => csv(pickedParam), [pickedParam]);
  const rankParam = searchParams.get('rank');
  const rank: RankFilter = rankParam === 'primary' || rankParam === 'secondary' ? rankParam : 'any';
  const propParam = searchParams.get('prop');
  const xpropParam = searchParams.get('xprop');
  const include = useMemo(() => new Set(csv(propParam)), [propParam]);
  const exclude = useMemo(() => new Set(csv(xpropParam)), [xpropParam]);
  const coveredOnly = flag('cov') && source !== 'pick';
  // a drill-down from the summary: one material out of the source
  const focus = searchParams.get('only');

  const query = useMemo<UseQuery | null>(() => {
    if (!formOpen) return null;
    const subjects =
      source === 'pick'
        ? picked.length > 0 ? new Set(picked) : null
        : new Set(stock?.keys() ?? []);
    // the focus narrows WITHIN the source, so coverage keeps its stock
    const focused =
      focus && (subjects === null || subjects.has(focus)) ? new Set([focus]) : subjects;
    return { subjects: focused, rank, include, exclude };
  }, [formOpen, source, picked, stock, rank, include, exclude, focus]);
  const searching = query !== null && isActiveQuery(query);

  // every subject any recipe takes — what the picker offers
  const candidates = useMemo(() => {
    const seen = new Map<string, 'scu' | 'count'>();
    for (const r of rows) {
      for (const u of r.uses) {
        if (!seen.has(u.subjectUuid)) seen.set(u.subjectUuid, u.kind === 'resource' ? 'scu' : 'count');
      }
    }
    return [...seen.entries()]
      .map(([uuid, unit]) => ({ uuid, name: subjectNames.get(uuid) ?? '?', unit }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, subjectNames]);

  // while the form is open it owns the material; the simple facet rests
  const standardValues = formOpen ? { ...facetValues, mat: '' } : facetValues;

  const facetOpts = useMemo(
    () => facetOptions(rows, FACETS, standardValues),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [rows, searchParams],
  );

  // the standard filters (name, facets, flags) — the form narrows these
  const standard = useMemo(
    () =>
      rows.filter((r) => {
        if (nameFilter.trim() && fuzzyScore(nameFilter, r.name) < WORD_START_SCORE)
          return false;
        const f = flags?.get(r.bpUuid);
        if (ownedOnly && !f?.owned) return false;
        if (favoritesOnly && !f?.favorite) return false;
        return facetMatches(r, FACETS, standardValues);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [rows, nameFilter, ownedOnly, favoritesOnly, flags, searchParams],
  );

  const { visible, matchedUses } = useMemo(() => {
    if (!searching || !query) {
      return {
        visible: standard.map<Hit>((row) => ({ row, matched: null, cover: null, rank: null })),
        matchedUses: [] as Use[],
      };
    }
    const hits: Hit[] = [];
    const all: Use[] = [];
    for (const row of standard) {
      const found = matchUses(row.uses, query);
      if (found.length === 0) continue;
      const cover = stock && source !== 'pick' ? coverage(row.uses, stock) : null;
      if (coveredOnly && cover?.crafts == null) continue;
      const matched = new Map<number, Use>();
      let best: StatTier = 'tertiary';
      for (const u of found) {
        if (!matched.has(u.slotOrdinal)) matched.set(u.slotOrdinal, u);
        if (TIER_RANK[u.rank] < TIER_RANK[best]) best = u.rank;
      }
      hits.push({ row, matched, cover, rank: best });
      all.push(...found);
    }
    // best use first; rows arrive name-sorted and the sort is stable
    hits.sort((a, b) => TIER_RANK[a.rank!] - TIER_RANK[b.rank!]);
    return { visible: hits, matchedUses: all };
  }, [standard, searching, query, stock, source, coveredOnly]);

  const summaries = useMemo(() => summarize(matchedUses), [matchedUses]);

  // the properties on offer follow the standard filters and the source,
  // never the property filter itself (a picked chip must stay clickable)
  const propChips = useMemo<PropChip[]>(() => {
    if (!query) return [];
    const open: UseQuery = { ...query, rank: 'any', include: NO_PROPS, exclude: NO_PROPS };
    const tiers = new Map<string, StatTier>();
    for (const r of standard) {
      for (const u of matchUses(r.uses, open)) {
        for (const p of u.props) {
          const t = tiers.get(p.key);
          if (t === undefined || TIER_RANK[p.tier] < TIER_RANK[t]) tiers.set(p.key, p.tier);
        }
      }
    }
    for (const k of [...include, ...exclude]) if (!tiers.has(k)) tiers.set(k, 'tertiary');
    const label = new Map(properties.map((p) => [p.key, p.name ?? p.key]));
    return [...tiers.entries()]
      .map(([key, tier]) => ({ key, tier, name: label.get(key) ?? key }))
      // by name: the chevron already says the rank, and a list sorted by
      // rank hid Integrity in the middle (user, 2026-12-12)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [standard, query, include, exclude, properties]);
  const propLabel = (key: string) => propChips.find((p) => p.key === key)?.name ?? key;

  // what the search sees of a material: the source's stock, per quality
  const unitOf = useMemo(() => new Map(candidates.map((c) => [c.uuid, c.unit])), [candidates]);
  const heldOf = (uuid: string) => {
    if (!stock) return null;
    const lots = stock.get(uuid) ?? [];
    const fmt = (n: number) => (unitOf.get(uuid) === 'count' ? `×${round3(n)}` : `${round3(n)} SCU`);
    const byQuality = [...lots].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
    const where = source === 'lens' ? 'exposed by this lens' : 'free in your Materials';
    return {
      label: fmt(lots.reduce((sum, l) => sum + l.quantity, 0)),
      title:
        lots.length === 0
          ? `nothing ${where}`
          : `${where}: ` + byQuality.map((l) => `${fmt(l.quantity)} q${l.quality ?? '?'}`).join(', '),
      none: lots.length === 0,
    };
  };

  const propState = (key: string): PropState =>
    exclude.has(key) ? 'exclude' : include.has(key) ? 'include' : 'off';
  const setProp = (key: string, next: PropState) => {
    const inc = new Set(include);
    const exc = new Set(exclude);
    inc.delete(key);
    exc.delete(key);
    if (next === 'include') inc.add(key);
    if (next === 'exclude') exc.add(key);
    patch({ prop: [...inc].join(','), xprop: [...exc].join(',') });
  };

  const toggleAdvanced = () => {
    if (formOpen) {
      // hand a single picked material back to the simple dropdown
      const back = source === 'pick' && picked.length === 1 ? nameOf(picked[0]) : null;
      patch({ adv: null, src: null, m: null, only: null, rank: null, prop: null, xprop: null, cov: null, mat: back });
      return;
    }
    const carried = facetValues.mat
      ? candidates.find((c) => c.name === facetValues.mat)?.uuid
      : undefined;
    patch({ adv: '1', mat: null, m: carried ?? null });
  };

  const anyFilter =
    nameFilter !== '' || ownedOnly || favoritesOnly || searching || coveredOnly ||
    Object.values(standardValues).some(Boolean);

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
        <p className={styles.helpText}>
          <b>Advanced</b> turns the library around: pick materials — or your own stock, or a
          lens — and see what they are used for. The line above the table counts the recipes
          per stat; click a count to see just those. With your stock as the source, each row
          says how many of its slots you can fill.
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
            value: standardValues[f.key],
            onChange: setFilter(f.key),
            disabledReason:
              formOpen && f.key === 'mat' ? 'set in the advanced search below' : undefined,
          })),
        ]}
        extra={
          <button
            type="button"
            className={formOpen ? styles.advOn : styles.advBtn}
            aria-expanded={formOpen}
            title="search from the material: what is it used for, what can my stock craft"
            onClick={toggleAdvanced}
          >
            Advanced {formOpen ? '▴' : '▾'}
          </button>
        }
        toggles={[
          ...(hiddenNoSource > 0
            ? [
                {
                  key: 'nosrc',
                  label: `Hide no known source · ${hiddenNoSource}`,
                  title:
                    `Hide blueprints with no known source: ${hiddenNoSource} blueprint${hiddenNoSource === 1 ? '' : 's'} ` +
                    'that no mission, event or trade is known to give. One you mark as owned is always shown.',
                  active: !showNoSource,
                  onToggle: toggleParam('nosrc'),
                },
              ]
            : []),
          ...(signedIn
            ? [
                { key: 'owned', label: 'Owned', active: ownedOnly, onToggle: toggleParam('owned') },
                { key: 'fav', label: 'Favorites', active: favoritesOnly, onToggle: toggleParam('fav') },
              ]
            : []),
        ]}
        anyActive={anyFilter}
        onClear={() => clearAll(['adv', 'nosrc'])}
        count={{ visible: visible.length, total: rows.length }}
      />

      {formOpen && (
        <CraftAdvancedSearch
          signedIn={signedIn}
          source={source}
          onSource={(v) => patch(v === 'pick' ? { src: null, cov: null, only: null } : { src: v, only: null })}
          lenses={lenses}
          lensId={lensId}
          onLens={(id) => patch({ src: `lens:${id}`, only: null })}
          picked={picked}
          candidates={candidates}
          nameOf={nameOf}
          onPicked={(uuids) => patch({ m: uuids.join(','), only: null })}
          rank={rank}
          onRank={(r) => patch({ rank: r === 'any' ? null : r })}
          props={propChips}
          propState={propState}
          onProp={setProp}
          coveredOnly={coveredOnly}
          onCoveredOnly={(on) => patch({ cov: on ? '1' : null })}
        />
      )}
      {formOpen && signedIn && <CraftLensesBridge onLenses={setLenses} />}
      {bridgeSource && signedIn && (
        <CraftStockBridge source={bridgeSource} versionId={versionId} onStock={setStock} />
      )}
      {searching && !isPending && !stockPending && (
        <CraftUseSummary
          summaries={summaries}
          nameOf={nameOf}
          propName={propLabel}
          activeProps={include}
          heldOf={heldOf}
          focus={focus}
          onFocus={(uuid) => patch({ only: uuid })}
          onDrill={(uuid, key) =>
            patch({
              only: uuid,
              prop: [...new Set([...include, key])].join(','),
              xprop: [...exclude].filter((k) => k !== key).join(','),
            })
          }
        />
      )}

      {isPending && <Loading label="loading dataset …" />}
      {!isPending && stockPending && <Loading label="loading your stock …" />}

      {!isPending && !stockPending && (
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
            {paged.map(({ row: r, matched, cover }) => (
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
                    {(() => {
                      const owned = flags?.get(r.bpUuid)?.owned === true;
                      // 073: no known source reads as a ✕ where the grey
                      // tick would be — unless the player owns it
                      const unobtainable = r.noSource && !owned;
                      return (
                        <button
                          className={owned ? styles.flagOwned : unobtainable ? styles.flagNoSource : styles.flagBtn}
                          title={
                            replicated
                              ? replicaTooltip
                              : unobtainable
                                ? 'no known source — click if you own it anyway'
                                : 'owned'
                          }
                          aria-label={unobtainable ? 'no known source; mark as owned' : 'owned'}
                          disabled={replicated}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFlag(r.bpUuid, 'owned');
                          }}
                        >
                          {unobtainable ? '✕' : '✔'}
                        </button>
                      );
                    })()}
                  </td>
                )}
                <td className={styles.nameCol}>
                  {r.name}
                  {!signedIn && r.noSource && (
                    <span className={styles.noSource} title="no known source">
                      ✕
                    </span>
                  )}
                  {cover && cover.total > 0 && (
                    <span
                      className={cover.crafts !== null ? styles.coverFull : styles.cover}
                      title={
                        cover.crafts !== null
                          ? 'every slot can be filled from this stock — an upper estimate of the crafts it allows'
                          : 'slots this stock can fill'
                      }
                    >
                      {cover.crafts !== null
                        ? `up to ~${cover.crafts}`
                        : `${cover.covered}/${cover.total}`}
                    </span>
                  )}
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
                  // a matched slot shows the option that matched — it may
                  // not be the slot's first one
                  const use = ing ? matched?.get(ing.slot) : undefined;
                  return (
                    <td key={i} className={use ? styles.ingMatch : styles.ingCol}>
                      {ing ? (
                        <>
                          <span className={styles.ingLabel}>
                            {use ? `${nameOf(use.subjectUuid)} ${useLabelQty(use)}` : cell(ing.label)}
                          </span>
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

      {!isPending && !stockPending && pageCount > 1 && (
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
