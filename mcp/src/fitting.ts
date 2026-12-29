// Ships and fitting (spec 054): a hull's ports, the components that fit
// a port, and one component in full. The server never names a "best":
// it returns every named stat so the chat can rank on the trade-off the
// player states (guide('upgrades')).
//
// COPIES of web rules, kept in step by hand:
//   - which ports count, and what fits   ← web/src/lib/loadout.ts
//   - stat names, units and transforms   ← web/src/lib/productStats.ts
//   - crafted property → stat it moves   ← web/src/lib/componentStats.ts
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
  BuildRef,
  Catalog,
  Channel,
  ItemRow,
  ItemStatRow,
  SlotModifierRow,
  VehiclePortRow,
} from './catalog.ts';
import { ADDITIVE_PROPS, MAX_ACTIVE_SHIELDS, baseHulls, combinedPower, evaluatePiecewise } from './domain.ts';
import { buildStamp, channelSchema, resolveBy, resolveItem } from './tools.ts';
import { guarded, MAX_TEXT } from './guard.ts';

/** Leaf port types a loadout can change (web: PORT_ITEM_TYPE). */
export const COMPONENT_TYPES = [
  'PowerPlant',
  'Cooler',
  'Shield',
  'QuantumDrive',
  'JumpDrive',
  'Radar',
  'QuantumInterdictionGenerator',
  'WeaponGun',
  'WeaponMining',
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];
const isComponentType = (t: string | null): t is ComponentType =>
  t !== null && (COMPONENT_TYPES as readonly string[]).includes(t);

const OFFENCE = new Set<string>(['QuantumInterdictionGenerator', 'WeaponGun', 'WeaponMining']);

/** web isLoadoutPort: an editable port always counts; a locked one only
 * when the hull offers no editable port of that type (capital cores are
 * worth listing, per-cab dummies are not), and never a fixed gun. */
export function loadoutPorts(ports: readonly VehiclePortRow[]): VehiclePortRow[] {
  const editableTypes = new Set(
    ports.filter((p) => p.editable && isComponentType(p.port_type)).map((p) => p.port_type),
  );
  return ports.filter((p) => {
    if (!isComponentType(p.port_type)) return false;
    if (p.editable) return true;
    if (OFFENCE.has(p.port_type)) return false;
    return !editableTypes.has(p.port_type);
  });
}

interface StatSpec {
  /** key in the answer */
  name: string;
  /** key in item_stats, group `base` */
  stat: string;
  unit?: string;
  from?: (raw: number) => number;
  lowerIsBetter?: boolean;
  /** the crafting property that moves this stat, when one does */
  craftedBy?: string;
}

