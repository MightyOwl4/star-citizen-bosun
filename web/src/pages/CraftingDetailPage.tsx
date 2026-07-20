import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useDismantleBlacklist,
  useItems,
  useItemStats,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { useBlueprintFlags, useSetBlueprintFlags } from '@/lib/api/blueprintFlags';
import { useIntegration } from '@/lib/api/integrations';
import { useAllQualityTiers } from '@/lib/api/materials';
import {
  useCraftPresets,
  useDeletePreset,
  useSavePreset,
  useSetDefaultPreset,
  type CraftPreset,
} from '@/lib/api/presets';
import { evaluatePiecewise, formatCraftTime, snapToStops } from '@/lib/craftQuality';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import type { ItemStatRow, SlotModifierRow, SlotOptionRow } from '@/types/crafting';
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
  const { data: flags } = useBlueprintFlags();
  const setFlags = useSetBlueprintFlags();
  const { data: integ } = useIntegration('scmdb');
  const { selected: version } = useGameVersion();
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

  const bp = blueprints.find((b) => b.uuid === blueprintUuid) ?? null;
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const output = bp ? (itemsByUuid.get(bp.output_item_uuid) ?? null) : null;

  const { data: stats = [] } = useItemStats(versionId, output?.uuid ?? null);
  const { data: presets = [], isPending: presetsPending } = useCraftPresets(
    output?.uuid ?? null,
  );
  const savePreset = useSavePreset();
  const setDefault = useSetDefaultPreset();
  const deletePreset = useDeletePreset();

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
  }

  const slotViews = useMemo<SlotView[]>(() => {
    if (!bp) return [];
    const tiersByMaterial = new Map<string, Array<{ index: number; value: number }>>();
    for (const t of allTiers) {
      const list = tiersByMaterial.get(t.material_uuid) ?? [];
      list.push({ index: t.tier_index, value: t.quality_value });
      tiersByMaterial.set(t.material_uuid, list);
    }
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
        const tiersFor = (uuid: string) =>
          tiersByMaterial.get(rawByRefined.get(uuid) ?? uuid) ?? [];
        if (option?.material_uuid) {
          const mat = materialsByUuid.get(option.material_uuid);
          if (mat) {
            subjectName = displayMaterialName(mat.name);
            code = elementCodeFor(mat.name);
            tiers = tiersFor(mat.uuid);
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
          }
        }
        return {
          ordinal: s.ordinal,
          name: s.name,
          option,
          mods,
          stops: tiers.map((t) => t.value).sort((a, b) => a - b),
          t3: tiers.find((t) => t.index === 3)?.value ?? null,
          minQuality: option?.min_quality ?? 0,
          subjectName,
          code,
        };
      });
  }, [bp, slots, options, modifiers, allTiers, materialsByUuid, itemsByUuid, rawByRefined]);

  // ---- slider state
  const [mode, setMode] = useState<'snap' | 'free'>('snap');
  const [qualities, setQualities] = useState<Record<number, number>>({});
  const initializedFor = useRef<string | null>(null);

  const applyPreset = (p: CraftPreset) => {
    const next: Record<number, number> = {};
    for (const s of slotViews) {
      const v = p.values.get(s.ordinal);
      next[s.ordinal] = v !== undefined ? Math.max(v, s.minQuality) : defaultQuality(s);
    }
    setQualities(next);
  };

  // Baseline = the T3 constant (bracket 700–799): reasonably accessible
  // in the 'verse, unlike q1000 — and truer than the flat 500 other
  // tools default to (user call 2026-07-19).
  const defaultQuality = (s: SlotView): number =>
    Math.max(s.minQuality, s.t3 ?? (s.stops.length > 0 ? snapToStops(750, s.stops) : 500));

  useEffect(() => {
    if (!bp || slotViews.length === 0) return;
    // initialize only once EVERYTHING the defaults depend on is loaded —
    // materials resolve slot subjects, tiers give the snap stops,
    // presets may carry the default
    if (materialsPending || slotsPending || optionsPending || tiersPending || presetsPending)
      return;
    if (initializedFor.current === bp.uuid) return;
    const def = presets.find((p) => p.is_default);
    const next: Record<number, number> = {};
    for (const s of slotViews) {
      const v = def?.values.get(s.ordinal);
      next[s.ordinal] = v !== undefined ? Math.max(v, s.minQuality) : defaultQuality(s);
    }
    setQualities(next);
    initializedFor.current = bp.uuid;
  }, [bp, slotViews, presets]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQuality = (s: SlotView, raw: number) => {
    const clamped = Math.min(1000, Math.max(s.minQuality, raw));
    const value = mode === 'snap' ? snapToStops(clamped, s.stops) : clamped;
    setQualities((q) => ({ ...q, [s.ordinal]: value }));
  };

  // ---- presets bar state
  const [presetName, setPresetName] = useState('');
  const canSave = presetName.trim() !== '' && slotViews.length > 0;
  const save = () => {
    if (!canSave || !output) return;
    savePreset.mutate({
      itemUuid: output.uuid,
      name: presetName.trim(),
      qualities: slotViews.map((s) => [s.ordinal, qualities[s.ordinal] ?? defaultQuality(s)]),
    });
    setPresetName('');
  };

  const blacklisted = useMemo(() => {
    const set = new Set(blacklist);
    return slotViews
      .filter((s) => s.option?.material_uuid && set.has(s.option.material_uuid))
      .map((s) => s.subjectName);
  }, [blacklist, slotViews]);

  const statMap = useMemo(
    () => new Map(stats.map((s) => [`${s.grp}|${s.key}`, s])),
    [stats],
  );
  const isWeapon = statMap.has('fire_modes|0.name');

  // slot modifier deltas targeting weapon damage combine ADDITIVELY
  // across slots (scmdb-verified: two ×1.025 slots → +5.00% exactly)
  const damageDelta = useMemo(
    () =>
      slotViews.reduce((acc, s) => {
        const segs = s.mods.filter((m) => m.property_key === 'weapon_damage');
        if (segs.length === 0) return acc;
        const q = qualities[s.ordinal] ?? defaultQuality(s);
        const mult = evaluatePiecewise(segs, q);
        return acc + (mult !== null ? mult - 1 : 0);
      }, 0),
    [slotViews, qualities], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const statGroups = useMemo(() => {
    const by = new Map<string, typeof stats>();
    for (const s of stats) {
      // the weapon panel surfaces these — keep the raw dump uncluttered
      if (isWeapon && ['fire_modes', 'ammo', 'magazine'].includes(s.grp)) continue;
      const list = by.get(s.grp) ?? [];
      list.push(s);
      by.set(s.grp, list);
    }
    return [...by.entries()].sort(([a], [b]) =>
      a === 'base' ? -1 : b === 'base' ? 1 : a.localeCompare(b),
    );
  }, [stats, isWeapon]);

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
          <img className={styles.image} src={output.image_url} alt="" />
        ) : (
          <div className={styles.imagePlaceholder} aria-hidden>
            ∅
          </div>
        )}
        <div className={styles.identity}>
          <h2 className={styles.title}>{output.name}</h2>
          <p className={styles.meta}>
            {[
              output.type_label ?? bp.fab_type,
              output.sub_type_label ?? bp.fab_subtype,
              output.classifier,
              output.grade && `grade ${output.grade}`,
              output.size !== null && `size ${output.size}`,
              output.rarity,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className={styles.meta}>
            craft time {formatCraftTime(bp.craft_time_seconds)} ·{' '}
            {bp.is_available_by_default
              ? 'blueprint available by default'
              : `unlocked via ${bp.unlocking_missions_count} mission(s)`}
          </p>
        </div>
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
        </div>
      </header>

      {blacklisted.length > 0 && (
        <p className={styles.warning}>
          ⚠ On CIG&rsquo;s dismantle blacklist: {blacklisted.join(', ')} — not recovered
          when the item is taken apart.
        </p>
      )}

      <div className={styles.modeBar}>
        <span className={styles.sectionLabel}>slider mode</span>
        <div className={styles.toggle}>
          <button
            className={mode === 'snap' ? styles.toggleActive : styles.toggleBtn}
            onClick={() => setMode('snap')}
          >
            Snap
          </button>
          <button
            className={mode === 'free' ? styles.toggleActive : styles.toggleBtn}
            onClick={() => setMode('free')}
          >
            Free
          </button>
        </div>

        <span className={styles.sectionLabel}>presets</span>
        <div className={styles.presets}>
          {presets.map((p) => (
            <span key={p.id} className={styles.presetChip}>
              <button className={styles.presetApply} onClick={() => applyPreset(p)}>
                {p.name}
              </button>
              <button
                className={p.is_default ? styles.presetDefaultOn : styles.presetDefault}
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
              <button
                className={styles.presetDelete}
                title="delete preset"
                onClick={() => deletePreset.mutate({ itemUuid: output.uuid, presetId: p.id })}
              >
                ✕
              </button>
            </span>
          ))}
          <input
            className={styles.presetInput}
            placeholder="preset name…"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button className={styles.presetSave} disabled={!canSave} onClick={save}>
            Save
          </button>
        </div>
      </div>

      <section className={styles.slots}>
        {slotViews.map((s) => {
          const q = qualities[s.ordinal] ?? defaultQuality(s);
          const unitLabel = s.option?.kind === 'item' ? '×' : 'SCU';
          return (
            <div key={s.ordinal} className={styles.slot}>
              <div className={styles.slotHead}>
                <h3 className={styles.slotName}>{s.name ?? `Slot ${s.ordinal + 1}`}</h3>
                <span className={styles.slotSubject}>
                  {s.code && <ElementTile code={s.code} size="2.2em" fontSize="0.72rem" />}
                  {s.subjectName}
                </span>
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
                <input
                  type="range"
                  className={styles.slider}
                  min={0}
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
                />
              </div>
              {mode === 'snap' && s.stops.length > 0 && (
                <div className={styles.stops}>
                  {s.stops.map((v) => (
                    <button
                      key={v}
                      className={v === q ? styles.stopActive : styles.stop}
                      onClick={() => setQuality(s, v)}
                    >
                      q{v}
                    </button>
                  ))}
                </div>
              )}
              {s.mods.length > 0 && (
                <div className={styles.modRow}>
                  {[...new Set(s.mods.map((m) => m.property_key))].map((key) => {
                    const mult = evaluatePiecewise(
                      s.mods.filter((m) => m.property_key === key),
                      q,
                    );
                    if (mult === null) return null;
                    const pct = (mult - 1) * 100;
                    return (
                      <span key={key} className={styles.mod}>
                        {propName.get(key) ?? key}{' '}
                        <span className={styles.modMult}>×{mult.toFixed(3)}</span>{' '}
                        <span className={pct >= 0 ? styles.modUp : styles.modDown}>
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {isWeapon && <WeaponStats statMap={statMap} damageDelta={damageDelta} />}

      {statGroups.length > 0 && (
        <section className={styles.statsPanel}>
          <h3 className={styles.sectionLabel}>Product stats</h3>
          {statGroups.map(([grp, rows]) => (
            <details key={grp} open={grp === 'base'} className={styles.statGroup}>
              <summary className={styles.statSummary}>{grp.replace('_', ' ')}</summary>
              <dl className={styles.statList}>
                {rows.map((r) => (
                  <div key={r.key} className={styles.stat}>
                    <dt>{r.key}</dt>
                    <dd>
                      {r.value_num !== null
                        ? r.value_num.toLocaleString('en-US')
                        : r.value_text}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

/**
 * scmdb-style weapon stats: identity chips, then per fire mode the
 * numbers a gunner compares — with the crafted column reflecting the
 * current slider qualities via the weapon_damage modifiers.
 */
function WeaponStats({
  statMap,
  damageDelta,
}: {
  statMap: Map<string, ItemStatRow>;
  damageDelta: number;
}) {
  const num = (grp: string, key: string): number | null =>
    statMap.get(`${grp}|${key}`)?.value_num ?? null;
  const text = (grp: string, key: string): string | null =>
    statMap.get(`${grp}|${key}`)?.value_text ?? null;
  const fmt = (x: number | null, digits = 1): string =>
    x === null ? '—' : x.toLocaleString('en-US', { maximumFractionDigits: digits });

  const speed = num('ammo', 'speed');
  const lifetime = num('ammo', 'lifetime');
  const range = speed !== null && lifetime !== null ? speed * lifetime : null;
  const mag = num('magazine', 'ammoCount');
  const mass = num('base', 'mass');
  const manufacturer = text('base', 'manufacturer');

  const modes: number[] = [];
  for (let i = 0; statMap.has(`fire_modes|${i}.name`); i++) modes.push(i);

  interface StatLine {
    label: string;
    base: string;
    crafted?: string;
    delta?: number;
  }

  const modeLines = (i: number): { title: string; lines: StatLine[] } => {
    // ship weapons wrap entries in sequenceEntries; FPS weapons are flat
    const e = (key: string) =>
      num('fire_modes', `${i}.sequenceEntries.0.${key}`) ?? num('fire_modes', `${i}.${key}`);
    const rpm = e('fireRate');
    const pellets = e('pelletCount') ?? 1;
    const dmgMult = e('damageMultiplier') ?? 1;
    const lines: StatLine[] = [];
    lines.push({ label: 'Fire Rate', base: rpm !== null ? `${fmt(rpm, 0)} RPM` : '—' });
    for (const type of ['physical', 'energy', 'distortion', 'thermal', 'biochemical', 'stun']) {
      const base = num('ammo', `damage.${type}`);
      if (base === null || base === 0) continue;
      const shot = base * pellets * dmgMult;
      const label = `${type[0].toUpperCase()}${type.slice(1)} Damage / Shot`;
      lines.push({
        label,
        base: fmt(shot),
        crafted: fmt(shot * (1 + damageDelta)),
        delta: damageDelta,
      });
      if (rpm !== null) {
        const dps = (shot * rpm) / 60;
        lines.push({
          label: 'DPS',
          base: fmt(dps),
          crafted: fmt(dps * (1 + damageDelta)),
          delta: damageDelta,
        });
      }
    }
    const recoil = (k: string) => e(`recoil.${k}`);
    if (recoil('pitchMaxDeg') !== null)
      lines.push({ label: 'Recoil Pitch', base: `${fmt(recoil('pitchMaxDeg'), 3)}°` });
    if (recoil('yawMaxDeg') !== null)
      lines.push({ label: 'Recoil Yaw', base: `${fmt(recoil('yawMaxDeg'), 3)}°` });
    if (recoil('smoothTime') !== null)
      lines.push({ label: 'Recoil Smooth', base: `${fmt(recoil('smoothTime'), 2)}s` });
    const spreadMin = e('spread.min');
    const spreadMax = e('spread.max');
    if (spreadMin !== null && spreadMax !== null)
      lines.push({ label: 'Spread', base: `${fmt(spreadMin, 2)}–${fmt(spreadMax, 2)}°` });
    if (speed !== null) lines.push({ label: 'Ammo Speed', base: `${fmt(speed, 0)} m/s` });
    return {
      title: `${text('fire_modes', `${i}.name`) ?? `Mode ${i + 1}`} (${text('fire_modes', `${i}.type`) ?? 'mode'})`,
      lines,
    };
  };

  return (
    <section className={styles.statsPanel}>
      <h3 className={styles.sectionLabel}>Product stats</h3>
      <div className={styles.wsChips}>
        {manufacturer && <span className={styles.wsManufacturer}>{manufacturer}</span>}
        {mass !== null && <span className={styles.wsChip}>{fmt(mass, 0)} kg</span>}
        {range !== null && <span className={styles.wsChip}>Range ~{fmt(range, 0)} m</span>}
        {mag !== null && <span className={styles.wsChip}>Mag: {fmt(mag, 0)}</span>}
      </div>
      {modes.map((i) => {
        const { title, lines } = modeLines(i);
        return (
          <div key={i} className={styles.wsMode}>
            <h4 className={styles.wsModeTitle}>{title}</h4>
            {lines.map((l) => (
              <div key={l.label} className={styles.wsLine}>
                <span className={styles.wsLabel}>{l.label}</span>
                <span className={styles.wsBase}>{l.base}</span>
                <span className={styles.wsCrafted}>
                  {l.crafted !== undefined && l.delta !== undefined && l.delta !== 0
                    ? l.crafted
                    : ''}
                </span>
                <span className={l.delta !== undefined && l.delta < 0 ? styles.wsDeltaDown : styles.wsDelta}>
                  {l.delta !== undefined && l.delta !== 0
                    ? `${l.delta > 0 ? '+' : ''}${(l.delta * 100).toFixed(2)}%`
                    : '—'}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}
