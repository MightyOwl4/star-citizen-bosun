/**
 * Crafted stats for non-weapon components (feature 026): property
 * keys and raw item_stats paths share no vocabulary, so this is the
 * curated map from a blueprint's property_key to the stat line it
 * moves, plus the base → crafted → delta arithmetic the weapon panel
 * already uses. Lines come out ordered by the curated tier.
 */
import { evaluatePiecewise, formatDelta, isAdditiveProp, modifierDelta } from '@/lib/craftQuality';
import { headlineKey, orderByTier, tierOf, type StatTier } from '@/lib/statPriority';
import type { ItemStatRow, SlotModifierRow } from '@/types/crafting';

export interface StatSpec {
  /** `grp|key` in item_stats */
  stat: string;
  /** fallback label when crafting_properties has no row */
  label: string;
  /** printf-ish suffix after the number */
  unit?: string;
  /** in the stat lines the unit goes after the label ("Quantum Speed,
   * Mm/s") and the values stand bare: a long unit repeated in a range
   * ("257.99 Mm/s – 261.13 Mm/s") overran its column */
  unitInLabel?: boolean;
  digits?: number;
  /** lower is better: negative deltas paint green */
  goodDown?: boolean;
  /** the base stat's relation to the property is unverified — show the % only */
  deltaOnly?: boolean;
  /** the raw stat isn't the number players read: derive the base from it */
  fromStat?: (raw: number) => number;
  /** the craft scales the stat's distance from this value, not from
   * zero (temperatures) */
  pivot?: number;
}

/**
 * Armor temperature scales around room temperature, not around 0 °C:
 * the craft widens the range on both sides of 21 °C. Read in game
 * 2026-12-22 (5.0) on a TrueDef-Pro Core Base, −35 / 65 °C stock,
 * insulated with q963 (×1.1852): −45.37 / +73.15 °C — both ends fit
 * 21 + (base − 21) × 1.1852 to the hundredth; scaling from zero gives
 * −41.5 / 77.0 and fits neither. One item so far.
 */
export const TEMPERATURE_PIVOT_C = 21;

/** a base stat with a summed multiplier delta applied */
export function scaled(base: number, delta: number, pivot = 0): number {
  return pivot + (base - pivot) * (1 + delta);
}