export const STATS: readonly StatSpec[] = [
  { name: 'power_output', stat: 'powerOutput', unit: 'pips', craftedBy: 'itemresource_powergeneration' },
  { name: 'power_draw', stat: 'powerDraw', unit: 'pips', lowerIsBetter: true },
  { name: 'cooling_rate', stat: 'coolingRate', craftedBy: 'itemresource_coolantgeneration' },
  { name: 'shield_strength', stat: 'shieldHealth', craftedBy: 'shield_maxhealth' },
  { name: 'shield_regen', stat: 'shieldRegen', unit: '/s' },
  { name: 'regen_delay_damaged', stat: 'damagedRegenDelay', unit: 's', lowerIsBetter: true },
  { name: 'regen_delay_downed', stat: 'downedRegenDelay', unit: 's', lowerIsBetter: true },
  { name: 'quantum_speed', stat: 'driveSpeed', unit: 'km/s', from: (r) => r / 1000, craftedBy: 'quantum_speed' },
  { name: 'accel_stage_1', stat: 'stageOneAccelRate', unit: 'km/s²', from: (r) => r / 1000 },
  { name: 'accel_stage_2', stat: 'stageTwoAccelRate', unit: 'km/s²', from: (r) => r / 1000 },
  { name: 'spool_up', stat: 'spoolUpTime', unit: 's', lowerIsBetter: true },
  { name: 'cooldown', stat: 'cooldownTime', unit: 's', lowerIsBetter: true },
  // What a jump costs: the QuantumFuel rate of the drive's travelling
  // state, thousandths of an SCU per Gm in the data. Set by size and
  // class, not by model; no crafting property is attached to it.
  { name: 'quantum_fuel_burn', stat: 'quantumFuelRate', unit: 'SCU/Gm', from: (r) => r / 1000, lowerIsBetter: true },
  // The number the fabrication kiosk prints as "Quantum Fuel Burn …
  // per Km". Crafting moves it; jumps are not charged by it (0.0186
  // was read as SCU/Gm from this field until 2026-12-28).
  {
    name: 'fabricator_fuel_figure', stat: 'quantumFuelRequirement', from: (r) => r * 1000, lowerIsBetter: true,
    unit: 'per Km as the fabricator screen prints it, NOT consumption: never work out range or trip cost from it',
    craftedBy: 'quantum_fuelrequirement',
  },
  { name: 'radar_sensitivity', stat: 'sensitivity' },
  { name: 'max_assist_distance', stat: 'maxAimAssistRange', unit: 'm', craftedBy: 'radar_maxaimassistdistance' },
  { name: 'min_assist_distance', stat: 'minAimAssistRange', unit: 'm', lowerIsBetter: true, craftedBy: 'radar_minaimassistdistance' },
  { name: 'em_signature', stat: 'emSignature', lowerIsBetter: true },
  { name: 'ir_signature', stat: 'irSignature', lowerIsBetter: true },
  { name: 'integrity', stat: 'health', craftedBy: 'health_maxhealth' },
  { name: 'self_repair_time', stat: 'selfRepairTime', unit: 's', lowerIsBetter: true },
  { name: 'mass', stat: 'mass', lowerIsBetter: true },
];
const STAT_BY_NAME = new Map(STATS.map((s) => [s.name, s]));
export const STAT_NAMES = STATS.map((s) => s.name) as [string, ...string[]];

/** What a list of this type is sorted by when the caller names nothing:
 * the type's crafted primary (026) — a default order, not a verdict. */
const DEFAULT_SORT: Record<ComponentType, string> = {
  PowerPlant: 'power_output',
  Cooler: 'cooling_rate',
  Shield: 'shield_strength',
  QuantumDrive: 'quantum_speed',
  JumpDrive: 'integrity',
  Radar: 'max_assist_distance',
  QuantumInterdictionGenerator: 'integrity',
  WeaponGun: 'integrity',
  WeaponMining: 'integrity',
};

/** Fractions keep three significant digits (fuel burn 0.0055), the rest two decimals. */
const tidy = (x: number): number =>
  x !== 0 && Math.abs(x) < 1 ? Number(x.toPrecision(3)) : Math.round(x * 100) / 100;

type StatMap = Map<string, { num: number | null; text: string | null }>;

function statMaps(rows: readonly ItemStatRow[]): Map<string, StatMap> {
  const out = new Map<string, StatMap>();
  for (const r of rows) {
    let m = out.get(r.item_uuid);
    if (!m) out.set(r.item_uuid, (m = new Map()));
    m.set(r.key, { num: r.value_num, text: r.value_text });
  }
  return out;
}

function namedStats(m: StatMap | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!m) return out;
  for (const s of STATS) {
    const raw = m.get(s.stat)?.num;
    if (raw === null || raw === undefined) continue;
    out[s.name] = tidy(s.from ? s.from(raw) : raw);
  }
  return out;
}

/** web craftQuality/componentStats: per property, the slots' deltas ADD
 * (a multiplier measures from 1, pips from 0); the sum scales the base,
 * or — for pips — is added to it as a whole number. Every slot is fed
 * the same quality. */
