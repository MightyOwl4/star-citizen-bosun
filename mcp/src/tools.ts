import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CHANNELS,
  type BlueprintRow,
  type BuildRef,
  type Catalog,
  type Channel,
  type ItemRow,
  type SlotOptionRow,
} from './catalog.ts';
import {
  ADDITIVE_PROPS,
  baseHulls,
  blendWindowLabel,
  evaluatePiecewise,
  evidenceLine,
  matchScore,
  estimatePrice,
  estimateUnit,
  nearestEstimate,
  normalizeKey,
  predictedPercent,
  tierNotes,
  uexBracketFor,
} from './domain.ts';
import { FIELD_NOTES, GUIDE_TOPICS, type FieldNote } from './knowhow.ts';
import { guarded, MAX_SLOT_INPUTS, MAX_TEXT } from './guard.ts';

export { text } from './guard.ts';

/** Curated field knowledge for a material, when Bosun has any. */
function fieldNotesFor(name: string): { curated: string; notes: string[] } | undefined {
  const key = normalizeKey(name);
  for (const [fragment, note] of Object.entries(FIELD_NOTES) as [string, FieldNote][]) {
    if (key.includes(fragment)) {
      return { curated: note.as_of, notes: note.notes };
    }
  }
  return undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Resolved<T> =
  | { hit: T }
  | { error: string; candidates?: { uuid: string; name: string }[] };

export function buildStamp(build: BuildRef) {
  return {
    channel: build.channel,
    build: build.build,
    snapshot_id: build.id,
    // Crafting tables are refreshed in place between wiki builds, so the
    // crafting data can be newer than the build string suggests.
    crafting_data_version: build.scmdbVersion,
    // 073: the game build the crafting answers describe; after a patch
    // it is ahead of `build` until the rest of the snapshot catches up
    crafting_build: build.craftingBuild,
  };
}

/** The source's own grouping of reward pools → plain words (073). A
 * grouping not listed is left out, never guessed. */
const POOL_KINDS: Record<string, string> = {
  blueprintmissionpools: 'missions',
  '48blueprints': 'missions',
  collectorwikelo: "Wikelo's trades",
  vanduulincursion: 'the Vanduul incursion missions',
  xenothreat2rewards: 'the XenoThreat event',
};

/** Where a blueprint comes from: the state, in words, and what to tell
 * the player about it. */
export function blueprintSource(
  bp: Pick<BlueprintRow, 'source_state' | 'is_available_by_default' | 'unlocking_missions_count'>,
  pools: { pool_source: string | null; current: boolean }[] = [],
) {
  const kinds = (rows: typeof pools) =>
    [...new Set(rows.map((p) => POOL_KINDS[p.pool_source ?? '']).filter(Boolean))].sort();
  if (bp.is_available_by_default) {
    return { state: 'now' as const, given_by: ['default'], note: 'Every character has this blueprint from the start.' };
  }
  // snapshots written before 073 carry no state: fall back to the count
  const state = bp.source_state ?? ((bp.unlocking_missions_count ?? 0) > 0 ? 'now' : 'none');
  if (state === 'now') {
    const by = kinds(pools.filter((p) => p.current));
    return {
      state,
      given_by: by.length > 0 ? by : ['missions'],
      note: 'Something in the game gives this blueprint today. Which mission exactly: https://scmdb.net',
    };
  }
  if (state === 'earlier') {
    return {
      state,
      given_by: kinds(pools),
      note:
        'The game holds this blueprint as a reward, but NO current mission gives it (a past event or reward). ' +
        'A player who already earned it can craft it; nobody can earn it today — do not send the player after it.',
    };
  }
  return {
    state,
    given_by: [] as string[],
    note:
      "NO KNOWN SOURCE: nothing in the game's files gives this blueprint. Unless the player says they own it, " +
      'it cannot be crafted and is not something to earn — say so plainly; buying the crafted item is the way.',
  };
}

/** Items worth matching by name: skip placeholder rows; skip gem items
 * (they surface as their commodity material); when names collide keep
 * the better-described row (same spirit as web's tradableItems). */
function searchableItems(items: readonly ItemRow[]): ItemRow[] {
  const byName = new Map<string, ItemRow>();
  for (const i of items) {
    if (i.name === '(unnamed)' || i.name.includes('PLACEHOLDER')) continue;
    if (i.commodity_uuid !== null) continue;
    const cur = byName.get(i.name);
    if (!cur || (i.class ?? '').length < (cur.class ?? '').length) {
      byName.set(i.name, i);
    }
  }
  return [...byName.values()];
}

export function resolveBy<T extends { uuid: string; name: string }>(
  rows: readonly T[],
  ref: string,
  what: string,
): Resolved<T> {
  if (UUID.test(ref)) {
    const hit = rows.find((r) => r.uuid.toLowerCase() === ref.toLowerCase());
    return hit ? { hit } : { error: `no ${what} with uuid ${ref} in this snapshot` };
  }
  let bestScore = 0;
  let best: T[] = [];
  for (const r of rows) {
    const s = matchScore(r.name, ref);
    if (s > bestScore) {
      bestScore = s;
      best = [r];
    } else if (s === bestScore && s > 0) {
      best.push(r);
    }
  }
  if (best.length === 1) return { hit: best[0] };
  if (best.length === 0) return { error: `no ${what} matching "${ref}"` };
  // Several names at the same rank: exact duplicates of one name are fine.
  const names = new Set(best.map((b) => b.name));
  if (names.size === 1) return { hit: best[0] };
  return {
    error: `"${ref}" is ambiguous — pick one`,
    candidates: best.slice(0, 10).map((b) => ({ uuid: b.uuid, name: b.name })),
  };
}

async function resolveMaterial(catalog: Catalog, build: BuildRef, ref: string) {
  return resolveBy(await catalog.materials(build), ref, 'material');
}

export async function resolveItem(catalog: Catalog, build: BuildRef, ref: string) {
  const items = await catalog.items(build);
  if (UUID.test(ref)) return resolveBy(items, ref, 'item');
  return resolveBy(searchableItems(items), ref, 'item');
}

interface SlotModel {
  blueprint: BlueprintRow;
  slots: {
    ordinal: number;
    name: string | null;
    option: SlotOptionRow | null;
    options: SlotOptionRow[];
  }[];
}

/** The recipe actually used in-game is the slot model: blueprint_slots
 * plus their options (the FIRST option per slot is the default input). */
async function slotModel(
  catalog: Catalog,
  build: BuildRef,
  blueprint: BlueprintRow,
): Promise<SlotModel> {
  const [slots, options] = await Promise.all([
    catalog.slots(build),
    catalog.slotOptions(build),
  ]);
  const own = slots
    .filter((s) => s.blueprint_uuid === blueprint.uuid)
    .sort((a, b) => a.ordinal - b.ordinal);
  return {
    blueprint,
    slots: own.map((s) => {
      const opts = options
        .filter((o) => o.blueprint_uuid === blueprint.uuid && o.slot_ordinal === s.ordinal)
        .sort((a, b) => a.ordinal - b.ordinal);
      return { ordinal: s.ordinal, name: s.name, option: opts[0] ?? null, options: opts };
    }),
  };
}

async function namesFor(catalog: Catalog, build: BuildRef) {
  const [materials, items] = await Promise.all([
    catalog.materials(build),
    catalog.items(build),
  ]);
  const materialName = new Map(materials.map((m) => [m.uuid, m.name]));
  const itemName = new Map(items.map((i) => [i.uuid, i.name]));
  return { materialName, itemName };
}

export const channelSchema = z
  .enum(CHANNELS as [Channel, ...Channel[]])
  .optional()
  .describe('Game channel; defaults to LIVE');

/** material uuid → the items whose dismantling returns it. */
async function dismantleIndex(
  catalog: Catalog,
  build: BuildRef,
): Promise<Map<string, { item: string; quantity: number; unit: string }[]>> {
  const [returns, blueprints, items] = await Promise.all([
    catalog.dismantleReturnsAll(build),
    catalog.blueprints(build),
    catalog.items(build),
  ]);
  const outputOf = new Map(blueprints.map((b) => [b.uuid, b.output_item_uuid]));
  const itemName = new Map(items.map((i) => [i.uuid, i.name]));
  const index = new Map<string, { item: string; quantity: number; unit: string }[]>();
  for (const r of returns) {
    if (!r.material_uuid) continue;
    const itemUuid = outputOf.get(r.blueprint_uuid);
    const item = (itemUuid && itemName.get(itemUuid)) ?? r.blueprint_uuid;
    const list = index.get(r.material_uuid) ?? [];
    list.push({ item, quantity: r.quantity, unit: r.unit });
    index.set(r.material_uuid, list);
  }
  return index;
}

const GAPS_NOTE =
  'KNOWN DATA GAPS: the wiki feed misses some acquisition routes (e.g. mission-only or dismantle-only sources) — "none" here is absence of data, not proof of unobtainability; field_notes override the data where curated.';

// ---------------------------------------------------------------- tools

export const toolImpls = {
  async list_builds(catalog: Catalog, _args: Record<never, never> = {}) {
    const [builds, patch] = await Promise.all([
      catalog.listBuilds(),
      catalog.currentPatch(),
    ]);
    const current: Record<string, string> = {};
    for (const b of builds) {
      if (!(b.channel in current)) current[b.channel] = b.build;
    }
    return {
      current_per_channel: current,
      current_pu_patch: patch?.version ?? null,
      recent_snapshots: builds.map((b) => ({
        id: b.id,
        channel: b.channel,
        build: b.build,
      })),
    };
  },

  async find_entity(
    catalog: Catalog,
    args: { query: string; kinds?: ('material' | 'item' | 'vehicle')[]; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const kinds = args.kinds?.length ? args.kinds : ['material', 'item', 'vehicle'];
    const matches: object[] = [];
    const push = (score: number, entry: object) => matches.push({ score, ...entry });

    if (kinds.includes('material')) {
      for (const m of await catalog.materials(build)) {
        const s = matchScore(m.name, args.query);
        if (s > 0) {
          push(s, {
            kind: 'material',
            uuid: m.uuid,
            name: m.name,
            material_kind: m.kind,
            category: m.category,
            unit: m.unit,
          });
        }
      }
    }
    if (kinds.includes('item')) {
      for (const i of searchableItems(await catalog.items(build))) {
        const s = matchScore(i.name, args.query);
        if (s > 0) {
          push(s, {
            kind: 'item',
            uuid: i.uuid,
            name: i.name,
            type: i.type_label ?? i.type,
            sub_type: i.sub_type_label ?? i.sub_type,
            size: i.size,
          });
        }
      }
    }
    if (kinds.includes('vehicle')) {
      // Quest-reward variants (Wikelo etc.) collapse to the base hull.
      for (const v of baseHulls(await catalog.vehicles(build))) {
        const s = matchScore(v.name, args.query);
        if (s > 0) {
          push(s, {
            kind: 'vehicle',
            uuid: v.uuid,
            name: v.name,
            manufacturer: v.manufacturer_name,
            role: v.role,
          });
        }
      }
    }
    matches.sort((a, b) => (b as { score: number }).score - (a as { score: number }).score);
    return {
      build: buildStamp(build),
      query: args.query,
      matches: matches.slice(0, 12),
      ...(matches.length === 0
        ? { hint: 'no match — try a shorter fragment of the name' }
        : {}),
    };
  },

  async list_materials(
    catalog: Catalog,
    args: { kind?: string; category?: string; channel?: Channel } = {},
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const [materials, tiers, blacklist, index, mined] = await Promise.all([
      catalog.materials(build),
      catalog.qualityTiers(build),
      catalog.dismantleBlacklist(build),
      dismantleIndex(catalog, build),
      catalog.oddsMaterialUuids(build),
    ]);
    const shopQ0 = new Set(
      tiers.filter((t) => t.kind === 'shop').map((t) => t.material_uuid),
    );
    const blacklisted = new Set(blacklist);
    const rows = materials
      .filter((m) => !args.kind || m.kind === args.kind)
      .filter(
        (m) =>
          !args.category ||
          (m.category ?? '').toLowerCase() === args.category.toLowerCase(),
      )
      .map((m) => {
        const harvest = [
          m.has_ship_mineables ? 'ship' : null,
          m.has_ground_vehicle_mineables ? 'ground' : null,
          m.has_fps_mineables ? 'fps' : null,
          m.has_harvestables ? 'hand' : null,
        ].filter((x) => x !== null);
        return {
          name: m.name,
          uuid: m.uuid,
          kind: m.kind,
          category: m.category,
          harvest,
          mined: mined.has(m.uuid),
          shop_q0: shopQ0.has(m.uuid),
          dismantle: blacklisted.has(m.uuid)
            ? 'blacklisted'
            : index.has(m.uuid)
              ? 'yes'
              : 'none',
          ...(fieldNotesFor(m.name) ? { has_field_notes: true } : {}),
        };
      });
    return {
      build: buildStamp(build),
      count: rows.length,
      legend:
        "dismantle: 'yes' = returned by dismantling some item; 'blacklisted' = appears in returns but NEVER recovered (CIG blacklist); 'none' = no dismantle source in the data. " +
        GAPS_NOTE +
        ' Check has_field_notes entries with get_material.',
      materials: rows,
    };
  },

  async material_sources(
    catalog: Catalog,
    args: { material: string; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveMaterial(catalog, build, args.material);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const m = res.hit;
    const [materials, tiers, blacklist, index, odds, locations] = await Promise.all([
      catalog.materials(build),
      catalog.qualityTiers(build),
      catalog.dismantleBlacklist(build),
      dismantleIndex(catalog, build),
      catalog.oddsForMaterial(build, m.uuid),
      catalog.locations(build),
    ]);
    const locName = new Map(locations.map((l) => [l.uuid, l.name]));
    const sources = index.get(m.uuid) ?? [];
    const blacklisted = new Set(blacklist).has(m.uuid);
    const refinedFrom = materials
      .filter((x) => x.refines_to_uuid === m.uuid)
      .map((x) => x.name);
    const topMining = [...odds]
      .sort((a, b) => (b.group_probability ?? 0) - (a.group_probability ?? 0))
      .slice(0, 5)
      .map((o) => locName.get(o.location_uuid) ?? o.location_uuid);
    return {
      build: buildStamp(build),
      material: m.name,
      sources: {
        mining: {
          locations: odds.length,
          ...(topMining.length ? { top: topMining } : {}),
          harvest: {
            ship_mineable: m.has_ship_mineables,
            ground_vehicle_mineable: m.has_ground_vehicle_mineables,
            fps_mineable: m.has_fps_mineables,
            harvestable: m.has_harvestables,
          },
        },
        shop: tiers.some((t) => t.material_uuid === m.uuid && t.kind === 'shop')
          ? 'sold in shops at q0'
          : null,
        refining: refinedFrom.length ? { refined_from: refinedFrom } : null,
        dismantling: blacklisted
          ? {
              obtainable: false,
              note: 'on the CIG dismantle blacklist — appears in return lists but is NEVER recovered',
            }
          : sources.length
            ? {
                obtainable: true,
                quality_note:
                  'shop/loot items return q500; crafted items return their INPUT qualities',
                from_items: sources.slice(0, 20),
                ...(sources.length > 20 ? { more: sources.length - 20 } : {}),
              }
            : { obtainable: false, note: 'no dismantle source in the data' },
      },
      ...(fieldNotesFor(m.name) ? { field_notes: fieldNotesFor(m.name) } : {}),
      note: GAPS_NOTE,
    };
  },

  async get_material(
    catalog: Catalog,
    args: { material: string; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveMaterial(catalog, build, args.material);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const m = res.hit;
    const [tiers, materials] = await Promise.all([
      catalog.qualityTiers(build),
      catalog.materials(build),
    ]);
    const refinesTo = m.refines_to_uuid
      ? (materials.find((x) => x.uuid === m.refines_to_uuid)?.name ?? m.refines_to_uuid)
      : null;
    return {
      build: buildStamp(build),
      uuid: m.uuid,
      name: m.name,
      material_kind: m.kind,
      category: m.category,
      unit: m.unit,
      tier: m.tier,
      refines_to: refinesTo,
      harvest: {
        ship_mineable: m.has_ship_mineables,
        ground_vehicle_mineable: m.has_ground_vehicle_mineables,
        fps_mineable: m.has_fps_mineables,
        harvestable: m.has_harvestables,
      },
      mining_properties: {
        density_g_per_cc: m.density_g_per_cc,
        instability: m.instability,
        resistance: m.resistance,
        volatility: m.volatility,
      },
      quality_tiers: tierNotes(tiers.filter((t) => t.material_uuid === m.uuid)),
      ...(fieldNotesFor(m.name) ? { field_notes: fieldNotesFor(m.name) } : {}),
      note: 'qualities are exact values 0-1000; tiers are brackets, never the whole story',
    };
  },

  async get_blueprint(
    catalog: Catalog,
    args: { item: string; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveItem(catalog, build, args.item);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const item = res.hit;
    const blueprints = (await catalog.blueprints(build))
      .filter((b) => b.output_item_uuid === item.uuid)
      .sort((a, b) => a.uuid.localeCompare(b.uuid));
    if (blueprints.length === 0) {
      return {
        build: buildStamp(build),
        item: item.name,
        error: `no blueprint crafts "${item.name}" in this snapshot`,
      };
    }
    const bp = blueprints[0];
    const [model, modifiers, props, blacklist, returns, { materialName, itemName }] =
      await Promise.all([
        slotModel(catalog, build, bp),
        catalog.slotModifiers(build),
        catalog.craftingProperties(build),
        catalog.dismantleBlacklist(build),
        catalog.edges(build, bp.uuid, 'blueprint_dismantle_returns'),
        namesFor(catalog, build),
      ]);
    const propName = new Map(props.map((p) => [p.key, p.name ?? p.key]));
    const blacklisted = new Set(blacklist);
    const nameOf = (o: { material_uuid: string | null; item_uuid: string | null }) =>
      o.material_uuid
        ? (materialName.get(o.material_uuid) ?? o.material_uuid)
        : o.item_uuid
          ? (itemName.get(o.item_uuid) ?? o.item_uuid)
          : '?';
    return {
      build: buildStamp(build),
      item: item.name,
      blueprint_uuid: bp.uuid,
      ...(blueprints.length > 1
        ? { note: `${blueprints.length} blueprints output this item; showing the first` }
        : {}),
      craft_time_seconds: bp.craft_time_seconds,
      fabricator: { type: bp.fab_type, subtype: bp.fab_subtype },
      available_by_default: bp.is_available_by_default,
      unlocking_missions_count: bp.unlocking_missions_count,
      source: blueprintSource(bp, await catalog.rewardPools(build, bp.uuid)),
      slots: model.slots.map((s) => ({
        slot: s.name ?? `#${s.ordinal}`,
        inputs: s.options.map((o, idx) => ({
          ...(idx === 0 ? { default: true } : {}),
          name: nameOf(o),
          kind: o.kind,
          quantity: o.quantity,
          unit: o.kind === 'item' ? 'count' : 'scu',
          min_quality: o.min_quality ?? 0,
          ...(o.material_uuid && blacklisted.has(o.material_uuid)
            ? { dismantle_blacklisted: true }
            : {}),
        })),
        quality_modifiers: modifiers
          .filter((m) => m.blueprint_uuid === bp.uuid && m.slot_ordinal === s.ordinal)
          .map((m) => ({
            property: propName.get(m.property_key) ?? m.property_key,
            from: { quality: m.start_quality, modifier: m.modifier_at_start },
            to: { quality: m.end_quality, modifier: m.modifier_at_end },
          })),
      })),
      dismantle_returns: returns.map((r) => ({
        name: nameOf(r),
        quantity: r.quantity,
        unit: r.unit,
        ...(r.material_uuid && blacklisted.has(r.material_uuid)
          ? { blacklisted: true, note: 'on CIG dismantle blacklist — NOT recovered' }
          : {}),
      })),
    };
  },

  async crafting_cost(
    catalog: Catalog,
    args: { item: string; quantity?: number; max_depth?: number; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveItem(catalog, build, args.item);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const item = res.hit;
    const qty = args.quantity ?? 1;
    const maxDepth = Math.min(args.max_depth ?? 8, 16);

    const [blueprints, slots, options, { materialName, itemName }] = await Promise.all([
      catalog.blueprints(build),
      catalog.slots(build),
      catalog.slotOptions(build),
      namesFor(catalog, build),
    ]);
    const byOutput = new Map<string, BlueprintRow[]>();
    for (const b of blueprints) {
      const list = byOutput.get(b.output_item_uuid) ?? [];
      list.push(b);
      byOutput.set(b.output_item_uuid, list);
    }
    const defaultOptions = new Map<string, SlotOptionRow>();
    for (const o of [...options].sort((a, b) => a.ordinal - b.ordinal)) {
      const k = `${o.blueprint_uuid}:${o.slot_ordinal}`;
      if (!defaultOptions.has(k)) defaultOptions.set(k, o);
    }

    const materials = new Map<string, number>();
    const intermediates = new Map<string, number>();
    const uncraftable = new Map<string, number>();
    let craftTimeSeconds = 0;
    let truncated = false;
    const stack = new Set<string>();

    const visit = (itemUuid: string, mult: number, depth: number): void => {
      const bps = byOutput.get(itemUuid);
      if (!bps?.length || stack.has(itemUuid) || depth > maxDepth) {
        if (bps?.length && depth > maxDepth) truncated = true;
        if (depth > 0) {
          uncraftable.set(itemUuid, (uncraftable.get(itemUuid) ?? 0) + mult);
        }
        return;
      }
      const bp = [...bps].sort((a, b) => a.uuid.localeCompare(b.uuid))[0];
      if (depth > 0) {
        intermediates.set(itemUuid, (intermediates.get(itemUuid) ?? 0) + mult);
      }
      craftTimeSeconds += (bp.craft_time_seconds ?? 0) * mult;
      stack.add(itemUuid);
      for (const s of slots.filter((x) => x.blueprint_uuid === bp.uuid)) {
        const o = defaultOptions.get(`${bp.uuid}:${s.ordinal}`);
        if (!o) continue;
        if (o.material_uuid) {
          materials.set(
            o.material_uuid,
            (materials.get(o.material_uuid) ?? 0) + o.quantity * mult,
          );
        } else if (o.item_uuid) {
          visit(o.item_uuid, o.quantity * mult, depth + 1);
        }
      }
      stack.delete(itemUuid);
    };

    if (!byOutput.has(item.uuid)) {
      return {
        build: buildStamp(build),
        item: item.name,
        error: `no blueprint crafts "${item.name}" in this snapshot`,
      };
    }
    visit(item.uuid, qty, 0);

    const named = (map: Map<string, number>, names: Map<string, string>) =>
      [...map.entries()]
        .map(([uuid, quantity]) => ({ name: names.get(uuid) ?? uuid, quantity }))
        .sort((a, b) => a.name.localeCompare(b.name));

    return {
      build: buildStamp(build),
      item: item.name,
      quantity: qty,
      raw_materials_scu: named(materials, materialName),
      intermediate_crafts: named(intermediates, itemName),
      uncraftable_inputs: named(uncraftable, itemName),
      total_craft_time_seconds: craftTimeSeconds,
      ...(truncated ? { warning: `recursion stopped at depth ${maxDepth}` } : {}),
      assumptions:
        'default (first) input option per slot; alternate slot options may change the bill',
    };
  },

  async craft_outcome(
    catalog: Catalog,
    args: {
      item: string;
      inputs?: { slot: string; quality: number }[];
      channel?: Channel;
    },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveItem(catalog, build, args.item);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const item = res.hit;
    const bp = (await catalog.blueprints(build))
      .filter((b) => b.output_item_uuid === item.uuid)
      .sort((a, b) => a.uuid.localeCompare(b.uuid))[0];
    if (!bp) {
      return {
        build: buildStamp(build),
        item: item.name,
        error: `no blueprint crafts "${item.name}" in this snapshot`,
      };
    }
    const [model, modifiers, props, { materialName, itemName }] = await Promise.all([
      slotModel(catalog, build, bp),
      catalog.slotModifiers(build),
      catalog.craftingProperties(build),
      namesFor(catalog, build),
    ]);
    const propName = new Map(props.map((p) => [p.key, p.name ?? p.key]));
    const given = new Map(
      (args.inputs ?? []).map((i) => [normalizeKey(i.slot), i.quality]),
    );
    const DEFAULT_Q = 500; // dismantle-grade: the common "no effort" input
    const slots = model.slots.map((s) => {
      const slotKey = normalizeKey(s.name ?? `#${s.ordinal}`);
      const o = s.option;
      const inputName = o
        ? o.material_uuid
          ? (materialName.get(o.material_uuid) ?? o.material_uuid)
          : (itemName.get(o.item_uuid ?? '') ?? o.item_uuid)
        : null;
      const quality = given.get(slotKey) ?? DEFAULT_Q;
      const floor = o?.min_quality ?? 0;
      const segs = modifiers.filter(
        (m) => m.blueprint_uuid === bp.uuid && m.slot_ordinal === s.ordinal,
      );
      const byProp = new Map<string, typeof segs>();
      for (const m of segs) {
        byProp.set(m.property_key, [...(byProp.get(m.property_key) ?? []), m]);
      }
      return {
        slot: s.name ?? `#${s.ordinal}`,
        input: inputName,
        quality,
        assumed: !given.has(slotKey),
        ...(quality < floor
          ? { violates_min_quality: floor, note: 'the game refuses input below this floor' }
          : {}),
        stat_effects: [...byProp.entries()].map(([key, ms]) => {
          const value = evaluatePiecewise(ms, quality);
          const additive = ADDITIVE_PROPS.has(key);
          return {
            property: propName.get(key) ?? key,
            ...(value === null
              ? { effect: 'n/a' }
              : additive
                ? { effect: `${value >= 0 ? '+' : ''}${Math.round(value)} pips` }
                : { effect: `${value > 1 ? '+' : ''}${((value - 1) * 100).toFixed(1)}%`, multiplier: Math.round(value * 1000) / 1000 }),
          };
        }),
      };
    });
    const avg =
      slots.length > 0
        ? slots.reduce((sum, s) => sum + s.quality, 0) / slots.length
        : 0;
    return {
      build: buildStamp(build),
      item: item.name,
      slots,
      average_input_quality: Math.round(avg),
      predicted_item_percent: predictedPercent(avg),
      model:
        'CALIBRATED APPROXIMATION: displayed % ≈ average input quality × 0.04 (max ~40% at all-q1000); calibrated against a real 4.10 craft — verify in game. Unspecified slots assumed q500 (dismantle-grade).',
      ...(slots.some((s) => s.assumed)
        ? { assumed_slots: slots.filter((s) => s.assumed).map((s) => s.slot) }
        : {}),
    };
  },

  async dismantle_returns(
    catalog: Catalog,
    args: { item: string; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveItem(catalog, build, args.item);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const item = res.hit;
    const bp = (await catalog.blueprints(build))
      .filter((b) => b.output_item_uuid === item.uuid)
      .sort((a, b) => a.uuid.localeCompare(b.uuid))[0];
    if (!bp) {
      return {
        build: buildStamp(build),
        item: item.name,
        error: `no blueprint (and so no dismantle data) for "${item.name}" in this snapshot`,
      };
    }
    const [returns, blacklist, { materialName, itemName }] = await Promise.all([
      catalog.edges(build, bp.uuid, 'blueprint_dismantle_returns'),
      catalog.dismantleBlacklist(build),
      namesFor(catalog, build),
    ]);
    const blacklisted = new Set(blacklist);
    return {
      build: buildStamp(build),
      item: item.name,
      dismantle_efficiency: build.dismantleEfficiency,
      dismantle_time_seconds: build.dismantleTimeSeconds,
      returns: returns.map((r) => ({
        name: r.material_uuid
          ? (materialName.get(r.material_uuid) ?? r.material_uuid)
          : (itemName.get(r.item_uuid ?? '') ?? r.item_uuid),
        kind: r.kind,
        quantity: r.quantity,
        unit: r.unit,
        ...(r.material_uuid && blacklisted.has(r.material_uuid)
          ? { blacklisted: true, note: 'on CIG dismantle blacklist — NOT recovered' }
          : {}),
      })),
      quality_rules: [
        'a CRAFTED item returns the exact qualities of the materials it was crafted FROM',
        'a shop-bought or looted item dismantles to q500 materials',
      ],
    };
  },

  async where_to_find(
    catalog: Catalog,
    args: { material: string; channel?: Channel },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveMaterial(catalog, build, args.material);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const m = res.hit;
    const [odds, depMats, deposits, depLocs, locations, amenities, tiers] =
      await Promise.all([
        catalog.oddsForMaterial(build, m.uuid),
        catalog.depositMaterialsFor(build, m.uuid),
        catalog.deposits(build),
        catalog.depositLocations(build),
        catalog.locations(build),
        catalog.amenities(build),
        catalog.qualityTiers(build),
      ]);
    const locName = new Map(locations.map((l) => [l.uuid, l]));
    const amenitiesOf = (uuid: string) =>
      amenities.filter((a) => a.location_uuid === uuid).map((a) => a.name);
    const depositByKey = new Map(deposits.map((d) => [d.key, d]));
    const shopTier = tiers.some(
      (t) => t.material_uuid === m.uuid && t.kind === 'shop',
    );
    return {
      build: buildStamp(build),
      material: m.name,
      harvest: {
        ship_mineable: m.has_ship_mineables,
        ground_vehicle_mineable: m.has_ground_vehicle_mineables,
        fps_mineable: m.has_fps_mineables,
        harvestable: m.has_harvestables,
      },
      ...(shopTier ? { shop_stock: 'sold in shops at q0' } : {}),
      ...(fieldNotesFor(m.name) ? { field_notes: fieldNotesFor(m.name) } : {}),
      locations: odds
        .map((o) => {
          const l = locName.get(o.location_uuid);
          return {
            location: l?.name ?? o.location_uuid,
            system: l?.system ?? null,
            parent: l?.parent_name ?? null,
            probability: o.group_probability,
            relative_probability: o.relative_probability,
            quality_range: [o.quality_min, o.quality_max],
            amenities: l ? amenitiesOf(l.uuid) : [],
          };
        })
        .sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0))
        .slice(0, 25),
      deposits: depMats.map((dm) => {
        const d = depositByKey.get(dm.deposit_key);
        return {
          deposit: d?.label ?? dm.deposit_key,
          quality: {
            min: dm.quality_min,
            max: dm.quality_max,
            mean: dm.quality_mean,
          },
          share_percent: { min: dm.min_percentage, max: dm.max_percentage },
          found_at: depLocs
            .filter((dl) => dl.deposit_key === dm.deposit_key)
            .map((dl) => locName.get(dl.location_uuid)?.name ?? dl.location_uuid)
            .slice(0, 12),
        };
      }),
    };
  },

  async price_estimate(
    catalog: Catalog,
    args: {
      material: string;
      quality: number;
      operation?: 'buy' | 'sell';
      channel?: Channel;
    },
  ) {
    const build = await catalog.resolveBuild(args.channel);
    const res = await resolveMaterial(catalog, build, args.material);
    if (!('hit' in res)) return { build: buildStamp(build), ...res };
    const m = res.hit;
    const operation = args.operation ?? 'sell';
    const estimates = await catalog.estimates(m.uuid);
    const hit = nearestEstimate(estimates, args.quality, operation);
    const bracket = uexBracketFor(args.quality);
    if (!hit) {
      return {
        build: buildStamp(build),
        material: m.name,
        quality: args.quality,
        operation,
        error: `no ${operation} estimate in UEX bracket ${bracket} — estimates never cross brackets`,
        available: estimates.map((e) => ({
          quality: e.quality,
          operation: e.operation,
        })),
      };
    }
    // 064: every price names its unit — SCU, or piece for a good
    // counted in pieces. price_per_scu is answered for SCU goods only.
    const unit = estimateUnit(hit);
    const price = estimatePrice(hit);
    return {
      build: buildStamp(build),
      material: m.name,
      asked_quality: args.quality,
      estimate_quality: hit.quality,
      operation,
      unit,
      unit_price: price,
      ...(unit === 'scu' ? { price_per_scu: price } : {}),
      reliable: !hit.unreliable,
      ...(hit.unreliable
        ? { warning: `unreliable: ${hit.reason ?? 'thin evidence'}` }
        : {}),
      based_on: blendWindowLabel(hit),
      evidence: evidenceLine(hit),
      patch: hit.game_version,
      computed_on: hit.computed_on,
      ...(hit.benchmark !== null
        ? {
            long_term_benchmark: hit.benchmark,
            ...(unit === 'scu' ? { long_term_benchmark_per_scu: hit.benchmark } : {}),
          }
        : {}),
      rules:
        `every price here is aUEC per ${unit === 'scu' ? 'SCU' : 'piece'}; estimates are per EXACT quality and only answer within the same UEX bracket; thin data is flagged, never smoothed`,
    };
  },
} as const;

// ---------------------------------------------------------------- MCP wiring

const GUIDE_TOPIC_NAMES = Object.keys(GUIDE_TOPICS) as [string, ...string[]];

export function registerTools(server: McpServer, catalog: Catalog): void {
  server.tool(
    'guide',
    'The know-how behind the data — read before deep reasoning about crafting, qualities, prices, mining, or what ship component numbers mean. Topics: start (orientation + tool chain), crafting, qualities, market, mining, versions, upgrades, signatures, stealth, power, shields, armor, quantum, quantum_travel (how long a jump takes).',
    {
      topic: z
        .enum(GUIDE_TOPIC_NAMES)
        .optional()
        .describe("Defaults to 'start', which lists the topics"),
    },
    async ({ topic }) => ({
      content: [
        {
          type: 'text' as const,
          text:
            GUIDE_TOPICS[topic ?? 'start'] +
            `\n\n(guide topics: ${GUIDE_TOPIC_NAMES.join(', ')})`,
        },
      ],
    }),
  );

  server.tool(
    'list_builds',
    'List the game-data snapshots Bosun holds per Star Citizen channel (LIVE/PTU/...), the current one for each, and the current PU patch.',
    {},
    () => guarded('list_builds', () => toolImpls.list_builds(catalog)),
  );

  server.tool(
    'find_entity',
    'Fuzzy-search Star Citizen materials, craftable items and ships by name. Returns uuids usable with the other tools.',
    {
      query: z.string().min(2).max(MAX_TEXT).describe('Name or fragment, e.g. "quantanium" or "Sabre"'),
      kinds: z.array(z.enum(['material', 'item', 'vehicle'])).max(3).optional(),
      channel: channelSchema,
    },
    (args) => guarded('find_entity', () => toolImpls.find_entity(catalog, args)),
  );

  server.tool(
    'list_materials',
    'The whole material roster in one call — for set-level questions ("all materials that…"). Each row carries kind, category, harvest methods, mining/shop/dismantle obtainability (blacklist-aware) and a field-notes marker.',
    {
      kind: z
        .enum(['raw_resource', 'refined', 'gem', 'component', 'unknown'])
        .optional(),
      category: z.string().max(MAX_TEXT).optional().describe('e.g. Metal, Mineral, Gem'),
      channel: channelSchema,
    },
    (args) => guarded('list_materials', () => toolImpls.list_materials(catalog, args)),
  );

  server.tool(
    'material_sources',
    'Every known way to obtain ONE material: mining locations, harvest methods, shop stock, refining origin, and which items dismantle into it (blacklist-aware), plus curated field notes.',
    { material: z.string().max(MAX_TEXT).describe('Material name or uuid'), channel: channelSchema },
    (args) => guarded('material_sources', () => toolImpls.material_sources(catalog, args)),
  );

  server.tool(
    'get_material',
    'Detail for one material: category, unit, quality tiers (incl. the q0 shop and q500 dismantle outliers), refining target, harvest flags, mining properties.',
    { material: z.string().max(MAX_TEXT).describe('Material name or uuid'), channel: channelSchema },
    (args) => guarded('get_material', () => toolImpls.get_material(catalog, args)),
  );

  server.tool(
    'get_blueprint',
    'The crafting recipe for an item: input slots with default and alternate inputs, quality modifiers, craft time, fabricator, dismantle preview.',
    { item: z.string().max(MAX_TEXT).describe('Item name or uuid'), channel: channelSchema },
    (args) => guarded('get_blueprint', () => toolImpls.get_blueprint(catalog, args)),
  );

  server.tool(
    'crafting_cost',
    'Recursive bill of materials for crafting an item: total raw materials (SCU), intermediate crafts, uncraftable inputs, and total craft time.',
    {
      item: z.string().max(MAX_TEXT).describe('Item name or uuid'),
      quantity: z.number().int().positive().optional().describe('How many to craft (default 1)'),
      max_depth: z.number().int().positive().max(16).optional(),
      channel: channelSchema,
    },
    (args) => guarded('crafting_cost', () => toolImpls.crafting_cost(catalog, args)),
  );

  server.tool(
    'craft_outcome',
    'Predict a craft result from chosen per-slot input qualities: average quality, predicted in-game item % (calibrated model), per-stat modifier effects, min-quality floor violations. Use this instead of guessing quality math.',
    {
      item: z.string().max(MAX_TEXT).describe('Item name or uuid'),
      inputs: z
        .array(
          z.object({
            slot: z.string().max(MAX_TEXT).describe('Slot name as get_blueprint lists it'),
            quality: z.number().int().min(0).max(1000),
          }),
        )
        .max(MAX_SLOT_INPUTS)
        .optional()
        .describe('Per-slot input quality; unspecified slots assume q500'),
      channel: channelSchema,
    },
    (args) => guarded('craft_outcome', () => toolImpls.craft_outcome(catalog, args)),
  );

  server.tool(
    'dismantle_returns',
    'What dismantling an item yields, with CIG dismantle-blacklist warnings and the quality rules (crafted items return INPUT qualities; shop/loot items return q500).',
    { item: z.string().max(MAX_TEXT).describe('Item name or uuid'), channel: channelSchema },
    (args) => guarded('dismantle_returns', () => toolImpls.dismantle_returns(catalog, args)),
  );

  server.tool(
    'where_to_find',
    'Where a material occurs: mining locations with probabilities and quality ranges, deposit types and their sites, harvest methods, shop availability.',
    { material: z.string().max(MAX_TEXT).describe('Material name or uuid'), channel: channelSchema },
    (args) => guarded('where_to_find', () => toolImpls.where_to_find(catalog, args)),
  );

  server.tool(
    'price_estimate',
    'Player-market price estimate for a material at an EXACT quality (estimates never cross UEX quality brackets; thin data is flagged, never smoothed).',
    {
      material: z.string().max(MAX_TEXT).describe('Material name or uuid'),
      quality: z.number().int().min(0).max(1000).describe('Exact quality value 0-1000'),
      operation: z.enum(['buy', 'sell']).optional().describe('Default sell'),
      channel: channelSchema,
    },
    (args) => guarded('price_estimate', () => toolImpls.price_estimate(catalog, args)),
  );
}
