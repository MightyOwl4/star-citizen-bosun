import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useCurrentBuild } from '@/lib/currentBuild';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import {
  useBlueprintRewardPools,
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useDismantleBlacklist,
  useItems,
  useItemStats,
  useLocations,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { useBlueprintFlags, useSetBlueprintFlags } from '@/lib/api/blueprintFlags';
import { blueprintSourceLine } from '@/lib/blueprintSource';
import { useAddWishlistEntry, useWishlist } from '@/lib/api/wishlist';
import { useIntegration } from '@/lib/api/integrations';
import { useOptionalAuth } from '@/lib/auth';
import { ProviderButtons } from '@/components/ProviderButton/ProviderButton';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { useAllReservations } from '@/lib/api/reservations';
import { itemsCovered, stockByQuality, stockNote } from '@/lib/slotStock';
import { uniqueItemByCommodity } from '@/lib/wishlistAllocation';
import { mapPresetToSibling, setSiblingsOf } from '@/lib/armorSet';
import { storageLocationsOf } from '@/lib/locationPicker';
import { CraftItemDialog, type CraftSlotLine } from './CraftItemDialog';
import { WishlistSetDialog, type SetPieceRow } from './WishlistSetDialog';
import { PresetDeleteDialog } from './PresetDeleteDialog';
import { OrgWishlistAddButton } from './OrgWishlistAdd';
import {
  presetNameProblem,
  presetSaveError,
  PRESET_NAME_MAX,
  useCraftPresets,
  useDeletePreset,
  useRenamePreset,
  useSavePreset,
  useSetDefaultPreset,
  type CraftPreset,
} from '@/lib/api/presets';
import { evaluatePiecewise, formatCraftTime, formatDelta, modifierDelta, snapToStops } from '@/lib/craftQuality';
import { averageQuality, formatQualityRange, matchesPreset } from '@/lib/presetQuality';
import { COMPONENT_STAT_MAP, componentStatLines, craftedText, fmtNum, type StatLine } from '@/lib/componentStats';
import { productSpecs } from '@/lib/productStats';
import { headlineKey, orderByTier, tierOf, type StatTier } from '@/lib/statPriority';
import { TierMark } from '@/components/TierMark/TierMark';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import { DISMANTLE_QUALITY, specialsByMaterial } from '@/lib/specialTiers';
import type { ItemStatRow, SlotModifierRow, SlotOptionRow } from '@/types/crafting';
import { ClockIcon } from '@/components/Icons/Icons';
import styles from './CraftingDetailPage.module.scss';

/**
 * Crafting details (feature 004): scmdb-style fab page — named
 * ingredient slots with quality sliders (snap = the ore's tier
 * constants, free = 0–1000), live property-modifier readouts, product
 * stats, and nameable presets with a default that pre-loads sliders.
 */
export function CraftingDetailPage() {
  const { blueprintUuid } = useParams<{ blueprintUuid: string }>();
  const location = useLocation();
  // favorite/owned chips (010); owned is read-only in scmdb replica mode
  // the page is open to visitors: the calculator is game data only.
  // Everything of the player's own (marks, presets, wishlist, crafting
  // from stock) needs a session and is replaced by a sign-in panel.
  const signedIn = Boolean(useOptionalAuth()?.session);
  const { data: flags } = useBlueprintFlags(signedIn);
  const setFlags = useSetBlueprintFlags();
  const { data: integ } = useIntegration('scmdb', signedIn);
  const { selected: version } = useGameVersion();
  const currentBuild = useCurrentBuild(version?.build);
  const versionId = version?.id ?? null;

  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: materials = [], isPending: materialsPending } = useMaterials(versionId);
  const { data: slots = [], isPending: slotsPending } = useBlueprintSlots(versionId);
  const { data: options = [], isPending: optionsPending } = useSlotOptions(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
  const { data: blacklist = [] } = useDismantleBlacklist(versionId);
  const { data: allTiers = [], isPending: tiersPending } = useAllQualityTiers(versionId);
  // the craft flow (Stash intake): stock to deduct, places to stash to
  const { data: holdings = [] } = useHoldings();
  const { data: catalogLocations = [] } = useLocations(versionId);

  const bp = blueprints.find((b) => b.uuid === blueprintUuid) ?? null;
  // 073: where the blueprint comes from, from the game's reward pools
  const { data: rewardPools = [] } = useBlueprintRewardPools(versionId, bp?.uuid ?? null);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  // gem holdings live under the commodity material's uuid while slots
  // claim the gem ITEM — the wishlist's bridge, reused for deduction
  const itemByCommodity = useMemo(() => uniqueItemByCommodity(items), [items]);
  const storageLocations = useMemo(
    () => storageLocationsOf(catalogLocations),
    [catalogLocations],
  );
  const output = bp ? (itemsByUuid.get(bp.output_item_uuid) ?? null) : null;

  const { data: stats = [] } = useItemStats(versionId, output?.uuid ?? null);
  const { data: presets = [], isPending: presetsQueryPending } = useCraftPresets(
    output?.uuid ?? null,
  );
  // a visitor's preset query never runs — it must not hold the page
  const presetsPending = signedIn && presetsQueryPending;
  const savePreset = useSavePreset();
  const setDefault = useSetDefaultPreset();
  const deletePreset = useDeletePreset();
  const renamePreset = useRenamePreset();

  const propName = useMemo(
    () => new Map(properties.map((p) => [p.key, p.name ?? p.key])),
    [properties],
  );
  // refined material uuid → its raw ore (tier constants key off the raw)
  const rawByRefined = useMemo(
    () =>
      new Map(
        materials
          .filter((m) => m.refines_to_uuid !== null)
          .map((m) => [m.refines_to_uuid!, m.uuid]),
      ),
    [materials],
  );

  interface SlotView {
    ordinal: number;
    name: string | null;
    option: SlotOptionRow | null;
    mods: SlotModifierRow[];
    /** snap stops = the ore's quality tier constants, ascending */
    stops: number[];
    /** the T3 constant — the "reasonably accessible" baseline */
    t3: number | null;
    minQuality: number;
    subjectName: string;
    code: string | null;
    /** what a holding of this slot's material is filed under: the
     * material, or a gem's item and its commodity (067) */
    stockSubjects: string[];
  }

  const slotViews = useMemo<SlotView[]>(() => {
    if (!bp) return [];
    const tiersByMaterial = new Map<string, Array<{ index: number; value: number }>>();
    for (const t of allTiers) {
      // gradation only — special tiers (018) never join the ladder, so
      // t3 stays the index-3 constant and the polyfill trigger below
      // still means "no gradation rows"
      if (t.kind !== 'gradation') continue;
      const list = tiersByMaterial.get(t.material_uuid) ?? [];
      list.push({ index: t.tier_index, value: t.quality_value });
      tiersByMaterial.set(t.material_uuid, list);
    }
    const specials = specialsByMaterial(allTiers, materials);
    return slots
      .filter((s) => s.blueprint_uuid === bp.uuid)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((s) => {
        const option =
          options.find((o) => o.blueprint_uuid === bp.uuid && o.slot_ordinal === s.ordinal) ??
          null;
        const mods = modifiers.filter(
          (m) => m.blueprint_uuid === bp.uuid && m.slot_ordinal === s.ordinal,
        );
        let subjectName = '—';
        let code: string | null = null;
        let tiers: Array<{ index: number; value: number }> = [];
        let subjectUuid: string | null = null;
        // synced tiers win; the curated vocab polyfills materials the
        // wiki carries no deposit data for (orphan harvestables)
        const tiersFor = (uuid: string) => {
          const synced = tiersByMaterial.get(rawByRefined.get(uuid) ?? uuid);
          if (synced && synced.length > 0) return synced;
          const name = materialsByUuid.get(uuid)?.name;
          return (name ? curatedQualityTiers(name) : null) ?? [];
        };
        if (option?.material_uuid) {
          const mat = materialsByUuid.get(option.material_uuid);
          if (mat) {
            subjectName = displayMaterialName(mat.name);
            code = elementCodeFor(mat.name);
            tiers = tiersFor(mat.uuid);
            subjectUuid = mat.uuid;
          }
        } else if (option?.item_uuid) {
          const it = itemsByUuid.get(option.item_uuid);
          subjectName = it?.name ?? '—';
          // gem items carry their commodity link (002b) — tier
          // constants and the element code live on that material
          const commodity = it?.commodity_uuid
            ? materialsByUuid.get(it.commodity_uuid)
            : undefined;
          if (commodity) {
            code = elementCodeFor(commodity.name);
            tiers = tiersFor(commodity.uuid);
            subjectUuid = commodity.uuid;
          }
        }
        // q500 joins the stops when the material comes back from
        // shop/loot dismantles (018) — that stock genuinely exists
        const linked = subjectUuid
          ? [subjectUuid, rawByRefined.get(subjectUuid)].filter(
              (u): u is string => u !== undefined,
            )
          : [];
        const dismantleCapable = linked.some((u) => specials.get(u)?.dismantle);
        return {
          ordinal: s.ordinal,
          name: s.name,
          option,
          mods,
          stops: [
            ...new Set([
              ...tiers.map((t) => t.value),
              ...(dismantleCapable ? [DISMANTLE_QUALITY] : []),
            ]),
          ].sort((a, b) => a - b),
          t3: tiers.find((t) => t.index === 3)?.value ?? null,
          minQuality: option?.min_quality ?? 0,
          subjectName,
          code,
          stockSubjects: [option?.material_uuid, option?.item_uuid, subjectUuid].filter(
            (u, i, all): u is string => typeof u === 'string' && all.indexOf(u) === i,
          ),
        };
      });
  }, [bp, slots, options, modifiers, allTiers, materials, materialsByUuid, itemsByUuid, rawByRefined]);

  // ---- slider state (011: precise/range is a global switch,
  // orthogonal to snap/free; qualities holds the precise value or the
  // range's lower bound, qualitiesMax the upper bound in range mode)
  // 067: which quality pills you hold stock for, and how far it goes —
  // held, and free once the wishlist and the other claims are out
  const claims = useAllReservations(versionId);
  const stockBySlot = useMemo(
    () =>
      new Map(
        slotViews.map((s) => [
          s.ordinal,
          stockByQuality(holdings, claims, new Set(s.stockSubjects)),
        ]),
      ),
    [slotViews, holdings, claims],
  );

  const [mode, setMode] = useState<'snap' | 'free'>('snap');
  const [rangeMode, setRangeMode] = useState(false);
  const [qualities, setQualities] = useState<Record<number, number>>({});
  const [qualitiesMax, setQualitiesMax] = useState<Record<number, number>>({});
  // the loaded preset the configurator is linked to (011)
  const [linkedId, setLinkedId] = useState<number | null>(null);
  // "+ Wishlist" (015) — per preset card; a card flips to a checkmark
  // after its preset lands
  const addToWishlist = useAddWishlistEntry();
  const [wishlistedIds, setWishlistedIds] = useState<ReadonlySet<number>>(new Set());
  // a preset targeted by open wishes can't just vanish (00060) — the
  // delete flow shows the blast radius and takes the wishes down first
  const { data: wishlistData } = useWishlist();
  const [presetDelete, setPresetDelete] = useState<CraftPreset | null>(null);

  // armor-set fan-out: the same key family = the suit's pieces
  const setSize = useMemo(
    () => (bp ? setSiblingsOf(bp, blueprints).length : 0),
    [bp, blueprints],
  );
  const [setDialog, setSetDialog] = useState<{
    preset: CraftPreset;
    pieces: SetPieceRow[];
  } | null>(null);
  const openSetDialog = (p: CraftPreset) => {
    if (!bp) return;
    const optionsOf = (uuid: string) => options.filter((o) => o.blueprint_uuid === uuid);
    const src = optionsOf(bp.uuid);
    const pieces = setSiblingsOf(bp, blueprints).flatMap((sib): SetPieceRow[] => {
      const item = itemsByUuid.get(sib.output_item_uuid);
      if (!item) return [];
      const isSource = sib.uuid === bp.uuid;
      return [{
        bp: sib,
        item,
        values: isSource ? p.values : mapPresetToSibling(p.values, src, optionsOf(sib.uuid)),
        isSource,
      }];
    });
    setSetDialog({ preset: p, pieces });
  };
  const initializedFor = useRef<string | null>(null);

  // Baseline = the T3 constant (bracket 700–799): reasonably accessible
  // in the 'verse, unlike q1000 — and truer than the flat 500 other
  // tools default to (user call 2026-07-19).
  const defaultQuality = (s: SlotView): number =>
    Math.max(s.minQuality, s.t3 ?? (s.stops.length > 0 ? snapToStops(750, s.stops) : 500));

  // no material exists below the lowest tier constant — the real floor
  // of every quality control, snap AND free mode; the text inputs
  // apply it on blur so typing intermediate digits stays possible
  const floorOf = (s: SlotView): number => Math.max(s.minQuality, s.stops[0] ?? 0);

  const qOf = (s: SlotView): number => qualities[s.ordinal] ?? defaultQuality(s);
  const qMaxOf = (s: SlotView): number =>
    rangeMode ? Math.max(qOf(s), qualitiesMax[s.ordinal] ?? qOf(s)) : qOf(s);

  const applyPreset = (p: CraftPreset) => {
    const nextMin: Record<number, number> = {};
    const nextMax: Record<number, number> = {};
    for (const s of slotViews) {
      const v = p.values.get(s.ordinal);
      const lo = v !== undefined ? Math.max(v.min, s.minQuality) : defaultQuality(s);
      nextMin[s.ordinal] = lo;
      nextMax[s.ordinal] = Math.max(lo, v?.max ?? lo);
    }
    setRangeMode(p.mode === 'range');
    setQualities(nextMin);
    setQualitiesMax(nextMax);
    setLinkedId(p.id);
  };

  useEffect(() => {
    if (!bp || slotViews.length === 0) return;
    // initialize only once EVERYTHING the defaults depend on is loaded —
    // materials resolve slot subjects, tiers give the snap stops,
    // presets may carry the default
    if (materialsPending || slotsPending || optionsPending || tiersPending || presetsPending)
      return;
    if (initializedFor.current === bp.uuid) return;
    initializedFor.current = bp.uuid;
    // arriving from an OWNED unit (a Stash row or craft-log entry)
    // pre-loads its slot mix — the page then describes the item in
    // hand, not a default build; beats even the starred preset,
    // unlinked like any hand-set values (the reset button is the way
    // back to defaults)
    const unit = location.state as {
      unitQualities?: Array<[number, number]>;
      unitQuality?: number | null;
    } | null;
    if (unit?.unitQualities?.length || typeof unit?.unitQuality === 'number') {
      const mix = new Map(unit.unitQualities ?? []);
      const next: Record<number, number> = {};
      for (const s of slotViews) {
        const q = mix.get(s.ordinal) ?? unit.unitQuality ?? defaultQuality(s);
        next[s.ordinal] = Math.min(1000, Math.max(s.minQuality, q));
      }
      setRangeMode(false);
      setQualities(next);
      setQualitiesMax({ ...next });
      setLinkedId(null);
      return;
    }
    // arriving from a WISH loads the preset that wish targets, linked —
    // it beats the starred one (the wishlist's way back to its preset)
    const wished = presets.find(
      (p) => p.id === (location.state as { presetId?: number } | null)?.presetId,
    );
    if (wished) {
      applyPreset(wished);
      return;
    }
    const def = presets.find((p) => p.is_default);
    if (def) {
      applyPreset(def); // the starred preset auto-loads AND arrives linked
      return;
    }
    const next: Record<number, number> = {};
    for (const s of slotViews) next[s.ordinal] = defaultQuality(s);
    setQualities(next);
    setQualitiesMax({ ...next });
    setLinkedId(null);
  }, [bp, slotViews, presets]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQuality = (s: SlotView, raw: number, bound: 'min' | 'max' = 'min') => {
    const clamped = Math.min(1000, Math.max(s.minQuality, raw));
    const value = mode === 'snap' ? snapToStops(clamped, s.stops) : clamped;
    if (bound === 'min') {
      setQualities((q) => ({ ...q, [s.ordinal]: value }));
      // dragging min past max pushes max along
      setQualitiesMax((q) => ({ ...q, [s.ordinal]: Math.max(value, q[s.ordinal] ?? value) }));
    } else {
      setQualitiesMax((q) => ({ ...q, [s.ordinal]: value }));
      setQualities((q) => ({ ...q, [s.ordinal]: Math.min(value, q[s.ordinal] ?? value) }));
    }
  };

  // returning to snap mode pulls free-set values onto the ladder —
  // an arbitrary q left hanging between stops would silently persist
  const switchMode = (m: 'snap' | 'free') => {
    setMode(m);
    if (m !== 'snap') return;
    const resnap = (vals: Record<number, number>): Record<number, number> => {
      const out = { ...vals };
      for (const s of slotViews) {
        if (out[s.ordinal] !== undefined && s.stops.length > 0) {
          out[s.ordinal] = snapToStops(out[s.ordinal], s.stops);
        }
      }
      return out;
    };
    setQualities(resnap);
    setQualitiesMax(resnap);
  };

  // ---- linked preset + save flows (011)
  const presetMode = rangeMode ? ('range' as const) : ('precise' as const);
  const currentValues = (): Array<[number, { min: number; max: number }]> =>
    slotViews.map((s) => [s.ordinal, { min: qOf(s), max: qMaxOf(s) }]);
  const linked = presets.find((p) => p.id === linkedId) ?? null;
  const dirty = linked !== null && !matchesPreset(presetMode, currentValues(), linked);

  const persist = async (presetId: number | undefined, name: string) => {
    if (!output || slotViews.length === 0) return;
    const id = await savePreset.mutateAsync({
      itemUuid: output.uuid,
      name,
      mode: presetMode,
      values: currentValues().map(([o, v]) => [
        o,
        { min: v.min, max: rangeMode ? v.max : null },
      ]),
      presetId,
    });
    setLinkedId(id);
  };

  // hovering a preset-card ingredient pings its configurator slot
  const [pingOrdinal, setPingOrdinal] = useState<number | null>(null);
  // the craft flow (Stash intake) — precise configs only
  const [craftOpen, setCraftOpen] = useState(false);

  // rename-in-place on a card (never touches values)
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameText, setRenameText] = useState('');
  // 071: a refused name (too long, already taken) keeps the field open
  // with the reason — what was typed is never thrown away
  const [renameError, setRenameError] = useState<string | null>(null);
  const stopRename = () => {
    setRenamingId(null);
    setRenameError(null);
  };
  const commitRename = async () => {
    const name = renameText.trim();
    const current = presets.find((p) => p.id === renamingId)?.name;
    if (!name || !output || renamingId === null || name === current) return stopRename();
    const problem = presetNameProblem(name);
    if (problem) return setRenameError(problem);
    try {
      await renamePreset.mutateAsync({ itemUuid: output.uuid, presetId: renamingId, name });
      stopRename();
    } catch (e) {
      setRenameError(presetSaveError(e));
    }
  };

  // back to square one: T3 baselines, precise mode, no linked preset
  const resetConfigurator = () => {
    const next: Record<number, number> = {};
    for (const s of slotViews) next[s.ordinal] = defaultQuality(s);
    setRangeMode(false);
    setQualities(next);
    setQualitiesMax({ ...next });
    setLinkedId(null);
  };

  // save-as-new naming flow (shared by the column footer and the
  // linked card's "Save as new…")
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNameError, setNewNameError] = useState<string | null>(null);
  const stopNaming = () => {
    setNaming(false);
    setNewName('');
    setNewNameError(null);
  };
  const saveAsNew = async () => {
    const name = newName.trim();
    if (!name || presetNameProblem(name)) return;
    try {
      await persist(undefined, name);
      stopNaming();
    } catch (e) {
      setNewNameError(presetSaveError(e));
    }
  };

  const blacklistSet = useMemo(() => new Set(blacklist), [blacklist]);
  /** the material whose dismantle-blacklist note is open, if any */
  const [blacklistNote, setBlacklistNote] = useState<string | null>(null);
  useEffect(() => {
    if (blacklistNote === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBlacklistNote(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blacklistNote]);

  const statMap = useMemo(
    () => new Map(stats.map((s) => [`${s.grp}|${s.key}`, s])),
    [stats],
  );
  // ship guns that fire in a sequence carry no mode name, only a type
  const isWeapon = statMap.has('fire_modes|0.name') || statMap.has('fire_modes|0.type');

  // slot modifier deltas per property key, combined ADDITIVELY across
  // slots (scmdb-verified: two ×1.025 slots → +5.00% exactly). In
  // range mode both bounds are evaluated (curves are monotonic in
  // practice) so the crafted columns can show ranges. The stats panel
  // maps property keys to the stat lines they move — a curated map,
  // since property keys and raw stat paths share no vocabulary.
  const propertyDeltas = useMemo(() => {
    const at = (pick: (s: SlotView) => number): Map<string, number> => {
      const out = new Map<string, number>();
      for (const s of slotViews) {
        for (const key of new Set(s.mods.map((m) => m.property_key))) {
          const mult = evaluatePiecewise(
            s.mods.filter((m) => m.property_key === key),
            pick(s),
          );
          if (mult !== null) out.set(key, (out.get(key) ?? 0) + modifierDelta(key, mult));
        }
      }
      return out;
    };
    return { min: at(qOf), max: at(qMaxOf) };
  }, [slotViews, qualities, qualitiesMax, rangeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // 026: every non-weapon gets the same base → crafted → delta table,
  // driven by the curated property → stat map, ordered by tier
  const componentLines = useMemo(
    () =>
      isWeapon
        ? []
        : componentStatLines(
            output?.type ?? null,
            slotViews.flatMap((s) => s.mods.map((m) => m.property_key)),
            statMap,
            propertyDeltas,
            propName,
          ),
    [isWeapon, output?.type, slotViews, statMap, propertyDeltas, propName],
  );
  const hasStatsPanel = isWeapon || componentLines.length > 0;

  // the curated specifications under the slots: an allowlist over the
  // raw stats, minus what the crafted panel above already prints
  const specGroups = useMemo(() => {
    const shown = new Set<string>();
    for (const l of componentLines) {
      const spec = COMPONENT_STAT_MAP[l.key];
      // the resistance row stays whole: Physical missing from six reads as a gap
      if (spec && l.base !== '—' && !spec.stat.startsWith('damage_resistance|')) shown.add(spec.stat);
    }
    return productSpecs(statMap, { shown, general: !hasStatsPanel });
  }, [statMap, componentLines, hasStatsPanel]);
  // with specifications the page is: configurator | specifications,
  // presets across the bottom; without them (nothing to list) the
  // presets keep the second column
  const hasSpecs = specGroups.length > 0;
  const presetClass = hasSpecs ? styles.presetRow : styles.presetCol;
  const presetRule = hasSpecs ? (
    <div className={styles.specRule}>
      <h3 className={styles.specLegend}>presets</h3>
    </div>
  ) : null;

  // 026: a preset card leads with the primary stat at the preset's
  // qualities — "Max. Shield Strength 3,485", not an average quality
  const presetHeadline = (p: { values: Map<number, { min: number; max: number | null }> }):
    { label: string; value: string } | null => {
    const primary = headlineKey(
      output?.type,
      slotViews.flatMap((s) => s.mods.map((m) => m.property_key)),
    );
    if (!primary || tierOf(output?.type, primary) !== 'primary') return null;
    const at = (pick: (v: { min: number; max: number | null }) => number): number | null => {
      let total = 0;
      let any = false;
      for (const s of slotViews) {
        const pv = p.values.get(s.ordinal);
        const segs = s.mods.filter((m) => m.property_key === primary);
        if (!pv || segs.length === 0) continue;
        const mult = evaluatePiecewise(segs, pick(pv));
        if (mult === null) continue;
        total += modifierDelta(primary, mult);
        any = true;
      }
      return any ? total : null;
    };
    const lo = at((v) => v.min);
    const hi = at((v) => v.max ?? v.min);
    if (lo === null || hi === null) return null;
    const d = { min: Math.min(lo, hi), max: Math.max(lo, hi) };
    const line = componentStatLines(output?.type, [primary], statMap, { min: new Map([[primary, d.min]]), max: new Map([[primary, d.max]]) }, propName)[0];
    const label = propName.get(primary) ?? primary;
    if (line?.crafted) return { label, value: line.crafted };
    const pct = (x: number) => formatDelta(primary, x, 1);
    return { label, value: d.min === d.max ? pct(d.min) : `${pct(d.min)} – ${pct(d.max)}` };
  };

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;
  if (!bp || !output) return <p className={styles.hint}>Blueprint not found in this dataset.</p>;

  // the library passes its filter/page query along so "Back" restores
  // the exact view (deep links land on the bare library)
  const librarySearch = (location.state as { librarySearch?: string } | null)?.librarySearch;

  const myFlags = flags?.get(bp.uuid) ?? { favorite: false, owned: false };
  const replicated = integ?.enabled === true;
  const toggleFlag = (which: 'favorite' | 'owned') => {
    if (replicated && which === 'owned') return;
    setFlags.mutate({
      blueprintUuid: bp.uuid,
      flags: { ...myFlags, [which]: !myFlags[which] },
    });
  };

  // the craft dialog confirms exactly what the sliders say
  const craftSlots: CraftSlotLine[] = slotViews
    .filter((s) => s.option !== null)
    .map((s) => ({
      ordinal: s.ordinal,
      subjectUuid: s.option!.material_uuid ?? s.option!.item_uuid!,
      subjectName: s.subjectName,
      quality: qOf(s),
      required: s.option!.quantity,
      unit: s.option!.kind === 'item' ? ('count' as const) : ('scu' as const),
    }));
  const craftQuality =
    averageQuality(craftSlots.map((l) => ({ min: l.quality, max: null })))?.min ?? 500;

  return (
    <div className={styles.page}>
      <Link
        to={`/crafting${librarySearch ? `?${librarySearch}` : ''}`}
        className={styles.back}
      >
        ← Back to library
      </Link>

      <header className={styles.header}>
        {output.image_url ? (
          <img
            className={styles.image}
            // true-ratio layout: fixed height, width follows the image
            // (portrait keeps its spot, landscape widens and shifts the
            // title); unknown dims fall back to the square
            style={
              output.image_width && output.image_height
                ? {
                    width: `${Math.min(
                      240,
                      Math.max(54, Math.round((96 * output.image_width) / output.image_height)),
                    )}px`,
                    objectFit: 'contain',
                  }
                : undefined
            }
            src={output.image_url}
            alt=""
          />
        ) : (
          <div className={styles.imagePlaceholder} aria-hidden>
            ∅
          </div>
        )}
        <div className={styles.identity}>
          {/* what it is sits beside the name: the sub-type alone, since
              it implies the type ("Quantum Drive" says ship component);
              the type stands in when there is no sub-type */}
          <h2 className={styles.title}>
            {output.name}
            {(output.sub_type_label ?? bp.fab_subtype ?? output.type_label ?? bp.fab_type) && (
              <span className={styles.titleKind}>
                {output.sub_type_label ?? bp.fab_subtype ?? output.type_label ?? bp.fab_type}
              </span>
            )}
          </h2>
          <p className={styles.meta}>
            {[
              output.classifier,
              output.grade && `grade ${output.grade}`,
              output.size !== null && `size ${output.size}`,
              output.rarity,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className={styles.meta}>
            {(() => {
              const line = blueprintSourceLine(bp, rewardPools);
              return (
                <span
                  className={line.state === 'none' ? styles.noSource : undefined}
                  title={line.detail}
                >
                  {line.text}
                </span>
              );
            })()}
          </p>
          <p className={styles.metaTime} title="craft time">
            <ClockIcon size={14} />
            <span className={styles.srOnly}>craft time </span>
            {formatCraftTime(bp.craft_time_seconds)}
          </p>
          {bp.incomplete && (
            <p className={styles.meta}>
              <span
                className={styles.pending}
                title="The game's files name an ingredient the Catalog does not have yet. It appears here once the game data describes it; until then the recipe below is short of it."
              >
                an ingredient is pending
              </span>{' '}
              — the recipe below is short of it
            </p>
          )}
        </div>
        {signedIn && (
        <div className={styles.flagPills}>
          <button
            className={myFlags.favorite ? styles.pillFav : styles.pill}
            onClick={() => toggleFlag('favorite')}
          >
            {myFlags.favorite ? '✓ ' : ''}★ Favorite
          </button>
          <button
            className={myFlags.owned ? styles.pillOwned : styles.pill}
            disabled={replicated}
            title={
              replicated
                ? 'Governed by your selection on scmdb.net — we copy any changes you make there'
                : undefined
            }
            onClick={() => toggleFlag('owned')}
          >
            {myFlags.owned ? '✓ ' : ''}Owned
          </button>
          <button
            className={styles.pill}
            disabled={rangeMode || craftSlots.length === 0}
            title={
              rangeMode
                ? 'range values cannot craft a specific item — switch to precise'
                : 'craft this item with the configured qualities'
            }
            onClick={() => setCraftOpen(true)}
          >
            ⚒ Craft
          </button>
        </div>
        )}
        {hasStatsPanel && (
          <span className={`${styles.headerLegend} ${styles.headerLegendLeft}`} aria-hidden>
            product stats
          </span>
        )}
        <span className={styles.headerLegend} aria-hidden>
          {hasSpecs ? 'specifications' : 'presets'}
        </span>
      </header>

      <div className={hasSpecs ? styles.bodySpecs : styles.body}>
      <div className={styles.main}>
      {isWeapon && (
        <WeaponStats
          statMap={statMap}
          deltas={propertyDeltas}
          itemType={output?.type ?? null}
          propName={propName}
        />
      )}
      {!isWeapon && componentLines.length > 0 && (
        <section className={styles.statsPanel}>
          <div className={styles.wsChips}>
            {knownManufacturer(statMap.get('base|manufacturer')?.value_text) && (
              <span className={styles.wsManufacturer}>{statMap.get('base|manufacturer')!.value_text}</span>
            )}
            {massText(statMap.get('base|mass')?.value_num) && (
              <span className={styles.wsChip}>{massText(statMap.get('base|mass')?.value_num)}</span>
            )}
            {statMap.get('base|size')?.value_num != null && (
              <span className={styles.wsChip}>S{fmtNum(statMap.get('base|size')!.value_num!, 0)}</span>
            )}
          </div>
          <StatTable lines={componentLines} />
        </section>
      )}

      <div className={styles.modeBar}>
        <span className={styles.sectionLabel}>slider mode</span>
        <div className={styles.toggle}>
          <button
            className={mode === 'snap' ? styles.toggleActive : styles.toggleBtn}
            onClick={() => switchMode('snap')}
          >
            Snap
          </button>
          <button
            className={mode === 'free' ? styles.toggleActive : styles.toggleBtn}
            onClick={() => switchMode('free')}
          >
            Free
          </button>
        </div>
        <div className={styles.toggle}>
          <button
            className={!rangeMode ? styles.toggleActive : styles.toggleBtn}
            onClick={() => setRangeMode(false)}
          >
            Precise
          </button>
          <button
            className={rangeMode ? styles.toggleActive : styles.toggleBtn}
            onClick={() => {
              // opening a range: min stays put, max starts one tier up
              // (a collapsed range reads as a stuck slider)
              setQualitiesMax(() => {
                const next: Record<number, number> = {};
                for (const s of slotViews) {
                  const lo = qOf(s);
                  const nextStop = s.stops.find((v) => v > lo);
                  next[s.ordinal] = nextStop ?? Math.min(1000, lo + 100);
                }
                return next;
              });
              setRangeMode(true);
            }}
          >
            Range
          </button>
        </div>
        {linked && (
          <span className={dirty ? styles.linkedDirty : styles.linkedBadge}>
            {dirty ? '● ' : '✓ '}
            {linked.name}
          </span>
        )}
        <button
          className={styles.resetBtn}
          title="back to defaults: T3 baselines, precise mode, unlinked"
          onClick={resetConfigurator}
        >
          Reset
        </button>
      </div>


      <section className={styles.slots}>
        {slotViews.map((s) => {
          const q = qOf(s);
          const qMax = qMaxOf(s);
          const unitLabel = s.option?.kind === 'item' ? '×' : 'SCU';
          return (
            <div
              key={s.ordinal}
              className={
                pingOrdinal === s.ordinal ? `${styles.slot} ${styles.slotPing}` : styles.slot
              }
              onAnimationEnd={() => setPingOrdinal(null)}
            >
              <div className={styles.slotHead}>
                <h3 className={styles.slotName}>{slotTitle(s.name, s.ordinal)}</h3>
                <span className={styles.slotSubject}>
                  {s.code && <ElementTile code={s.code} size="2.2em" fontSize="0.72rem" />}
                  {s.subjectName}
                </span>
                {s.option?.material_uuid && blacklistSet.has(s.option.material_uuid) && (
                  <button
                    className={styles.blacklistBadge}
                    title="not recovered when the item is taken apart — click for details"
                    onClick={() => setBlacklistNote(s.subjectName)}
                  >
                    ⚠ on dismantle blacklist
                  </button>
                )}
                <span className={styles.slotQty}>
                  {s.option
                    ? s.option.kind === 'item'
                      ? `${unitLabel}${s.option.quantity}`
                      : `${s.option.quantity} ${unitLabel}`
                    : '—'}
                  {s.minQuality > 0 && (
                    <span className={styles.minQ}> (min q{s.minQuality})</span>
                  )}
                </span>
              </div>
              <div className={styles.sliderRow}>
                <span className={styles.sectionLabel}>quality</span>
                {rangeMode ? (
                  <>
                    <input
                      className={styles.qInput}
                      inputMode="numeric"
                      value={q}
                      onChange={(e) => {
                        const v = Number(e.target.value.replace(/\D/g, '') || '0');
                        setQuality(s, v, 'min');
                      }}
                      onBlur={() => setQuality(s, Math.max(floorOf(s), q), 'min')}
                    />
                    <DualSlider
                      min={floorOf(s)}
                      lo={q}
                      hi={qMax}
                      onLo={(v) => setQuality(s, v, 'min')}
                      onHi={(v) => setQuality(s, v, 'max')}
                    />
                    <input
                      className={styles.qInput}
                      inputMode="numeric"
                      value={qMax}
                      onChange={(e) => {
                        const v = Number(e.target.value.replace(/\D/g, '') || '0');
                        setQuality(s, v, 'max');
                      }}
                      onBlur={() => setQuality(s, Math.max(floorOf(s), qMax), 'max')}
                    />
                  </>
                ) : (
                  <>
                    <input
                      type="range"
                      className={styles.slider}
                      min={floorOf(s)}
                      max={1000}
                      step={1}
                      value={q}
                      onChange={(e) => setQuality(s, Number(e.target.value))}
                    />
                    <input
                      className={styles.qInput}
                      inputMode="numeric"
                      value={q}
                      onChange={(e) => {
                        const v = Number(e.target.value.replace(/\D/g, '') || '0');
                        setQuality(s, v);
                      }}
                      onBlur={() => setQuality(s, Math.max(floorOf(s), q))}
                    />
                  </>
                )}
              </div>
              {mode === 'snap' && s.stops.length > 0 && (
                <div className={styles.stops}>
                  {s.stops.map((v) => {
                    const onBound = v === q || (rangeMode && v === qMax);
                    const inside = rangeMode && v > q && v < qMax;
                    // 067: stock of exactly this quality — said by a dot
                    // before the number (the border is the selection's):
                    // filled when the free part covers one item of this
                    // slot, a hollow ring when held but spoken for
                    const stock = stockBySlot.get(s.ordinal)?.get(v);
                    const perItem = Number(s.option?.quantity ?? 0);
                    const unit = s.option?.kind === 'item' ? 'count' : 'scu';
                    return (
                      <button
                        key={v}
                        data-stock={
                          stock ? (itemsCovered(stock.free, perItem) > 0 ? 'free' : 'held') : undefined
                        }
                        title={stock ? stockNote(stock, perItem, unit) : undefined}
                        className={
                          onBound ? styles.stopActive : inside ? styles.stopIn : styles.stop
                        }
                        // range mode: a click moves the nearest bound
                        onClick={() =>
                          setQuality(
                            s,
                            v,
                            rangeMode && Math.abs(v - qMax) < Math.abs(v - q) ? 'max' : 'min',
                          )
                        }
                      >
                        q{v}
                      </button>
                    );
                  })}
                </div>
              )}
              {s.mods.length > 0 && (
                <div className={styles.modRow}>
                  {orderByTier(output?.type, [...new Set(s.mods.map((m) => m.property_key))], (k) => k).map((key) => {
                    const segs = s.mods.filter((m) => m.property_key === key);
                    const mult = evaluatePiecewise(segs, q);
                    const multHi = rangeMode ? evaluatePiecewise(segs, qMax) : mult;
                    if (mult === null || multHi === null) return null;
                    const pct = (m: number) =>
                      formatDelta(key, modifierDelta(key, m), 2);
                    const ranged = rangeMode && multHi !== mult;
                    // the % sign lies for inverted properties (less
                    // recoil is good): color by the quality side of
                    // the curve instead — above 500 is a good bet.
                    // Each bound wears its own side: a range straddling
                    // q500 legitimately holds a red AND a green end.
                    const colorFor = (quality: number) =>
                      quality > 500
                        ? styles.modUp
                        : quality < 500
                          ? styles.modDown
                          : styles.modFlat;
                    return (
                      <div key={key} className={styles.mod}>
                        <span className={styles.modName}>
                          <TierMark tier={tierOf(output?.type, key)} />
                          {propName.get(key) ?? key}
                        </span>
                        <span className={styles.modValue}>
                          <span className={colorFor(q)}>{pct(mult)}</span>
                          {ranged && (
                            <>
                              {' – '}
                              <span className={colorFor(qMax)}>{pct(multHi)}</span>
                            </>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {s.mods.length === 0 && (
                <p className={styles.slotNote}>
                  moves no stat — any quality
                  {s.minQuality > 0 ? ` from q${s.minQuality}` : ''} does the job
                </p>
              )}
            </div>
          );
        })}
      </section>

      {blacklistNote !== null && (
        <div className={styles.noteOverlay} onClick={() => setBlacklistNote(null)}>
          <div
            className={styles.noteDialog}
            role="dialog"
            aria-modal="true"
            aria-label="Dismantle blacklist"
            onClick={(e) => e.stopPropagation()}
          >
            <strong>{blacklistNote} is on the dismantle blacklist</strong>
            <p>
              Taking a crafted item apart gives back part of the materials that went into it.
              The game keeps a list of materials that are exempt from that — the dismantle
              blacklist — and {blacklistNote} is on it.
            </p>
            <p>
              What it means here: the {blacklistNote} this recipe takes is spent for good.
              Dismantle the finished item and the other materials come back, this one does
              not — so crafting it as a stepping stone, or to re-roll for better quality
              later, costs you the {blacklistNote} every time.
            </p>
            <div className={styles.noteFoot}>
              <button className={styles.noteClose} onClick={() => setBlacklistNote(null)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      </div>

      {/* the second column is the item's fixed numbers, so the page has
          a full face for a visitor with no presets; the presets take
          the full width underneath (011, amended 2026-12-28) */}
      {hasSpecs && (
        <aside className={styles.specCol}>
          <section className={styles.statsPanel}>
            {specGroups.map((g) => (
              <div key={g.title} className={styles.statGroup}>
                <h4 className={styles.statSummary}>{g.title}</h4>
                <dl className={styles.statList}>
                  {g.rows.map((r) => (
                    <div key={r.label} className={styles.stat}>
                      <dt>{r.label}</dt>
                      <dd title={r.value}>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
        </aside>
      )}

      {!signedIn && (
        <aside className={presetClass}>
          {presetRule}
          <p className={styles.hint}>
            The calculator is yours to use. Sign in to save presets, wishlist this item, mark
            the blueprint as owned, or craft it from your own stock.
          </p>
          <div className={styles.signIn}>
            <ProviderButtons />
          </div>
        </aside>
      )}
      {signedIn && (
      <aside className={presetClass}>
        {presetRule}
        {presets.length === 0 && (
          <>
            <p className={styles.hint}>Only saved presets can be wishlisted.</p>
            <p className={styles.hint}>
              No presets yet — dial in the sliders and save the first one below.
            </p>
          </>
        )}
        {presets.map((p) => {
          const isLinked = p.id === linkedId;
          const avg = averageQuality([...p.values.values()]);
          const headline = presetHeadline(p);
          return (
            <article
              key={p.id}
              className={isLinked ? styles.presetCardLinked : styles.presetCard}
            >
              <div className={styles.presetCardHead}>
                {renamingId === p.id ? (
                  <input
                    className={styles.presetInput}
                    autoFocus
                    value={renameText}
                    aria-invalid={(renameError ?? presetNameProblem(renameText)) !== null}
                    onChange={(e) => {
                      setRenameText(e.target.value);
                      setRenameError(null);
                    }}
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename();
                      if (e.key === 'Escape') stopRename();
                    }}
                  />
                ) : (
                  <span className={styles.presetCardName}>{p.name}</span>
                )}
                {renamingId !== p.id && (
                  <button
                    className={styles.presetRename}
                    title="rename"
                    onClick={() => {
                      setRenamingId(p.id);
                      setRenameText(p.name);
                    }}
                  >
                    ✎
                  </button>
                )}
                {p.mode === 'range' && <span className={styles.presetModeTag}>range</span>}
                <button
                  className={p.is_default ? styles.presetStarOn : styles.presetStar}
                  title={p.is_default ? 'default preset (click to unset)' : 'set as default'}
                  onClick={() =>
                    setDefault.mutate({
                      itemUuid: output.uuid,
                      presetId: p.is_default ? null : p.id,
                    })
                  }
                >
                  ★
                </button>
              </div>
              {renamingId === p.id && <PresetNameNote text={renameText} error={renameError} />}
              <div className={styles.presetAvg}>
                <span className={styles.presetAvgValue}>
                  {headline ? headline.value : avg ? formatQualityRange(avg) : '—'}
                </span>
                <span className={styles.presetAvgLabel}>
                  {headline ? headline.label : 'avg quality'}
                  {headline && avg && (
                    <span className={styles.presetAvgSub}> · avg q {formatQualityRange(avg)}</span>
                  )}
                </span>
              </div>
              <ul className={styles.presetMats}>
                {slotViews.map((s) => {
                  const pv = p.values.get(s.ordinal);
                  if (!pv) return null;
                  // the slot's headline property (026: the primary for the type) as a %-only range
                  const key = headlineKey(output?.type, s.mods.map((m) => m.property_key)) ?? undefined;
                  const segs = key
                    ? s.mods.filter((m) => m.property_key === key)
                    : [];
                  const lo = segs.length ? evaluatePiecewise(segs, pv.min) : null;
                  const hi = segs.length
                    ? evaluatePiecewise(segs, pv.max ?? pv.min)
                    : null;
                  const pct = (m: number) =>
                    formatDelta(key ?? null, modifierDelta(key ?? null, m), 1);
                  return (
                    <li
                      key={s.ordinal}
                      className={styles.presetMat}
                      title={s.subjectName}
                      onMouseEnter={() => setPingOrdinal(s.ordinal)}
                    >
                      {s.code ? (
                        <ElementTile code={s.code} size="1.9em" fontSize="0.68rem" />
                      ) : (
                        <span className={styles.presetMatNoTile} aria-hidden />
                      )}
                      <span className={styles.presetMatQ}>
                        {formatQualityRange({ min: pv.min, max: pv.max ?? pv.min })}
                      </span>
                      <span className={styles.presetMatPct}>
                        {lo !== null && hi !== null
                          ? lo === hi
                            ? pct(lo)
                            : `${pct(lo)} – ${pct(hi)}`
                          : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className={styles.presetActions}>
                {isLinked ? (
                  dirty ? (
                    <>
                      <span className={styles.linkedDirty}>● unsaved</span>
                      <button
                        className={styles.presetBtn}
                        disabled={savePreset.isPending}
                        onClick={() => void persist(p.id, p.name)}
                      >
                        Save
                      </button>
                      <button className={styles.presetBtn} onClick={() => setNaming(true)}>
                        Save as new…
                      </button>
                    </>
                  ) : (
                    <span className={styles.linkedBadge}>✓ linked</span>
                  )
                ) : (
                  <button className={styles.presetBtn} onClick={() => applyPreset(p)}>
                    Load
                  </button>
                )}
                <button
                  className={styles.presetBtn}
                  disabled={addToWishlist.isPending}
                  title="plan this craft — this preset rides along, live"
                  onClick={() =>
                    addToWishlist.mutate(
                      { blueprintUuid: bp.uuid, presetId: p.id },
                      {
                        onSuccess: () =>
                          setWishlistedIds((s) => new Set(s).add(p.id)),
                      },
                    )
                  }
                >
                  {wishlistedIds.has(p.id) ? '✓ wishlisted' : '+ Wishlist'}
                </button>
                {/* org goals are preset-based the same way (022) — the
                    button only exists for owners of at least one org */}
                <OrgWishlistAddButton
                  blueprintUuid={bp.uuid}
                  preset={p}
                  className={styles.presetBtn}
                />
                {setSize > 1 && (
                  <button
                    className={styles.presetBtn}
                    title="wishlist every piece of this armor set — the preset carries onto each"
                    onClick={() => openSetDialog(p)}
                  >
                    + Set…
                  </button>
                )}
                <button
                  className={styles.presetDelete}
                  title="delete preset"
                  onClick={() => {
                    const openRefs = (wishlistData?.entries ?? []).filter(
                      (e) => e.preset_id === p.id && e.crafted_count < e.count,
                    );
                    if (wishlistData !== undefined && openRefs.length === 0) {
                      deletePreset.mutate({ itemUuid: output.uuid, presetId: p.id });
                      if (isLinked) setLinkedId(null);
                    } else {
                      // open wishes target it (or the list is still
                      // loading) — the dialog spells out the cost
                      setPresetDelete(p);
                    }
                  }}
                >
                  ✕
                </button>
              </div>
            </article>
          );
        })}
        <div className={styles.presetNew}>
          {naming ? (
            <>
              <input
                className={styles.presetInput}
                autoFocus
                placeholder="preset name…"
                value={newName}
                aria-invalid={(newNameError ?? presetNameProblem(newName)) !== null}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNewNameError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveAsNew();
                  if (e.key === 'Escape') stopNaming();
                }}
              />
              <button
                className={styles.presetBtn}
                disabled={newName.trim() === '' || presetNameProblem(newName) !== null || savePreset.isPending}
                onClick={() => void saveAsNew()}
              >
                Save
              </button>
              <button className={styles.presetDelete} onClick={stopNaming}>
                ✕
              </button>
              <PresetNameNote text={newName} error={newNameError} />
            </>
          ) : (
            <button className={styles.presetNewBtn} onClick={() => setNaming(true)}>
              + Save current as preset…
            </button>
          )}
        </div>
      </aside>
      )}
      </div>

      {presetDelete && (
        <PresetDeleteDialog
          preset={presetDelete}
          blueprints={blueprints}
          itemsByUuid={itemsByUuid}
          onDeleted={() => {
            if (linkedId === presetDelete.id) setLinkedId(null);
          }}
          onClose={() => setPresetDelete(null)}
        />
      )}
      {setDialog && (
        <WishlistSetDialog
          preset={setDialog.preset}
          pieces={setDialog.pieces}
          onClose={() => setSetDialog(null)}
        />
      )}
      {craftOpen && (
        <CraftItemDialog
          itemName={output.name}
          itemUuid={output.uuid}
          blueprintUuid={bp?.uuid}
          productQuality={craftQuality}
          slots={craftSlots}
          holdings={holdings}
          itemByCommodity={itemByCommodity}
          storageLocations={storageLocations}
          recordedBuild={currentBuild}
          onClose={() => setCraftOpen(false)}
        />
      )}
    </div>
  );
}

/** Dual-thumb range slider: two overlaid native inputs, thumbs stay
 * interactive, a filled band marks the selected span. `min` is the
 * material's real floor (its lowest tier constant) so the track spans
 * only reachable qualities. */
function DualSlider({
  min,
  lo,
  hi,
  onLo,
  onHi,
}: {
  min: number;
  lo: number;
  hi: number;
  onLo: (v: number) => void;
  onHi: (v: number) => void;
}) {
  const span = Math.max(1, 1000 - min);
  const pct = (v: number) => ((Math.max(min, v) - min) / span) * 100;
  return (
    <div className={styles.dual}>
      <div className={styles.dualTrack} />
      <div
        className={styles.dualFill}
        style={{ left: `${pct(lo)}%`, width: `${pct(hi) - pct(lo)}%` }}
      />
      <input
        type="range"
        className={styles.dualInput}
        min={min}
        max={1000}
        step={1}
        value={lo}
        onChange={(e) => onLo(Number(e.target.value))}
      />
      <input
        type="range"
        className={styles.dualInput}
        min={min}
        max={1000}
        step={1}
        value={hi}
        onChange={(e) => onHi(Number(e.target.value))}
      />
    </div>
  );
}

/**
 * scmdb-style weapon stats: identity chips, then per fire mode the
 * numbers a gunner compares — with the crafted column reflecting the
 * current slider qualities. Property keys and raw stat paths share no
 * vocabulary, so the wiring is a curated map: weapon_damage → damage
 * lines, weapon_firerate → Fire Rate (composing into DPS),
 * weapon_recoil_kick/handling/smoothness → Recoil Pitch/Yaw/Smooth,
 * weapon_spread → Spread.
 */
/** the base / crafted / delta table shared by weapons and components (026) */
type TableLine = Omit<StatLine, 'key' | 'tier'> & { key?: string; tier?: StatTier };

function StatTable({ lines }: { lines: ReadonlyArray<TableLine> }) {
  return (
    <>
      {lines.map((l) => {
        const changed = l.delta !== undefined && (l.delta.min !== 0 || l.delta.max !== 0);
        const pct = (x: number) => formatDelta(l.key ?? null, x, 2);
        return (
          <div key={l.key ?? l.label} className={styles.wsLine}>
            <span className={styles.wsLabel}>
              {l.tier && <TierMark tier={l.tier} />}
              {l.label}
            </span>
            <span className={styles.wsBase}>{l.base}</span>
            <span className={styles.wsCrafted}>{l.crafted !== undefined && changed ? l.crafted : ''}</span>
            <span
              className={
                // an untouched line's dash stays neutral-good: only a real
                // move in the wrong direction paints red
                changed && l.delta !== undefined && l.delta.min < 0 !== (l.goodDown ?? false)
                  ? styles.wsDeltaDown
                  : styles.wsDelta
              }
            >
              {l.delta !== undefined && changed
                ? l.delta.min === l.delta.max
                  ? pct(l.delta.min)
                  : `${pct(l.delta.min)} – ${pct(l.delta.max)}`
                : '—'}
            </span>
          </div>
        );
      })}
    </>
  );
}

/** the data's stand-in for "no manufacturer" is not worth a chip */
const knownManufacturer = (name: string | null | undefined): boolean =>
  Boolean(name) && name !== 'Unknown';

/** a mass chip's text; a pistol's 1.5 kg keeps its decimal, 0 kg is no data */
const massText = (kg: number | null | undefined): string | null =>
  kg == null || kg <= 0 ? null : `${fmtNum(kg, kg < 10 ? 1 : 0)} kg`;

/** the game ships some slots with a literal "<= PLACEHOLDER =>" name */
const slotTitle = (name: string | null, ordinal: number): string =>
  name && !/placeholder/i.test(name) ? name : `Part ${ordinal + 1}`;

function WeaponStats({
  statMap,
  deltas,
  itemType,
  propName,
}: {
  statMap: Map<string, ItemStatRow>;
  /** additive per-property deltas at the range bounds */
  deltas: { min: Map<string, number>; max: Map<string, number> };
  itemType: string | null;
  propName: Map<string, string>;
}) {
  const num = (grp: string, key: string): number | null =>
    statMap.get(`${grp}|${key}`)?.value_num ?? null;
  const text = (grp: string, key: string): string | null =>
    statMap.get(`${grp}|${key}`)?.value_text ?? null;
  const fmt = (x: number | null, digits = 1): string =>
    x === null ? '—' : x.toLocaleString('en-US', { maximumFractionDigits: digits });

  const delta = (key: string): { min: number; max: number } => ({
    min: deltas.min.get(key) ?? 0,
    max: deltas.max.get(key) ?? 0,
  });

  const speed = num('ammo', 'speed');
  const lifetime = num('ammo', 'lifetime');
  const range = speed !== null && lifetime !== null ? speed * lifetime : null;
  const mag = num('magazine', 'ammoCount');
  const mass = num('base', 'mass');
  const manufacturer = text('base', 'manufacturer');

  const modes: number[] = [];
  for (let i = 0; statMap.has(`fire_modes|${i}.name`) || statMap.has(`fire_modes|${i}.type`); i++)
    modes.push(i);
  // the properties some mode line already answers — the rest get
  // their own lines below, so no slider effect goes unshown
  const covered = new Set<string>();
  // distortion ship guns carry a 0.0001 stand-in instead of their real
  // damage: that is no base to craft from, the % alone shows below
  const damageTypes = ['physical', 'energy', 'distortion', 'thermal', 'biochemical', 'stun'].filter(
    (t) => (num('ammo', `damage.${t}`) ?? 0) >= 0.01,
  );

  type WeaponLine = TableLine;
  const crafted = craftedText;
  const tiered = (key: string): { key: string; tier: StatTier } => ({ key, tier: tierOf(itemType, key) });

  const modeLines = (i: number): { name: string; rpm: number | null; lines: WeaponLine[] } => {
    // ship weapons wrap entries in sequenceEntries; FPS weapons are flat
    const e = (key: string) =>
      num('fire_modes', `${i}.sequenceEntries.0.${key}`) ?? num('fire_modes', `${i}.${key}`);
    const rpm = e('fireRate');
    const pellets = e('pelletCount') ?? 1;
    const dmgMult = e('damageMultiplier') ?? 1;
    const dDamage = delta('weapon_damage');
    const dRate = delta('weapon_firerate');
    const lines: WeaponLine[] = [];
    if (rpm !== null) covered.add('weapon_firerate');
    if (rpm !== null)
      lines.push({
        ...tiered('weapon_firerate'),
        label: 'Fire Rate',
        base: `${fmt(rpm, 0)} RPM`,
        crafted: crafted(rpm, dRate, (v) => `${fmt(v, 0)} RPM`),
        delta: dRate,
      });
    for (const type of damageTypes) {
      const base = num('ammo', `damage.${type}`)!;
      covered.add('weapon_damage');
      const shot = base * pellets * dmgMult;
      const typeName = `${type[0].toUpperCase()}${type.slice(1)}`;
      const label = `${typeName} Damage / Shot`;
      lines.push({ ...tiered('weapon_damage'), key: `weapon_damage|${type}`, label, base: fmt(shot), crafted: crafted(shot, dDamage, fmt), delta: dDamage });
      if (rpm !== null) {
        const dps = (shot * rpm) / 60;
        // damage and fire-rate deltas COMPOSE multiplicatively in dps
        const dDps = {
          min: (1 + dDamage.min) * (1 + dRate.min) - 1,
          max: (1 + dDamage.max) * (1 + dRate.max) - 1,
        };
        // several damage types: each DPS line says whose it is
        lines.push({
          key: `dps|${type}`,
          label: damageTypes.length > 1 ? `${typeName} DPS` : 'DPS',
          base: fmt(dps),
          crafted: crafted(dps, dDps, fmt),
          delta: dDps,
        });
      }
    }
    const recoil = (k: string) => e(`recoil.${k}`);
    const recoilLine = (label: string, value: number | null, key: string, f: (v: number) => string) => {
      if (value === null) return;
      covered.add(key);
      const d = delta(key);
      lines.push({ ...tiered(key), label, base: f(value), crafted: crafted(value, d, f), delta: d, goodDown: true });
    };
    recoilLine('Recoil Pitch', recoil('pitchMaxDeg'), 'weapon_recoil_kick', (v) => `${fmt(v, 3)}°`);
    recoilLine('Recoil Yaw', recoil('yawMaxDeg'), 'weapon_recoil_handling', (v) => `${fmt(v, 3)}°`);
    recoilLine('Recoil Smooth', recoil('smoothTime'), 'weapon_recoil_smoothness', (v) => `${fmt(v, 2)}s`);
    const spreadMin = e('spread.min');
    const spreadMax = e('spread.max');
    if (spreadMin !== null && spreadMax !== null) {
      covered.add('weapon_spread');
      const dSpread = delta('weapon_spread');
      lines.push({
        ...tiered('weapon_spread'),
        label: 'Spread',
        base: `${fmt(spreadMin, 2)}–${fmt(spreadMax, 2)}°`,
        // a two-number stat can't render a two-bound range legibly —
        // crafted shows only when the delta is a single value
        crafted:
          dSpread.min === dSpread.max
            ? `${fmt(spreadMin * (1 + dSpread.min), 2)}–${fmt(spreadMax * (1 + dSpread.min), 2)}°`
            : undefined,
        delta: dSpread,
        goodDown: true,
      });
    }
    if (speed !== null) lines.push({ label: 'Ammo Speed', base: `${fmt(speed, 0)} m/s` });
    // the mode's own name; the engine type ("sequence", "charged") only
    // stands in when the data names nothing
    const type = text('fire_modes', `${i}.type`);
    const name =
      text('fire_modes', `${i}.name`) ??
      text('fire_modes', `${i}.sequenceEntries.0.name`) ??
      (type ? `${type[0].toUpperCase()}${type.slice(1)}` : `Mode ${i + 1}`);
    return { name, rpm, lines };
  };

  const built = modes.map(modeLines);
  // two modes sharing a name (burst / burst) tell apart by their rate
  const titleOf = (m: (typeof built)[number], i: number): string =>
    built.filter((o) => o.name === m.name).length < 2
      ? m.name
      : m.rpm !== null
        ? `${m.name} · ${fmt(m.rpm, 0)} RPM`
        : `${m.name} ${i + 1}`;
  // crafted properties no mode line carries: Integrity on every ship
  // gun, fire rate / recoil on charged modes — shown once, below
  const extraLines = componentStatLines(
    itemType,
    [...new Set([...deltas.min.keys(), ...deltas.max.keys()])].filter((k) => !covered.has(k)),
    statMap,
    deltas,
    propName,
  );

  return (
    <section className={styles.statsPanel}>
      {/* titled by the header-rule legend, fieldset-style */}
      <div className={styles.wsChips}>
        {knownManufacturer(manufacturer) && <span className={styles.wsManufacturer}>{manufacturer}</span>}
        {massText(mass) && <span className={styles.wsChip}>{massText(mass)}</span>}
        {range !== null && <span className={styles.wsChip}>Range ~{fmt(range, 0)} m</span>}
        {/* energy ship guns have no magazine: the data says 0 */}
        {mag !== null && mag > 0 && <span className={styles.wsChip}>Mag: {fmt(mag, 0)}</span>}
      </div>
      {built.map((m, i) => (
        <div key={modes[i]} className={styles.wsMode}>
          <h4 className={styles.wsModeTitle}>{titleOf(m, i)}</h4>
          <StatTable lines={m.lines} />
        </div>
      ))}
      {extraLines.length > 0 && (
        <div className={styles.wsMode}>
          <StatTable lines={extraLines} />
        </div>
      )}
    </section>
  );
}

/** the line under a preset-name field (071): how much of the limit is
 * used, or why the name was not taken */
function PresetNameNote({ text, error }: { text: string; error: string | null }) {
  const problem = error ?? presetNameProblem(text);
  return (
    <span className={problem ? styles.presetNameError : styles.presetNameNote} role={problem ? 'alert' : undefined}>
      {problem ?? `${text.trim().length}/${PRESET_NAME_MAX}`}
    </span>
  );
}
