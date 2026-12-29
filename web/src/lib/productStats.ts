/**
 * The recipe page's "Specifications" block: an ALLOWLIST over the raw
 * item_stats dump. The dump carries ~190 distinct keys and most are
 * engine internals (tags, cgItemType, sequenceMode), duplicates of the
 * header, or constants identical on every item — so nothing shows
 * unless it is named here, with a label a player reads and a unit.
 * A key the sync starts carrying tomorrow stays hidden until curated.
 * (Survey behind the list: docs/crafting-stats-qa-2026-12-12.md.)
 */
import { fmtNum, fmtStat } from '@/lib/componentStats';
import type { ItemStatRow } from '@/types/crafting';

interface Spec {
  /** `grp|key` in item_stats */
  stat: string;
  label: string;
  unit?: string;
  digits?: number;
  /** the raw stat isn't the number players read */
  from?: (raw: number) => number;
  /** a text stat (value_text) shown as is */
  text?: boolean;
  /** shown only on an item that has this stat too */
  onlyWith?: string;
  /** shown only on an item that lacks this stat */
  notWith?: string;
}

export interface SpecRow {
  label: string;
  value: string;
}

export interface SpecGroup {
  title: string;
  rows: SpecRow[];
}

// a damage multiplier is damage TAKEN (0.6 → 40% resistance) — the same
// reading the crafted panel gives Damage Mitigation
const resistance = (raw: number): number => (1 - raw) * 100;
const DAMAGE_TYPES = ['physical', 'energy', 'distortion', 'thermal', 'biochemical', 'stun'] as const;
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** "ElectricArc" → "Electric Arc" */
const spaced = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1 $2');

const GROUPS: ReadonlyArray<{ title: string; specs: readonly Spec[] }> = [
  {
    title: 'Durability',
    specs: [
      { stat: 'base|health', label: 'Integrity', digits: 0 },
      { stat: 'base|selfRepairTime', label: 'Self-Repair Time', unit: ' s', digits: 1 },
    ],
  },
  {
    title: 'Power & signatures',
    specs: [
      { stat: 'base|powerOutput', label: 'Power Output', digits: 0 },
      { stat: 'base|powerDraw', label: 'Power Draw', digits: 0 },
      { stat: 'base|coolingRate', label: 'Cooling Rate', digits: 0 },
      { stat: 'base|emSignature', label: 'EM Signature', digits: 0 },
      { stat: 'base|irSignature', label: 'IR Signature', digits: 0 },
    ],
  },
  {
    title: 'Shield',
    specs: [
      { stat: 'base|shieldHealth', label: 'Shield Strength', digits: 0 },
      { stat: 'base|shieldRegen', label: 'Regeneration', unit: ' /s', digits: 0 },
      { stat: 'base|damagedRegenDelay', label: 'Regen Delay — Damaged', unit: ' s', digits: 2 },
      { stat: 'base|downedRegenDelay', label: 'Regen Delay — Downed', unit: ' s', digits: 2 },
    ],
  },
  {
    title: 'Quantum travel',
    specs: [
      { stat: 'base|driveSpeed', label: 'Speed', unit: ' Mm/s', digits: 2, from: (raw) => raw / 1_000_000 },
      { stat: 'base|stageOneAccelRate', label: 'Acceleration — Stage 1', unit: ' km/s²', digits: 0, from: (raw) => raw / 1000 },
      { stat: 'base|stageTwoAccelRate', label: 'Acceleration — Stage 2', unit: ' km/s²', digits: 0, from: (raw) => raw / 1000 },
      { stat: 'base|spoolUpTime', label: 'Spool-Up Time', unit: ' s', digits: 1 },
      { stat: 'base|cooldownTime', label: 'Cooldown', unit: ' s', digits: 1 },
    ],
  },
  {
    title: 'Fuel',
    specs: [
      // What a jump costs: the drive's QuantumFuel rate while travelling,
      // thousandths of an SCU per Gm in the data. Checked 2026-12-28
      // (5.0) against a measured Atlas jump (0.005) and SPViewer.
      {
        stat: 'base|quantumFuelRate', label: 'Quantum Fuel Use', unit: ' SCU/Gm', digits: 3, from: (raw) => raw / 1000,
        onlyWith: 'base|driveSpeed',
      },
      // docking collars carry the same key (0.29 – 0.7) and what it
      // means there is not known: shown as the game data has it
      { stat: 'base|quantumFuelRate', label: 'Quantum Fuel Rate', digits: 2, notWith: 'base|driveSpeed' },
      // The fabrication kiosk prints this one ("20.71 per Km") and the
      // craft moves it, but jumps are not charged by it: a Spectre reads
      // 18.62 here and burns less than an Atlas at 7.55.
      { stat: 'base|quantumFuelRequirement', label: 'Fuel Burn (fabricator figure)', unit: ' per Km', digits: 2, from: (raw) => raw * 1000 },
      { stat: 'base|fuelRate', label: 'Fuel Rate', digits: 2 },
    ],
  },
  {
    title: 'Radar',
    specs: [
      { stat: 'base|maxAimAssistRange', label: 'Max. Assist Distance', unit: ' m', digits: 0 },
      { stat: 'base|minAimAssistRange', label: 'Min. Assist Distance', unit: ' m', digits: 0 },
      { stat: 'base|sensitivity', label: 'Sensitivity', digits: 2 },
    ],
  },
  {
    title: 'Beam',
    specs: [
      { stat: 'base|maxForce', label: 'Beam Force', digits: 0 },
      { stat: 'base|maxDistance', label: 'Max. Distance', unit: ' m', digits: 0 },
      { stat: 'base|fullStrengthDistance', label: 'Full Strength Dist.', unit: ' m', digits: 0 },
      { stat: 'base|minDistance', label: 'Min. Distance', unit: ' m', digits: 1 },
    ],
  },
  {
    title: 'Salvage',
    specs: [
      { stat: 'base|extractionEfficiency', label: 'Efficiency', unit: '×', digits: 2 },
      { stat: 'base|salvageSpeedMultiplier', label: 'Speed', unit: '×', digits: 2 },
      { stat: 'base|radiusMultiplier', label: 'Radius', unit: '×', digits: 2 },
    ],
  },
  {
    title: 'Environment',
    specs: [
      { stat: 'base|temperatureResistance.max', label: 'Max Temp', unit: ' °C', digits: 0 },
      { stat: 'base|temperatureResistance.min', label: 'Min Temp', unit: ' °C', digits: 0 },
      { stat: 'base|radiationResistance.capacity', label: 'Radiation Capacity', unit: ' mRem', digits: 0 },
      { stat: 'base|radiationResistance.dissipationRate', label: 'Radiation Dissipation', unit: ' mRem/s', digits: 2 },
    ],
  },
  {
    title: 'Damage resistance',
    specs: [
      ...DAMAGE_TYPES.map((t): Spec => ({
        stat: `damage_resistance|${t}.multiplier`, label: cap(t), unit: '%', digits: 0, from: resistance,
      })),
      { stat: 'damage_resistance|impactForce', label: 'Impact Force', unit: '%', digits: 0, from: resistance },
    ],
  },
  {
    title: 'Handling',
    specs: [{ stat: 'base|combatRange.category', label: 'Range Class', text: true }],
  },
];

