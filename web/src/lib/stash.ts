/**
 * Stash aggregation (pure): item holdings → table rows. One row per
 * (item, quality) across locations; gems stay out (they display under
 * Materials via the commodity bridge). Ingredients come from the
 * item's blueprint: each slot's headline property valued at the slot's
 * stored quality — or, absent stored rows, uniformly at the row's own
 * quality (manual adds record no slot mix).
 */
import { evaluatePiecewise, formatDelta, modifierDelta } from '@/lib/craftQuality';
import { patchOf } from '@/lib/patch';
import { buildSlotMeta } from '@/lib/slotMeta';
import { stashTypeOf } from '@/lib/stashLens';
import { primaryKeys, TIER_RANK, type StatTier } from '@/lib/statPriority';
import { round3 } from '@/lib/quantity';
import { DISMANTLE_QUALITY, SHOP_QUALITY } from '@/lib/specialTiers';
import { uniqueItemByCommodity } from '@/lib/wishlistAllocation';
import type {
  BlueprintRow,
  CraftingPropertyRow,
  ItemRow,
  SlotModifierRow,
  SlotRow,
} from '@/types/crafting';
import type { HoldingRow, HoldingSlotQualityRow } from '@/types/materials';

export interface StashEntry {
  holdingId: number;
  locationUuid: string;
  quantity: number;
}

export interface StashIngredient {
  slotOrdinal: number;
  propName: string | null;
  /** curated tier of the headline property (026) — primary wears the ● */
  tier: StatTier;
  /** the slot's quality — stored mix, else the row's own; null unknown */
  quality: number | null;
  /** the property's value at that quality, as "+5.66%" */
  valuePct: string | null;
}

/**
 * Whether a row's ingredient cells have anything to say. An item at
 * q500 (loot) or q0 (shop) was not crafted: its slots would all read
 * "0.0% @ q500", noise between the real crafts — so they stay empty.
 * A craft that merely averages there keeps its stats: its stored slot
 * mix differs from the row's quality.
 */
export function showsCraftStats(row: Pick<StashRow, 'quality' | 'ingredients'>): boolean {
  if (row.quality !== DISMANTLE_QUALITY && row.quality !== SHOP_QUALITY) return true;
  return row.ingredients.some((i) => i.quality !== null && i.quality !== row.quality);
}

export interface StashRow {
  key: string;
  itemUuid: string;
  /** the blueprint that crafts this item; null = not craftable */
  bpUuid: string | null;
  name: string;
  quality: number | null;
  type: string;
  subtype: string;
  classifier: string;
  grade: string;
  size: string;
  ingredients: StashIngredient[];
  /** the primary stat's total delta across the slots (026) — "+18.8%";
   * null when the type has no primary or no slot quality is known */
  primeStat: { name: string; pct: string } | null;
  count: number;
  entries: StashEntry[];
  /** patch identities of the aggregated holdings (016) — usually one;
   * merged stock recorded across patches shows them all */
  patches: string[];
  /** 051: this row is a SET, not an item — `itemUuid` is the set's id,
   * `count` its complete sets, `entries` one per place. Its pieces,
   * each with the crafted stats others may see */
  set?: {
    name: string;
    pieces: Array<{
      itemUuid: string;
      quality: number | null;
      name: string;
      stats: { prime: { name: string; pct: string } | null; lines: Array<{ name: string; pct: string }> } | null;
    }>;
  };
}

export interface CraftIngredient {
  ordinal: number;
  /** material or item uuid, as the slot option names it */
  subjectUuid: string;
  /** the configured (precise) quality — deduction matches it exactly */
  quality: number;
  required: number;
}

export interface DeductionTake {
  holdingId: number;
  take: number;
  /** what the holding drops to; 0 = the row goes away */
  remaining: number;
}

export interface DeductionPlan {
  ordinal: number;
  available: number;
  enough: boolean;
  takes: DeductionTake[];
}

/**
 * Plan the craft's material deductions (pure): per ingredient, which
 * holdings to drain and by how much. Stock matches on EXACT quality —
 * the configurator's precise value is what went into the fabricator.
 * Crafting is location-specific (2026-08-10, the game's rule): pass a
 * location and mats elsewhere count as non-existent; null plans over
 * everything (the "where could I craft" preview). Gem holdings live
 * under the commodity material's uuid while slots claim the gem ITEM
 * (the wishlist's bridge, applied identically). Smallest holdings
 * drain first: crafting consolidates the crumbs.
 */
export function planCraftDeductions(
  ingredients: CraftIngredient[],
  holdings: HoldingRow[],
  itemByCommodity: Map<string, string>,
  locationUuid: string | null = null,
): DeductionPlan[] {
  const subjectOf = (h: HoldingRow): string =>
    h.material_uuid !== null
      ? (itemByCommodity.get(h.material_uuid) ?? h.material_uuid)
      : h.item_uuid!;
  return ingredients.map((ing) => {
    const rows = holdings
      .filter(
        (h) =>
          h.quality === ing.quality &&
          subjectOf(h) === ing.subjectUuid &&
          (locationUuid === null || h.location_uuid === locationUuid),
      )
      .sort((a, b) => Number(a.quantity) - Number(b.quantity) || a.id - b.id);
    const available = round3(rows.reduce((acc, h) => acc + Number(h.quantity), 0));
    const takes: DeductionTake[] = [];
    let left = ing.required;
    for (const h of rows) {
      if (left <= 0) break;
      const qty = Number(h.quantity);
      const take = Math.min(qty, left);
      left = round3(left - take);
      takes.push({ holdingId: h.id, take, remaining: round3(qty - take) });
    }
    return { ordinal: ing.ordinal, available, enough: left <= 0, takes };
  });
}

