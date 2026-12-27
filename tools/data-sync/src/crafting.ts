/**
 * Crafting written into a snapshot from whichever source answered
 * (073). The snapshot's materials and items are the wiki's; crafting —
 * the list of blueprints, their slots and curves, where they come from
 * — is the source's, and may describe a newer build than the snapshot.
 *
 * Source-neutral: nothing here knows SCMDB's or the wiki's file shapes.
 */
import type { EdgeRow, ItemRow, Snapshot, SourceState } from './normalize.ts';
import { FILTERED_UUIDS } from './sources/craftingFilter.ts';
import { ROW_SOURCE, type CraftingData } from './sources/craftingSource.ts';

export interface ApplyCraftingResult {
  source: CraftingData['source'];
  build: string;
  /** on the filter list: left out, or taken out of the snapshot */
  filtered: number;
  /** blueprints the snapshot did not have */
  addedBlueprints: string[];
  /** product items the snapshot did not have */
  addedItems: string[];
  /** listed by this source before, gone from it now */
  removedBlueprints: number;
  /** new blueprints whose product nobody can describe */
  droppedBlueprints: number;
  /** slot options naming something the Catalog does not have */
  droppedOptions: number;
  /** blueprints short of an ingredient because of that */
  incomplete: number;
  droppedBlacklist: number;
  droppedItemStats: number;
  states: Record<SourceState, number>;
}

/** "Agricium (Metal)" / "Raw Ouratite (Nonmetal)" → "agricium" / "ouratite" */
function baseKey(name: string): string {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Raw\s+/, '')
    .trim()
    .toLowerCase();
}

function blankItem(uuid: string, name: string): ItemRow {
  return {
    uuid,
    name,
    class: null,
    type: null,
    sub_type: null,
    grade: null,
    rarity: null,
    commodity_uuid: null,
    size: null,
    classifier: null,
    type_label: null,
    sub_type_label: null,
    image_url: null,
    image_width: null,
    image_height: null,
    image_mime: null,
  };
}

/**
 * Write `data` into `snapshot`, in memory. Slot options resolve by
 * base name against the snapshot's materials (preferring refined forms
 * — crafting consumes refined) and items (exact name).
 */