export function craftedStats(
  base: StatMap | undefined,
  modifiers: readonly SlotModifierRow[],
  quality: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!base) return out;
  for (const s of STATS) {
    if (!s.craftedBy) continue;
    const raw = base.get(s.stat)?.num;
    if (raw === null || raw === undefined) continue;
    const bySlot = new Map<number, SlotModifierRow[]>();
    for (const m of modifiers) {
      if (m.property_key !== s.craftedBy) continue;
      bySlot.set(m.slot_ordinal, [...(bySlot.get(m.slot_ordinal) ?? []), m]);
    }
    if (bySlot.size === 0) continue;
    const additive = ADDITIVE_PROPS.has(s.craftedBy);
    let delta = 0;
    for (const segs of bySlot.values()) {
      const v = evaluatePiecewise(segs, quality);
      if (v !== null) delta += additive ? v : v - 1;
    }
    const b = s.from ? s.from(raw) : raw;
    out[s.name] = tidy(additive ? b + Math.round(delta) : b * (1 + delta));
  }
  return out;
}

function legend(names: Iterable<string>) {
  const out: Record<string, string> = {};
  for (const n of names) {
    const s = STAT_BY_NAME.get(n);
    if (!s) continue;
    out[n] = [s.unit, s.lowerIsBetter ? 'lower is better' : 'higher is better', s.craftedBy ? 'crafting moves it' : null]
      .filter(Boolean)
      .join(' · ');
  }
  return out;
}

const DEFAULT_QUALITIES = [750, 950];
const NOTES = [
  'No "best" here: ask what the ship is for, then compare on the stats that job needs — guide("upgrades").',
  'crafted_at_q<N> assumes every slot is fed that quality; craft_outcome answers a specific mix.',
  'Not craftable = shop or loot only, at base stats. Bosun cannot say where a component is sold.',
];

async function resolveShip(catalog: Catalog, build: BuildRef, ref: string) {
  // Quest-reward variants (Wikelo etc.) collapse to the base hull.
  return resolveBy(baseHulls(await catalog.vehicles(build)), ref, 'ship');
}

/** One row per name+size: placeholder rows out, a craftable twin wins. */
function componentsOf(items: readonly ItemRow[], type: string, craftable: ReadonlySet<string>): ItemRow[] {
  const byKey = new Map<string, ItemRow>();
  for (const i of items) {
    if (i.type !== type || !i.name || i.name.startsWith('<=')) continue;
    const key = `${i.name}|${i.size ?? ''}`;
    const prev = byKey.get(key);
    if (!prev || (craftable.has(i.uuid) && !craftable.has(prev.uuid))) byKey.set(key, i);
  }
  return [...byKey.values()];
}