const valueOf = (spec: Spec, row: ItemStatRow | undefined): string | null => {
  if (!row) return null;
  if (spec.text) return row.value_text || null;
  if (row.value_num === null) return null;
  const v = spec.from ? spec.from(row.value_num) : row.value_num;
  return `${fmtStat(v, spec.digits ?? 1)}${spec.unit ?? ''}`;
};

/** mining lasers: one power + two ranges per beam, named by what the beam does */
function beamRows(statMap: Map<string, ItemStatRow>): SpecRow[] {
  const rows: SpecRow[] = [];
  for (let i = 0; statMap.has(`base|beams.${i}.hitType`); i++) {
    const name = spaced(statMap.get(`base|beams.${i}.hitType`)?.value_text ?? `Beam ${i + 1}`);
    const num = (k: string) => statMap.get(`base|beams.${i}.${k}`)?.value_num ?? null;
    const power = num('dps');
    const full = num('fullDamageRange');
    const zero = num('zeroDamageRange');
    if (power !== null) rows.push({ label: `${name} — Power`, value: fmtStat(power, 1) });
    if (full !== null) rows.push({ label: `${name} — Full Power To`, value: `${fmtNum(full, 0)} m` });
    if (zero !== null) rows.push({ label: `${name} — Fades Out At`, value: `${fmtNum(zero, 0)} m` });
  }
  return rows;
}

const SIGNATURE_ABBR: Record<string, string> = { Electromagnetic: 'EM', Infrared: 'IR' };

/** armor: what each piece emits, and what it takes off the wearer's signature */
function signatureRows(statMap: Map<string, ItemStatRow>): SpecRow[] {
  const rows: SpecRow[] = [];
  for (let i = 0; statMap.has(`signatures|${i}.type`); i++) {
    const type = statMap.get(`signatures|${i}.type`)?.value_text ?? '';
    const name = SIGNATURE_ABBR[type] ?? type;
    const num = (k: string) => statMap.get(`signatures|${i}.${k}`)?.value_num ?? null;
    const emission = num('emission');
    const reduction = num('reductionAbsolute');
    if (emission !== null) rows.push({ label: `${name} Emission`, value: fmtStat(emission, 1) });
    // most armor reduces nothing: a row of zeros is noise
    if (reduction !== null && reduction !== 0)
      rows.push({ label: `${name} Reduction`, value: fmtStat(reduction, 1) });
  }
  return rows;
}

/**
 * The curated specification groups for an item, empty groups dropped.
 * `shown` holds the `grp|key` stats the crafted panel above already
 * prints with a base value — repeating them here would only add rows.
 * `general` adds manufacturer and mass, for items that get no crafted
 * panel (and so no chips) to carry them.
 */
export function productSpecs(
  statMap: Map<string, ItemStatRow>,
  opts: { shown?: ReadonlySet<string>; general?: boolean } = {},
): SpecGroup[] {
  const out: SpecGroup[] = [];
  if (opts.general) {
    const rows: SpecRow[] = [];
    const maker = statMap.get('base|manufacturer')?.value_text;
    if (maker && maker !== 'Unknown') rows.push({ label: 'Manufacturer', value: maker });
    const mass = statMap.get('base|mass')?.value_num ?? null;
    if (mass !== null && mass > 0) rows.push({ label: 'Mass', value: `${fmtNum(mass, mass < 10 ? 1 : 0)} kg` });
    if (rows.length > 0) out.push({ title: 'General', rows });
  }
  for (const g of GROUPS) {
    const rows: SpecRow[] = [];
    for (const spec of g.specs) {
      if (opts.shown?.has(spec.stat)) continue;
      if (spec.onlyWith && !statMap.has(spec.onlyWith)) continue;
      if (spec.notWith && statMap.has(spec.notWith)) continue;
      const value = valueOf(spec, statMap.get(spec.stat));
      if (value !== null) rows.push({ label: spec.label, value });
    }
    if (rows.length > 0) out.push({ title: g.title, rows });
  }
  const beams = beamRows(statMap);
  if (beams.length > 0) out.push({ title: 'Mining beams', rows: beams });
  const signatures = signatureRows(statMap);
  if (signatures.length > 0) out.push({ title: 'Signature', rows: signatures });
  return out;
}