export const COMPONENT_STAT_MAP: Record<string, StatSpec> = {
  health_maxhealth: { stat: 'base|health', label: 'Integrity', digits: 0 },
  // mining lasers: the WeaponMining primary. How the % lands on the
  // two beams' dps (ElectricArc + Extraction) is unverified in-game —
  // show the combined delta only, like armor mitigation
  weapon_damage: { stat: 'base|beams.0.dps', label: 'Impact Force', deltaOnly: true },
  shield_maxhealth: { stat: 'base|shieldHealth', label: 'Max. Shield Strength', digits: 0 },
  itemresource_powergeneration: { stat: 'base|powerOutput', label: 'Power Output', digits: 0 },
  itemresource_coolantgeneration: { stat: 'base|coolingRate', label: 'Cooling Rate', digits: 0 },
  // The fabrication kiosk's own units, read in game 2026-12-26 (5.0) on
  // a Spicule: raw 273,936,000 m/s shows as "273.94 Mm/s", raw 0.0207
  // as "20.71 per Km" — the kiosk's label, a thousand times the raw.
  quantum_speed: {
    stat: 'base|driveSpeed', label: 'Quantum Speed', unit: ' Mm/s', unitInLabel: true, digits: 2, fromStat: (raw) => raw / 1_000_000,
  },
  quantum_fuelrequirement: {
    stat: 'base|quantumFuelRequirement', label: 'Quantum Fuel Burn', unit: ' per Km', unitInLabel: true, digits: 2, goodDown: true,
    fromStat: (raw) => raw * 1000,
  },
  radar_maxaimassistdistance: { stat: 'base|maxAimAssistRange', label: 'Max. Assist Distance', unit: ' m', digits: 0 },
  radar_minaimassistdistance: {
    stat: 'base|minAimAssistRange', label: 'Min. Assist Distance', unit: ' m', digits: 0, goodDown: true,
  },
  weapon_tractor_force: { stat: 'base|maxForce', label: 'Beam Force', digits: 0 },
  weapon_tractor_maxvolume: { stat: 'base|maxVolume', label: 'Max. Volume', digits: 0 },
  weapon_tractor_fullstrengthdist: { stat: 'base|fullStrengthDistance', label: 'Full Strength Dist.', unit: ' m', digits: 0 },
  weapon_tractor_maxdist: { stat: 'base|maxDistance', label: 'Max. Distance', unit: ' m', digits: 0 },
  weapon_hullscraping_speed: { stat: 'base|salvageSpeedMultiplier', label: 'Speed', digits: 2 },
  weapon_hullscraping_radius: { stat: 'base|radiusMultiplier', label: 'Radius', digits: 2 },
  weapon_hullscraping_efficiency: { stat: 'base|extractionEfficiency', label: 'Efficiency', digits: 2 },
  armor_temperaturemax: {
    stat: 'base|temperatureResistance.max', label: 'Max Temp', unit: ' °C', digits: 0, pivot: TEMPERATURE_PIVOT_C,
  },
  // no goodDown: a POSITIVE % is what pushes the floor lower — the
  // range widens away from the pivot — so the usual sign reading holds
  armor_temperaturemin: {
    stat: 'base|temperatureResistance.min', label: 'Min Temp', unit: ' °C', digits: 0, pivot: TEMPERATURE_PIVOT_C,
  },
  armor_radiationdissipation: {
    stat: 'base|radiationResistance.dissipationRate', label: 'Radiation Dissipation', unit: ' mRem/s', digits: 2,
  },
  // the multiplier is damage TAKEN (0.6 → 40% resistance) and the crafted
  // % scales the resistance, not the multiplier — in-game 2026-09-01:
  // 40% heavy armor crafts to 44% at +10% and 46% at +15%. Physical is
  // the headline; the other damage types carry their own multipliers.
  armor_damagemitigation: {
    stat: 'damage_resistance|physical.multiplier', label: 'Damage Mitigation',
    unit: '%', digits: 0, fromStat: (raw) => (1 - raw) * 100,
  },
};

export interface Delta {
  min: number;
  max: number;
}

export interface StatLine {
  key: string;
  tier: StatTier;
  label: string;
  base: string;
  crafted?: string;
  delta?: Delta;
  goodDown?: boolean;
}