export const fittingImpls = {
  async ship_ports(catalog: Catalog, args: { ship: string; channel?: Channel }) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveShip(catalog, build, args.ship);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const ship = res.hit;
    const all = await catalog.vehiclePorts(build, ship.uuid);
    const groups = new Map<string, {
      type: string; size_min: number | null; size_max: number | null; editable: boolean;
      stock: string | null; stock_uuid: string | null; count: number; ports: string[];
    }>();
    for (const p of loadoutPorts(all)) {
      const key = [p.port_type, p.size_min, p.size_max, p.editable, p.equipped_item_name].join('|');
      const g = groups.get(key);
      if (g) {
        g.count += 1;
        g.ports.push(p.name);
      } else {
        groups.set(key, {
          type: p.port_type as string,
          size_min: p.size_min,
          size_max: p.size_max,
          editable: p.editable,
          stock: p.equipped_item_name,
          stock_uuid: p.equipped_item_uuid,
          count: 1,
          ports: [p.name],
        });
      }
    }
    const order = (t: string) => COMPONENT_TYPES.indexOf(t as ComponentType);
    // Plants do not sum, and shields beyond two are spares — say what the
    // stock fit really gives, so a hull is never weighed by adding parts up.
    const plantPorts = loadoutPorts(all).filter((p) => p.port_type === 'PowerPlant');
    const plantUuids = [...new Set(plantPorts.map((p) => p.equipped_item_uuid).filter((u): u is string => !!u))];
    const plantStats = plantUuids.length
      ? statMaps(await catalog.baseStats(build, `plants:${ship.uuid}`, plantUuids))
      : new Map<string, StatMap>();
    const stockPlants = plantPorts.map((p) => ({
      name: p.equipped_item_name,
      size: p.size_max ?? 0,
      output: (p.equipped_item_uuid ? plantStats.get(p.equipped_item_uuid)?.get('powerOutput')?.num : null) ?? null,
    }));
    const known = stockPlants.every((p) => p.output !== null) && stockPlants.length > 0;
    const power = stockPlants.length === 0 ? undefined : {
      plants: stockPlants.length,
      stock_each: stockPlants.map((p) => p.output),
      stock_total_pips: known
        ? combinedPower(stockPlants.map((p) => ({ output: p.output as number, size: p.size })))
        : null,
      rule: stockPlants.length > 1
        ? 'Plants do NOT sum: total = each plant\'s output / number of plants (rounded) + its size for every other plant. guide("power") has the worked rule.'
        : 'One plant: the ship gets its full output.',
    };
    const shieldCount = loadoutPorts(all).filter((p) => p.port_type === 'Shield').length;
    const shields = shieldCount > MAX_ACTIVE_SHIELDS
      ? {
          installed: shieldCount,
          active_at_once: MAX_ACTIVE_SHIELDS,
          rule: `Only ${MAX_ACTIVE_SHIELDS} shield generators run at a time; the other ${shieldCount - MAX_ACTIVE_SHIELDS} are spares that take over when one is destroyed. The pool is ${MAX_ACTIVE_SHIELDS} generators' worth, not ${shieldCount}. guide("shields").`,
        }
      : undefined;
    const mounts = all
      .filter((p) => p.port_type === 'Turret' || p.port_type === 'MissileLauncher' || p.port_type === 'ToolArm')
      .map((p) => ({ port: p.name, type: p.port_type, size: p.size_max, editable: p.editable, stock: p.equipped_item_name }));
    return {
      build: buildStamp(build),
      ship: ship.name,
      manufacturer: ship.manufacturer_name,
      components: [...groups.values()].sort((a, b) => order(a.type) - order(b.type)),
      ...(power ? { power } : {}),
      ...(shields ? { shields } : {}),
      mounts,
      notes: [
        'editable: false = the game does not let this port be changed (capital-ship cores).',
        'A gun port follows its mount in the game data; mounts are listed for orientation.',
        'Next: fitting_candidates({ ship, type }) lists what fits a port, with stats.',
      ],
      ...(groups.size === 0 ? { hint: 'no component ports in this snapshot for this hull' } : {}),
    };
  },

  async fitting_candidates(
    catalog: Catalog,
    args: {
      type: ComponentType;
      ship?: string;
      size?: number;
      sort_by?: string;
      qualities?: number[];
      craftable_only?: boolean;
      limit?: number;
      channel?: Channel;
    },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    let sizes: { min: number | null; max: number | null }[] = [];
    let shipName: string | undefined;
    const stockNames = new Set<string>();
    if (args.ship) {
      const res = await resolveShip(catalog, build, args.ship);
      if (!('hit' in res)) return { build: buildStamp(build), ...res };
      shipName = res.hit.name;
      const ports = loadoutPorts(await catalog.vehiclePorts(build, res.hit.uuid)).filter(
        (p) => p.port_type === args.type,
      );
      if (ports.length === 0) {
        return {
          build: buildStamp(build),
          ship: shipName,
          error: `${shipName} has no ${args.type} port in this snapshot — see ship_ports`,
        };
      }
      sizes = ports.map((p) => ({ min: p.size_min, max: p.size_max }));
      for (const p of ports) if (p.equipped_item_name) stockNames.add(p.equipped_item_name);
    }
    if (args.size !== undefined) sizes = [{ min: args.size, max: args.size }];
    const fits = (size: number | null) =>
      sizes.length === 0 ||
      (size !== null && sizes.some((s) => (s.min === null || size >= s.min) && (s.max === null || size <= s.max)));

    const [items, blueprints, modifiers] = await Promise.all([
      catalog.items(build),
      catalog.blueprints(build),
      catalog.slotModifiers(build),
    ]);
    const bpByItem = new Map<string, string>();
    for (const b of [...blueprints].sort((a, c) => a.uuid.localeCompare(c.uuid))) {
      if (!bpByItem.has(b.output_item_uuid)) bpByItem.set(b.output_item_uuid, b.uuid);
    }
    const craftable = new Set(bpByItem.keys());
    const ofType = componentsOf(items, args.type, craftable);
    const stats = statMaps(await catalog.baseStats(build, `type:${args.type}`, ofType.map((i) => i.uuid)));
    const qualities = args.qualities?.length ? args.qualities : DEFAULT_QUALITIES;
    const sortBy = args.sort_by ?? DEFAULT_SORT[args.type];
    const spec = STAT_BY_NAME.get(sortBy);

    const rows = ofType
      .filter((i) => fits(i.size) && (!args.craftable_only || craftable.has(i.uuid)))
      .map((i) => {
        const m = stats.get(i.uuid);
        const bp = bpByItem.get(i.uuid);
        const mods = bp ? modifiers.filter((x) => x.blueprint_uuid === bp) : [];
        const crafted: Record<string, Record<string, number>> = {};
        if (bp) for (const q of qualities) crafted[`crafted_at_q${q}`] = craftedStats(m, mods, q);
        return {
          name: i.name,
          uuid: i.uuid,
          size: i.size,
          grade: i.grade,
          class: m?.get('componentClass')?.text ?? null,
          manufacturer: m?.get('manufacturer')?.text ?? null,
          ...(stockNames.has(i.name) ? { stock_on_this_ship: true } : {}),
          craftable: Boolean(bp),
          stats: namedStats(m),
          ...crafted,
        };
      });
    const value = (r: (typeof rows)[number]) => r.stats[sortBy];
    rows.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x === undefined && y === undefined) return a.name.localeCompare(b.name);
      if (x === undefined) return 1;
      if (y === undefined) return -1;
      return (spec?.lowerIsBetter ? x - y : y - x) || a.name.localeCompare(b.name);
    });
    const limit = args.limit ?? 25;
    const seen = new Set<string>();
    for (const r of rows) for (const k of Object.keys(r.stats)) seen.add(k);
    return {
      build: buildStamp(build),
      type: args.type,
      ...(shipName ? { ship: shipName } : {}),
      sizes: sizes.length ? sizes : 'any',
      sorted_by: `${sortBy} (base value, ${spec?.lowerIsBetter ? 'lowest' : 'highest'} first) — a default order, not a ranking of "best"`,
      total: rows.length,
      candidates: rows.slice(0, limit),
      ...(rows.length > limit ? { truncated: `showing ${limit} of ${rows.length} — narrow by size, or raise limit` } : {}),
      stat_legend: legend(seen),
      notes:
        args.type === 'WeaponGun' || args.type === 'WeaponMining'
          ? [...NOTES, 'Weapon damage figures are not in this list yet — only the component-level stats.']
          : args.type === 'PowerPlant'
            ? [...NOTES, 'On a hull with several plants the pips do NOT add up — see the power block of ship_ports and guide("power") before comparing totals.']
            : args.type === 'Shield'
              ? [...NOTES, `A hull runs at most ${MAX_ACTIVE_SHIELDS} shield generators at once; more ports are spares — guide("shields").`]
              : NOTES,
    };
  },

  async get_component(
    catalog: Catalog,
    args: { item: string; qualities?: number[]; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveItem(catalog, build, args.item);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const item = res.hit;
    const [rows, blueprints, modifiers] = await Promise.all([
      catalog.baseStats(build, `item:${item.uuid}`, [item.uuid]),
      catalog.blueprints(build),
      catalog.slotModifiers(build),
    ]);
    const m = statMaps(rows).get(item.uuid);
    const bp = blueprints
      .filter((b) => b.output_item_uuid === item.uuid)
      .sort((a, b) => a.uuid.localeCompare(b.uuid))[0];
    const mods = bp ? modifiers.filter((x) => x.blueprint_uuid === bp.uuid) : [];
    const qualities = args.qualities?.length ? args.qualities : DEFAULT_QUALITIES;
    const crafted: Record<string, Record<string, number>> = {};
    if (bp) for (const q of qualities) crafted[`crafted_at_q${q}`] = craftedStats(m, mods, q);
    const stats = namedStats(m);
    return {
      build: buildStamp(build),
      name: item.name,
      uuid: item.uuid,
      type: item.type_label ?? item.type,
      fits: isComponentType(item.type) ? { port_type: item.type, size: item.size } : null,
      size: item.size,
      grade: item.grade,
      class: m?.get('componentClass')?.text ?? null,
      manufacturer: m?.get('manufacturer')?.text ?? null,
      craftable: Boolean(bp),
      stats,
      ...crafted,
      stat_legend: legend(Object.keys(stats)),
      notes: [
        ...NOTES.slice(1),
        ...(bp ? ['Recipe and inputs: get_blueprint; a specific quality mix: craft_outcome.'] : []),
      ],
    };
  },
};

