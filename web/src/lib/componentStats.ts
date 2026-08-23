/**
 * Crafted stats for non-weapon components (feature 026): property
 * keys and raw item_stats paths share no vocabulary, so this is the
 * curated map from a blueprint's property_key to the stat line it
 * moves, plus the base → crafted → delta arithmetic the weapon panel
 * already uses. Lines come out ordered by the curated tier.
 */
import { isAdditiveProp } from '@/lib/craftQuality';
import { orderByTier, tierOf, type StatTier } from '@/lib/statPriority';
import type { ItemStatRow } from '@/types/crafting';

export interface StatSpec {
  /** `grp|key` in item_stats */
  stat: string;
  /** fallback label when crafting_properties has no row */
  label: string;
  /** printf-ish suffix after the number */
  unit?: string;
  digits?: number;
  /** lower is better: negative deltas paint green */
  goodDown?: boolean;
  /** the base stat's relation to the property is unverified — show the % only */
  deltaOnly?: boolean;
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
  quantum_speed: { stat: 'base|driveSpeed', label: 'Quantum Speed', unit: ' m/s', digits: 0 },
  quantum_fuelrequirement: {
    stat: 'base|quantumFuelRequirement', label: 'Quantum Fuel Burn', digits: 2, goodDown: true,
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
  armor_temperaturemax: { stat: 'base|temperatureResistance.max', label: 'Max Temp', unit: ' °C', digits: 0 },
  armor_temperaturemin: {
    stat: 'base|temperatureResistance.min', label: 'Min Temp', unit: ' °C', digits: 0, goodDown: true,
  },
  armor_radiationdissipation: {
    stat: 'base|radiationResistance.dissipationRate', label: 'Radiation Dissipation', unit: ' mRem/s', digits: 2,
  },
  // how the % maps onto damage_resistance.*.multiplier is unverified in-game
  armor_damagemitigation: { stat: 'damage_resistance|physical.multiplier', label: 'Damage Mitigation', deltaOnly: true },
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

/** the crafted column: a point, or a range when the bounds differ.
 * Multiplier deltas scale the base; additive ones (pips) just add. */
export function craftedText(
  base: number,
  d: Delta,
  f: (v: number) => string,
  additive = false,
): string {
  const apply = (x: number) => (additive ? base + x : base * (1 + x));
  return d.min === d.max ? f(apply(d.min)) : `${f(apply(d.min))} – ${f(apply(d.max))}`;
}

/**
 * One line per mapped property the blueprint moves, in tier order.
 * Properties without a base stat on this item produce no line (the
 * per-slot % rows still show them); delta-only ones show the % alone.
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
    const spec = COMPONENT_STAT_MAP[key];
    if (!spec) continue;
    const d: Delta = { min: deltas.min.get(key) ?? 0, max: deltas.max.get(key) ?? 0 };
    const label = propName.get(key) ?? spec.label;
    const tier = tierOf(itemType, key);
    if (spec.deltaOnly) {
      lines.push({ key, tier, label, base: '—', delta: d, goodDown: spec.goodDown });
      continue;
    }
    const base = statMap.get(spec.stat)?.value_num ?? null;
    if (base === null) continue;
    const f = (v: number) => `${fmtNum(v, spec.digits ?? 1)}${spec.unit ?? ''}`;
    lines.push({
      key,
      tier,
      label,
      base: f(base),
      crafted: craftedText(base, d, f, isAdditiveProp(key)),
      delta: d,
      goodDown: spec.goodDown,
    });
  }
  return orderByTier(itemType, lines, (l) => l.key);
}