export function fmtNum(x: number, digits = 1): string {
  return x.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/**
 * A stat value at its spec's precision — except fractions: below 1 a
 * fixed decimal count rounds the craft away (fuel burn 0.0613 → 0.056
 * printing "0.06 → 0.06"), so those keep three significant digits.
 */
export function fmtStat(x: number, digits = 1): string {
  return x !== 0 && Math.abs(x) < 1
    ? x.toLocaleString('en-US', { maximumSignificantDigits: 3 })
    : fmtNum(x, digits);
}

/** last-resort label for a property the dictionary doesn't name */
const humanizeKey = (key: string): string =>
  key.split('_').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');

/** the crafted column: a point, or a range when the bounds differ.
 * Multiplier deltas scale the base; additive ones (pips) just add. */
export function craftedText(
  base: number,
  d: Delta,
  f: (v: number) => string,
  additive = false,
  pivot = 0,
): string {
  const apply = (x: number) => (additive ? base + x : scaled(base, x, pivot));
  return d.min === d.max ? f(apply(d.min)) : `${f(apply(d.min))} – ${f(apply(d.max))}`;
}

const baseOf = (spec: StatSpec, raw: number | null): number | null =>
  raw === null ? null : spec.fromStat ? spec.fromStat(raw) : raw;

const DAMAGE_TYPES = ['physical', 'energy', 'distortion', 'thermal', 'biochemical', 'stun'] as const;

// the gun raw keys statTextFor reads (mirrors the detail page's
// WeaponStats wiring; ship guns wrap fire modes in sequenceEntries)
const GUN_STAT_KEYS = [
  ...DAMAGE_TYPES.map((t) => `damage.${t}`),
  '0.fireRate', '0.sequenceEntries.0.fireRate', '0.pelletCount', '0.damageMultiplier',
  '0.recoil.pitchMaxDeg', '0.recoil.yawMaxDeg', '0.recoil.smoothTime',
];

/** every raw item_stats key the stat maps read — for useItemStatsByKey */
export const MAPPED_STAT_KEYS: readonly string[] = [
  ...new Set([
    ...Object.values(COMPONENT_STAT_MAP).map((s) => s.stat.split('|')[1]),
    ...GUN_STAT_KEYS,
  ]),
];

/**
 * The stat the item ACTUALLY shows once the summed delta lands —
 * "46%", "128 °C" — or null when the property has no verified base
 * mapping on this item (delta-only props, missing stats): the caller
 * falls back to the bare %.
 */
export function statTextAt(
  key: string,
  statMap: Map<string, ItemStatRow> | undefined,
  totalDelta: number,
): string | null {
  const spec = COMPONENT_STAT_MAP[key];
  if (!spec || spec.deltaOnly) return null;
  const base = baseOf(spec, statMap?.get(spec.stat)?.value_num ?? null);
  if (base === null) return null;
  const v = isAdditiveProp(key) ? base + totalDelta : scaled(base, totalDelta, spec.pivot);
  return `${fmtStat(v, spec.digits ?? 1)}${spec.unit ?? ''}`;
}

const num = (statMap: Map<string, ItemStatRow> | undefined, k: string): number | null =>
  statMap?.get(k)?.value_num ?? null;

/**
 * Item-type-aware value resolution: `weapon_damage` alone is
 * ambiguous — a mining laser's beam, a ship gun's shot, a rifle's
 * round — so guns resolve their keys against the fire-mode/ammo stats
 * (the detail page's WeaponStats wiring, scmdb-checked 2026-09-08:
 * Karna 17.5 → 18.1 dmg, 600 → 631 RPM, pitch 0.345° → 0.278°) and
 * everything else falls through to the component map.
 */
export function statTextFor(
  itemType: string | null | undefined,
  key: string,
  statMap: Map<string, ItemStatRow> | undefined,
  totalDelta: number,
): string | null {
  if (itemType === 'WeaponPersonal' || itemType === 'WeaponGun') {
    const at = (v: number | null, digits: number, unit: string): string | null =>
      v === null ? null : `${fmtNum(v * (1 + totalDelta), digits)}${unit}`;
    switch (key) {
      case 'weapon_damage': {
        // the dominant damage type per shot — energy guns deal energy
        const perHit = DAMAGE_TYPES.map((t) => num(statMap, `ammo|damage.${t}`) ?? 0);
        const top = Math.max(...perHit);
        if (top <= 0) return null;
        const pellets = num(statMap, 'fire_modes|0.pelletCount') ?? 1;
        const mult = num(statMap, 'fire_modes|0.damageMultiplier') ?? 1;
        return at(top * pellets * mult, 1, ' dmg');
      }
      case 'weapon_firerate':
        return at(
          num(statMap, 'fire_modes|0.fireRate') ??
            num(statMap, 'fire_modes|0.sequenceEntries.0.fireRate'),
          0,
          ' RPM',
        );
      case 'weapon_recoil_kick':
        return at(num(statMap, 'fire_modes|0.recoil.pitchMaxDeg'), 3, '°');
      case 'weapon_recoil_handling':
        return at(num(statMap, 'fire_modes|0.recoil.yawMaxDeg'), 3, '°');
      case 'weapon_recoil_smoothness':
        return at(num(statMap, 'fire_modes|0.recoil.smoothTime'), 3, 's');
    }
  }
  return statTextAt(key, statMap, totalDelta);
}

/**
 * One line per property the blueprint moves, in tier order — every
 * slider effect is answered up top. A property with no verified base
 * on this item (unmapped key, stat missing from the data, delta-only
 * spec) still gets its line: no base, the summed % alone.
 */
export function componentStatLines(
  itemType: string | null | undefined,
  propertyKeys: readonly string[],
  statMap: Map<string, ItemStatRow>,
  deltas: { min: Map<string, number>; max: Map<string, number> },
  propName: Map<string, string>,
): StatLine[] {
  const lines: StatLine[] = [];
  for (const key of new Set(propertyKeys)) {
    const spec: StatSpec | undefined = COMPONENT_STAT_MAP[key];
    const d: Delta = { min: deltas.min.get(key) ?? 0, max: deltas.max.get(key) ?? 0 };
    const inLabel = spec?.unitInLabel === true && !!spec.unit;
    const name = propName.get(key) ?? spec?.label ?? humanizeKey(key);
    const label = inLabel ? `${name}, ${spec!.unit!.trim()}` : name;
    const tier = tierOf(itemType, key);
    const base =
      spec && !spec.deltaOnly ? baseOf(spec, statMap.get(spec.stat)?.value_num ?? null) : null;
    if (!spec || base === null) {
      lines.push({ key, tier, label, base: '—', delta: d, goodDown: spec?.goodDown });
      continue;
    }
    const f = (v: number) => `${fmtStat(v, spec.digits ?? 1)}${inLabel ? '' : (spec.unit ?? '')}`;
    lines.push({
      key,
      tier,
      label,
      base: f(base),
      crafted: craftedText(base, d, f, isAdditiveProp(key), spec.pivot),
      delta: d,
      goodDown: spec.goodDown,
    });
  }
  return orderByTier(itemType, lines, (l) => l.key);
}

/** q1000 needs perfect mats; the top real material tier sits at 950 */
export const REALISTIC_QUALITY = 950;

export interface PrimaryReadout {
  key: string;
  /** the delta at q950 mats — the hard-but-realistic ceiling */
  realistic: string;
  /** the delta at q1000 mats — the theoretical max (render subdued) */
  theoretical: string;
  /** where those deltas land the stat, when the output's base is known */
  crafted?: { realistic: string; theoretical: string };
}

/**
 * The library's one-line answer per recipe: the primary property's
 * delta at the realistic ceiling (q950 mats, every slot summed — the
 * detail-page rule) and at the theoretical q1000, plus where each
 * lands the output's stat when its base is known. Null when the type
 * has no primary or the recipe doesn't move it; delta-only /
 * stat-less cases carry the %s alone.
 */
export function primaryReadout(
  itemType: string | null | undefined,
  mods: readonly SlotModifierRow[],
  statMap: Map<string, ItemStatRow> | undefined,
): PrimaryReadout | null {
  const keys = [...new Set(mods.map((m) => m.property_key))];
  const key = headlineKey(itemType, keys);
  if (!key || tierOf(itemType, key) !== 'primary') return null;
  const byKey = mods.filter((m) => m.property_key === key);
  const ordinals = [...new Set(byKey.map((m) => m.slot_ordinal))];
  const totalAt = (quality: number): number | null => {
    let total = 0;
    let any = false;
    for (const ordinal of ordinals) {
      const v = evaluatePiecewise(byKey.filter((m) => m.slot_ordinal === ordinal), quality);
      if (v === null) continue;
      total += modifierDelta(key, v);
      any = true;
    }
    return any ? total : null;
  };
  const real = totalAt(REALISTIC_QUALITY);
  const theo = totalAt(1000);
  if (real === null || theo === null) return null;
  // "+15%", not "+15.0%": the library is a glance, the detail page has the decimals
  const fmtDelta = (t: number) => formatDelta(key, t, 1).replace(/\.0(?=%| )/, '');
  const out: PrimaryReadout = { key, realistic: fmtDelta(real), theoretical: fmtDelta(theo) };
  const spec = COMPONENT_STAT_MAP[key];
  const base = spec && !spec.deltaOnly ? baseOf(spec, statMap?.get(spec.stat)?.value_num ?? null) : null;
  if (spec && base !== null) {
    const f = (t: number, digits: number) => {
      const v = isAdditiveProp(key) ? base + t : scaled(base, t, spec.pivot);
      return `${fmtStat(v, digits)}${spec.unit ?? ''}`;
    };
    const digits = spec.digits ?? 1;
    let realistic = f(real, digits);
    let theoretical = f(theo, digits);
    // one more decimal when rounding erases a real difference — 32.7 and
    // 33.0 both printing "33%" would read as a missing theoretical max
    if (realistic === theoretical && real !== theo) {
      const finer = { r: f(real, digits + 1), t: f(theo, digits + 1) };
      if (finer.r !== finer.t) {
        realistic = finer.r;
        theoretical = finer.t;
      }
    }
    out.crafted = { realistic, theoretical };
  }
  return out;
}