export function applyCrafting(
  snapshot: Snapshot,
  data: CraftingData,
  filter: ReadonlySet<string> = FILTERED_UUIDS,
): ApplyCraftingResult {
  const rowSource = ROW_SOURCE[data.source];
  const result: ApplyCraftingResult = {
    source: data.source,
    build: data.build,
    filtered: 0,
    addedBlueprints: [],
    addedItems: [],
    removedBlueprints: 0,
    droppedBlueprints: 0,
    droppedOptions: 0,
    incomplete: 0,
    droppedBlacklist: 0,
    droppedItemStats: 0,
    states: { now: 0, earlier: 0, none: 0 },
  };

  // ---- the filter list, and blueprints this source no longer lists --
  const wanted = data.blueprints.filter((b) => !filter.has(b.uuid));
  const listed = new Set(wanted.map((b) => b.uuid));
  const out = new Set<string>();
  for (const b of data.blueprints) if (filter.has(b.uuid)) out.add(b.uuid);
  for (const b of snapshot.blueprints) {
    if (filter.has(b.uuid)) out.add(b.uuid);
    else if (b.source === rowSource && !listed.has(b.uuid)) {
      out.add(b.uuid);
      result.removedBlueprints += 1;
    }
  }
  result.filtered = [...out].filter((u) => filter.has(u)).length;
  if (out.size > 0) {
    snapshot.blueprints = snapshot.blueprints.filter((b) => !out.has(b.uuid));
    snapshot.ingredients = snapshot.ingredients.filter((e) => !out.has(e.blueprint_uuid));
    snapshot.dismantles = snapshot.dismantles.filter((e) => !out.has(e.blueprint_uuid));
  }

  // ---- blueprints and products the snapshot lacks -------------------
  const blueprintByUuid = new Map(snapshot.blueprints.map((b) => [b.uuid, b]));
  const describedItem = new Map(data.items.map((i) => [i.uuid, i]));
  for (const bp of wanted) {
    let ours = blueprintByUuid.get(bp.uuid);
    if (!ours) {
      const product = bp.productItemUuid;
      if (!product) {
        result.droppedBlueprints += 1;
        continue;
      }
      if (!snapshot.items.has(product)) {
        const desc = describedItem.get(product);
        const name = desc?.name ?? bp.productName;
        if (!name) {
          result.droppedBlueprints += 1;
          continue;
        }
        snapshot.items.set(product, {
          ...blankItem(product, name),
          type: desc?.type ?? null,
          sub_type: desc?.subType ?? null,
          size: desc?.size ?? null,
          source: rowSource,
        });
        result.addedItems.push(product);
      }
      ours = {
        uuid: bp.uuid,
        key: bp.key,
        output_item_uuid: product,
        craft_time_seconds: Math.max(0, Math.round(bp.craftTimeSeconds ?? 0)),
        is_available_by_default: bp.isAvailableByDefault ?? false,
        unlocking_missions_count: bp.unlockingMissionsCount ?? 0,
        fab_type: null,
        fab_subtype: null,
        source: rowSource,
      };
      snapshot.blueprints.push(ours);
      blueprintByUuid.set(bp.uuid, ours);
      result.addedBlueprints.push(bp.uuid);
    } else {
      if (bp.craftTimeSeconds !== null) {
        ours.craft_time_seconds = Math.max(0, Math.round(bp.craftTimeSeconds));
      }
      if (ours.source === rowSource) {
        // the row is this source's own: its flags are too
        ours.key = bp.key ?? ours.key;
        if (bp.isAvailableByDefault !== null) ours.is_available_by_default = bp.isAvailableByDefault;
        if (bp.unlockingMissionsCount !== null) ours.unlocking_missions_count = bp.unlockingMissionsCount;
      }
    }
  }

  // ---- resolution maps (after the products were added) --------------
  const materialByBase = new Map<string, { uuid: string; kind: string }>();
  for (const m of snapshot.materials.values()) {
    const key = baseKey(m.name);
    const existing = materialByBase.get(key);
    if (!existing || (existing.kind !== 'refined' && m.kind === 'refined')) {
      materialByBase.set(key, { uuid: m.uuid, kind: m.kind });
    }
  }
  const itemByName = new Map<string, string>();
  for (const i of snapshot.items.values()) itemByName.set(i.name.toLowerCase(), i.uuid);

  // ---- dismantle rules ----------------------------------------------
  const before = snapshot.craftingMeta;
  snapshot.craftingMeta = {
    scmdb_version: data.source === 'scmdb' ? data.build : (before?.scmdb_version ?? null),
    dismantle_efficiency: data.dismantle ? data.dismantle.efficiency : (before?.dismantle_efficiency ?? null),
    dismantle_time_seconds: data.dismantle ? data.dismantle.timeSeconds : (before?.dismantle_time_seconds ?? null),
    crafting_build: data.build,
    crafting_source: data.source,
  };
  if (data.dismantle) {
    snapshot.dismantleBlacklist = [];
    for (const guid of data.dismantle.blacklist) {
      if (snapshot.materials.has(guid)) snapshot.dismantleBlacklist.push(guid);
      else result.droppedBlacklist += 1;
    }
  }

  // ---- slots, options, curves ---------------------------------------
  const incomplete = new Set<string>();
  /** blueprint → its ingredients as the slots give them */
  const fromSlots = new Map<string, Map<string, EdgeRow>>();
  if (data.hasSlots) {
    snapshot.craftingProperties = data.properties.map((p) => ({ ...p }));
    snapshot.blueprintSlots = [];
    snapshot.slotOptions = [];
    snapshot.slotModifiers = [];
    for (const bp of wanted) {
      const ours = blueprintByUuid.get(bp.uuid);
      if (!ours) continue;
      ours.fab_type = bp.type;
      ours.fab_subtype = bp.subtype;
      const edges = new Map<string, EdgeRow>();
      fromSlots.set(bp.uuid, edges);
      (bp.slots ?? []).forEach((slot, slotOrdinal) => {
        snapshot.blueprintSlots.push({
          blueprint_uuid: bp.uuid,
          ordinal: slotOrdinal,
          name: slot.name,
        });
        slot.options.forEach((o, optOrdinal) => {
          let material_uuid: string | null = null;
          let item_uuid: string | null = null;
          if (o.kind === 'resource' && o.name) {
            material_uuid = materialByBase.get(baseKey(o.name))?.uuid ?? null;
          } else if (o.name) {
            item_uuid =
              itemByName.get(o.name.toLowerCase()) ??
              materialByBase.get(baseKey(o.name))?.uuid ??
              null;
            // organics like Yormandi Eye live in the materials catalog
            if (item_uuid && !snapshot.items.has(item_uuid)) {
              material_uuid = item_uuid;
              item_uuid = null;
            }
          }
          if (material_uuid === null && item_uuid === null) {
            result.droppedOptions += 1;
            incomplete.add(bp.uuid);
            return;
          }
          snapshot.slotOptions.push({
            blueprint_uuid: bp.uuid,
            slot_ordinal: slotOrdinal,
            ordinal: optOrdinal,
            kind: o.kind,
            material_uuid,
            item_uuid,
            quantity: o.quantity,
            min_quality: o.minQuality,
          });
          // the slot's first option is the recipe as the game lists it;
          // the same material in two slots is one ingredient
          if (optOrdinal === 0 && o.quantity > 0) {
            const key = material_uuid ? `m|${material_uuid}` : `i|${item_uuid}`;
            const edge = edges.get(key);
            if (edge) {
              edge.quantity = Math.round((edge.quantity + o.quantity) * 1e6) / 1e6;
            } else {
              edges.set(key, {
                blueprint_uuid: bp.uuid,
                ordinal: edges.size,
                kind: material_uuid ? 'resource' : 'item',
                material_uuid,
                item_uuid,
                quantity: o.quantity,
                unit: o.kind === 'resource' ? 'scu' : 'count',
              });
            }
          }
        });
        slot.modifiers.forEach((m, modOrdinal) => {
          if (!m.propertyKey) return;
          snapshot.slotModifiers.push({
            blueprint_uuid: bp.uuid,
            slot_ordinal: slotOrdinal,
            ordinal: modOrdinal,
            property_key: m.propertyKey,
            start_quality: m.startQuality,
            end_quality: m.endQuality,
            modifier_at_start: m.modifierAtStart,
            modifier_at_end: m.modifierAtEnd,
          });
        });
      });
    }
  }

  // ---- ingredients and dismantle returns ----------------------------
  // A source that lists them itself (the wiki) is taken at its word;
  // otherwise the ingredients are what the slots say. Returns have one
  // source only, so a blueprint the wiki has not described has none.
  const replaceIngredients = new Map<string, EdgeRow[]>();
  const replaceDismantles = new Map<string, EdgeRow[]>();
  const known = (e: Omit<EdgeRow, 'blueprint_uuid'>) =>
    e.kind === 'resource'
      ? e.material_uuid !== null && snapshot.materials.has(e.material_uuid)
      : e.item_uuid !== null && snapshot.items.has(e.item_uuid);
  for (const bp of wanted) {
    if (!blueprintByUuid.has(bp.uuid)) continue;
    if (bp.ingredients) {
      const kept = bp.ingredients.filter(known);
      if (kept.length < bp.ingredients.length) incomplete.add(bp.uuid);
      replaceIngredients.set(
        bp.uuid,
        kept.map((e, i) => ({ ...e, blueprint_uuid: bp.uuid, ordinal: i })),
      );
    } else {
      const edges = fromSlots.get(bp.uuid);
      if (edges && edges.size > 0) replaceIngredients.set(bp.uuid, [...edges.values()]);
    }
    if (bp.dismantleReturns) {
      replaceDismantles.set(
        bp.uuid,
        bp.dismantleReturns.filter(known).map((e, i) => ({ ...e, blueprint_uuid: bp.uuid, ordinal: i })),
      );
    }
  }
  if (replaceIngredients.size > 0) {
    snapshot.ingredients = snapshot.ingredients
      .filter((e) => !replaceIngredients.has(e.blueprint_uuid))
      .concat(...replaceIngredients.values());
  }
  if (replaceDismantles.size > 0) {
    snapshot.dismantles = snapshot.dismantles
      .filter((e) => !replaceDismantles.has(e.blueprint_uuid))
      .concat(...replaceDismantles.values());
  }

  // ---- product stats ------------------------------------------------
  if (data.hasSlots) {
    snapshot.itemStats = [];
    for (const item of data.items) {
      if (!snapshot.items.has(item.uuid)) {
        result.droppedItemStats += 1;
        continue;
      }
      for (const r of item.stats) snapshot.itemStats.push({ item_uuid: item.uuid, ...r });
    }
  }

  // ---- where each blueprint comes from ------------------------------
  // The source's pools decide; the flags on the row (the wiki's, or the
  // source's own default flag) are a second opinion that can only lift
  // a blueprint to "now", never hide one.
  const defaults = new Set(wanted.filter((b) => b.isAvailableByDefault === true).map((b) => b.uuid));
  const flagged = (b: (typeof snapshot.blueprints)[number]) =>
    b.is_available_by_default || b.unlocking_missions_count > 0 || defaults.has(b.uuid);
  if (data.pools) {
    const rows = new Map<string, (typeof snapshot.rewardPools)[number]>();
    for (const pool of data.pools) {
      for (const uuid of pool.blueprintUuids) {
        if (!blueprintByUuid.has(uuid)) continue;
        const key = `${uuid}|${pool.name}`;
        const row = rows.get(key);
        if (row) row.current ||= pool.current;
        else {
          rows.set(key, {
            blueprint_uuid: uuid,
            pool_name: pool.name,
            pool_source: pool.source,
            current: pool.current,
          });
        }
      }
    }
    snapshot.rewardPools = [...rows.values()];
  } else {
    // nothing new is known: the pools the snapshot already holds stand
    snapshot.rewardPools = snapshot.rewardPools.filter((r) => blueprintByUuid.has(r.blueprint_uuid));
  }
  const best = new Map<string, SourceState>();
  for (const r of snapshot.rewardPools) {
    if (r.current) best.set(r.blueprint_uuid, 'now');
    else if (!best.has(r.blueprint_uuid)) best.set(r.blueprint_uuid, 'earlier');
  }
  for (const b of snapshot.blueprints) {
    b.source_state = flagged(b) ? 'now' : (best.get(b.uuid) ?? 'none');
  }

  for (const b of snapshot.blueprints) {
    // a source without slots says nothing about a missing ingredient
    // of a blueprint it did not list ingredients for
    if (data.hasSlots || replaceIngredients.has(b.uuid)) b.incomplete = incomplete.has(b.uuid);
    result.states[b.source_state ?? 'none'] += 1;
  }
  result.incomplete = snapshot.blueprints.filter((b) => b.incomplete).length;
  return result;
}