const qualitiesSchema = z
  .array(z.number().int().min(0).max(1000))
  .max(4)
  .optional()
  .describe('Material qualities to show crafted values at (default 750 and 950)');

export function registerFittingTools(server: McpServer, catalog: Catalog): void {
  server.tool(
    'ship_ports',
    "A ship's component ports: power plants, coolers, shields, quantum and jump drives, radar, guns, mining lasers — each with its size, whether the game lets it be changed, and the component it ships with. Start here for any loadout or upgrade question.",
    { ship: z.string().max(MAX_TEXT).describe('Ship name or uuid'), channel: channelSchema },
    (args) => guarded('ship_ports', () => fittingImpls.ship_ports(catalog, args)),
  );

  server.tool(
    'fitting_candidates',
    'Every component of one type that fits a ship (or a given size), each with its named stats, class, grade, whether it is craftable, and its stats when crafted at chosen material qualities. Returns numbers to compare — it does not pick a "best"; read guide("upgrades") first.',
    {
      type: z.enum(COMPONENT_TYPES).describe('Component type, as ship_ports lists it'),
      ship: z.string().max(MAX_TEXT).optional().describe('Ship name or uuid — limits the list to sizes its ports take'),
      size: z.number().int().min(0).max(12).optional().describe('Exact size, instead of or overriding the ship'),
      sort_by: z.enum(STAT_NAMES).optional().describe("Stat to order by (default: the type's headline stat)"),
      qualities: qualitiesSchema,
      craftable_only: z.boolean().optional(),
      limit: z.number().int().positive().max(100).optional().describe('Default 25'),
      channel: channelSchema,
    },
    (args) => guarded('fitting_candidates', () => fittingImpls.fitting_candidates(catalog, args)),
  );

  server.tool(
    'get_component',
    'One ship component in full: type and size it fits, class, grade, every named stat, and its stats when crafted at chosen material qualities.',
    { item: z.string().max(MAX_TEXT).describe('Component name or uuid'), qualities: qualitiesSchema, channel: channelSchema },
    (args) => guarded('get_component', () => fittingImpls.get_component(catalog, args)),
  );
}