/** The item pool the player can add or trade (012/033): the catalog
 * minus upstream dev artifacts and gem twins (gems live under
 * Materials via their commodity form). Same-name variants collapse to
 * ONE representative (the wiki lists a multitool once per pre-fitted
 * head, recolors share their label — the Wikelo rule): the
 * image-bearing row wins, then the shortest class (the base variant).
 * Held units on other uuids still render — only pickers shrink. */
export function tradableItems(items: ItemRow[]): ItemRow[] {
  const gems = new Set(uniqueItemByCommodity(items).values());
  const better = (a: ItemRow, b: ItemRow): boolean => {
    if ((a.image_url !== null) !== (b.image_url !== null)) return a.image_url !== null;
    return (a.class ?? '').length < (b.class ?? '').length;
  };
  const byName = new Map<string, ItemRow>();
  for (const i of items) {
    if (i.name === '(unnamed)' || i.name.includes('PLACEHOLDER') || gems.has(i.uuid)) continue;
    const cur = byName.get(i.name);
    if (!cur || better(i, cur)) byName.set(i.name, i);
  }
  return [...byName.values()];
}

export function aggregateStash(
  holdings: HoldingRow[],
  items: ItemRow[],
  blueprints: BlueprintRow[],
  slots: SlotRow[],
  modifiers: SlotModifierRow[],
  properties: CraftingPropertyRow[],
  slotQualities: HoldingSlotQualityRow[],
): StashRow[] {
  const itemsByUuid = new Map(items.map((i) => [i.uuid, i]));
  const bpByOutput = new Map(blueprints.map((b) => [b.output_item_uuid, b]));
  const propNameByKey = new Map(properties.map((p) => [p.key, p.name ?? p.key]));
  // gem items live under Materials — keep them out of the stash
  const gemUuids = new Set(uniqueItemByCommodity(items).values());

  const slotQ = new Map<number, Map<number, number>>();
  for (const r of slotQualities) {
    const rec = slotQ.get(r.holding_id) ?? new Map<number, number>();
    rec.set(r.slot_ordinal, r.quality);
    slotQ.set(r.holding_id, rec);
  }

  interface Group {
    itemUuid: string;
    quality: number | null;
    count: number;
    entries: StashEntry[];
    patches: Set<string>;
  }
  const groups = new Map<string, Group>();
  for (const h of holdings) {
    if (h.item_uuid === null || gemUuids.has(h.item_uuid)) continue;
    const key = `${h.item_uuid}|${h.quality ?? ''}`;
    const g = groups.get(key) ?? {
      itemUuid: h.item_uuid,
      quality: h.quality,
      count: 0,
      entries: [],
      patches: new Set<string>(),
    };
    g.count = round3(g.count + Number(h.quantity));
    g.entries.push({
      holdingId: h.id,
      locationUuid: h.location_uuid,
      quantity: Number(h.quantity),
    });
    if (h.recorded_build) g.patches.add(patchOf(h.recorded_build));
    groups.set(key, g);
  }

  return [...groups.entries()]
    .map(([key, g]) => {
      const item = itemsByUuid.get(g.itemUuid);
      const bp = bpByOutput.get(g.itemUuid) ?? null;
      let ingredients: StashIngredient[] = [];
      let primeStat: StashRow['primeStat'] = null;
      if (bp) {
        const meta = buildSlotMeta(bp.uuid, slots, modifiers, propNameByKey, item?.type ?? null);
        // stored slot mix, from the first holding that recorded one
        // (rows in a group share the same average quality; when the
        // craft flow lands, merges will keep these consistent)
        const stored = g.entries
          .map((e) => slotQ.get(e.holdingId))
          .find((m) => m !== undefined);
        // tier order (026) — the ingredient that moves the primary
        // stat leads; slot order breaks ties
        ingredients = [...meta.entries()]
          .sort(([a, ma], [b, mb]) => TIER_RANK[ma.tier] - TIER_RANK[mb.tier] || a - b)
          .map(([ordinal, m]) => {
            const quality = stored?.get(ordinal) ?? g.quality;
            const mult =
              quality !== null && m.segs.length > 0
                ? evaluatePiecewise(m.segs, quality)
                : null;
            return {
              slotOrdinal: ordinal,
              propName: m.propName,
              tier: m.tier,
              quality,
              valuePct: mult === null ? null : formatDelta(m.key, modifierDelta(m.key, mult), 1),
            };
          });
        // the primary stat's total: per-slot deltas ADD (detail-page rule)
        const primary = primaryKeys(item?.type ?? null)[0];
        if (primary) {
          let total = 0;
          let any = false;
          for (const [ordinal] of meta) {
            const quality = stored?.get(ordinal) ?? g.quality;
            const segs = modifiers.filter(
              (m) => m.blueprint_uuid === bp.uuid && m.slot_ordinal === ordinal && m.property_key === primary,
            );
            if (quality === null || segs.length === 0) continue;
            const mult = evaluatePiecewise(segs, quality);
            if (mult === null) continue;
            total += modifierDelta(primary, mult);
            any = true;
          }
          if (any) {
            primeStat = { name: propNameByKey.get(primary) ?? primary, pct: formatDelta(primary, total, 1) };
          }
        }
      }
      return {
        key,
        itemUuid: g.itemUuid,
        bpUuid: bp?.uuid ?? null,
        name: item?.name ?? '(unknown item)',
        quality: g.quality,
        ...stashTypeOf(item, bp),
        classifier: item?.classifier ?? '—',
        grade: item?.grade ?? '—',
        size: item?.size !== null && item?.size !== undefined ? String(item.size) : '—',
        ingredients,
        primeStat,
        count: g.count,
        entries: g.entries,
        patches: [...g.patches].sort(),
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        (b.quality ?? -1) - (a.quality ?? -1),
    );
}
