/**
 * Wishlist entry resolution (pure): wishlist rows + presets + catalog
 * → the allocation engine's AllocEntry[]. Extracted from WishlistPage
 * so the Materials page can compute the same reservations without a
 * second, drifting copy of the rules (preset fallback = the T3
 * baseline; tier stops keyed by the RAW ore; per-slot offsets 00034).
 */
import { displayMaterialName } from '@/lib/elementCodes';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import { DISMANTLE_QUALITY, specialsByMaterial } from '@/lib/specialTiers';
import {
  uniqueItemByCommodity,
  type AllocEntry,
  type AllocSlot,
  type EntryAllocation,
  type StockRow,
} from '@/lib/wishlistAllocation';
import type {
  WishlistData,
  WishlistPreset,
} from '@/lib/api/wishlist';
import type {
  BlueprintRow,
  ItemRow,
  MaterialRow,
  SlotOptionRow,
  SlotRow,
} from '@/types/crafting';
import type { HoldingRow, QualityTierRow } from '@/types/materials';

export interface SlotStops {
  /** allocation click stops, ascending — gradation constants plus the
   * q500 dismantle stop where the material can have it (018) */
  stops: number[];
  /** the index-3 gradation/curated constant — the preset-less baseline.
   * Carried explicitly: it must NOT shift when 500 joins `stops`. */
  t3: number | null;
}

export type StopsFor = (subjectUuid: string, isItem: boolean) => SlotStops;

/** Tier stops keyed by the RAW ore (the configurator's linkage), with
 * the curated vocab polyfilling materials the wiki has no GRADATION
 * tiers for, and the q500 dismantle stop woven in (018). */
export function makeStopsFor(
  allTiers: QualityTierRow[],
  materials: MaterialRow[],
  items: ItemRow[],
): StopsFor {
  const byMaterial = new Map<string, Array<{ index: number; value: number }>>();
  for (const t of allTiers) {
    if (t.kind !== 'gradation') continue;
    const list = byMaterial.get(t.material_uuid) ?? [];
    list.push({ index: t.tier_index, value: t.quality_value });
    byMaterial.set(t.material_uuid, list);
  }
  const specials = specialsByMaterial(allTiers, materials);
  const rawByRefined = new Map(
    materials
      .filter((m) => m.refines_to_uuid !== null)
      .map((m) => [m.refines_to_uuid!, m.uuid]),
  );
  const commodityByItem = new Map(
    items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
  );
  const materialsByUuid = new Map(materials.map((m) => [m.uuid, m]));
  return (subjectUuid, isItem) => {
    const commodity = isItem ? commodityByItem.get(subjectUuid) : undefined;
    const uuid = commodity ?? subjectUuid;
    const raw = rawByRefined.get(uuid);
    let ladder = byMaterial.get(raw ?? uuid);
    if (!ladder || ladder.length === 0) {
      const name = materialsByUuid.get(uuid)?.name;
      ladder = (name ? curatedQualityTiers(name) : null) ?? [];
    }
    const dismantle = [uuid, raw].some(
      (u) => u !== undefined && specials.get(u)?.dismantle,
    );
    const stops = [
      ...new Set([
        ...ladder.map((t) => t.value),
        ...(dismantle ? [DISMANTLE_QUALITY] : []),
      ]),
    ].sort((a, b) => a - b);
    return { stops, t3: ladder.find((t) => t.index === 3)?.value ?? null };
  };
}

export interface ResolvedAllocEntry {
  alloc: AllocEntry;
  outputItemUuid: string;
  preset: WishlistPreset | null;
  presetGone: boolean;
  mode: 'precise' | 'range';
}

export function buildAllocEntries(
  wishlist: WishlistData,
  presets: WishlistPreset[],
  blueprints: BlueprintRow[],
  slots: SlotRow[],
  options: SlotOptionRow[],
  items: ItemRow[],
  materials: MaterialRow[],
  stopsFor: StopsFor,
): ResolvedAllocEntry[] {
  const itemsByUuid = new Map(items.map((i) => [i.uuid, i]));
  const materialsByUuid = new Map(materials.map((m) => [m.uuid, m]));
  const presetById = new Map(presets.map((p) => [p.id, p]));
  const defaultByItem = new Map(
    presets.filter((p) => p.is_default).map((p) => [p.item_uuid, p]),
  );
  // per-SLOT offsets (00034) — ordinal-keyed within the entry
  const offsetsByEntry = new Map<number, Map<number, number>>();
  for (const o of wishlist.offsets) {
    const rec = offsetsByEntry.get(o.entry_id) ?? new Map<number, number>();
    rec.set(o.slot_ordinal, o.priority_offset);
    offsetsByEntry.set(o.entry_id, rec);
  }

  return wishlist.entries.flatMap((row) => {
    const bp = blueprints.find((b) => b.uuid === row.blueprint_uuid);
    if (!bp) return [];
    // fulfilment (00037): only the remaining wish allocates; a closed
    // entry (nothing remaining) reserves nothing and drops out here —
    // the wishlist renders it from the raw rows as the crafted log
    const remaining = row.count - row.crafted_count;
    if (remaining <= 0) return [];
    const linked = row.preset_id !== null ? (presetById.get(row.preset_id) ?? null) : null;
    const preset = linked ?? defaultByItem.get(bp.output_item_uuid) ?? null;
    const presetGone = row.preset_id !== null && linked === null;
    const mode: 'precise' | 'range' = preset?.mode ?? 'precise';

    const allocSlots: AllocSlot[] = slots
      .filter((s) => s.blueprint_uuid === bp.uuid)
      .sort((a, b) => a.ordinal - b.ordinal)
      .flatMap((s) => {
        const option =
          options.find(
            (o) => o.blueprint_uuid === bp.uuid && o.slot_ordinal === s.ordinal,
          ) ?? null;
        if (!option) return [];
        const subjectUuid = option.material_uuid ?? option.item_uuid!;
        const isItem = option.material_uuid === null;
        const { stops, t3: t3Constant } = stopsFor(subjectUuid, isItem);
        const minQuality = option.min_quality ?? 0;
        // preset value → precise or [min,max]; fallback = the T3
        // baseline (the configurator's default) — carried explicitly,
        // never positional (a q500 stop would shift stops[3])
        const v = preset?.values.get(s.ordinal);
        const t3 = t3Constant ?? stops[stops.length - 1] ?? 500;
        const lo = Math.max(minQuality, v?.min ?? t3);
        const hi = mode === 'range' && v?.max != null ? Math.max(lo, v.max) : lo;
        const name = isItem
          ? (itemsByUuid.get(subjectUuid)?.name ?? '(unknown)')
          : displayMaterialName(materialsByUuid.get(subjectUuid)?.name ?? '(unknown)');
        return [
          {
            ordinal: s.ordinal,
            subjectUuid,
            name,
            qtyPerUnit: option.quantity,
            unit: option.kind === 'item' ? ('count' as const) : ('scu' as const),
            min: lo,
            max: hi,
            stops,
            offset: offsetsByEntry.get(row.id)?.get(s.ordinal) ?? 0,
          },
        ];
      });

    return [
      {
        alloc: {
          id: row.id,
          tier: row.tier,
          position: row.position,
          count: remaining,
          slots: allocSlots,
        },
        outputItemUuid: bp.output_item_uuid,
        preset,
        presetGone,
        mode,
      },
    ];
  });
}

/** Holdings → the allocator's stock space: gem holdings live under the
 * commodity material's uuid while blueprint slots claim the gem ITEM —
 * re-key them or the allocator never sees them. */
export function holdingsToStock(holdings: HoldingRow[], items: ItemRow[]): StockRow[] {
  const itemByCommodity = uniqueItemByCommodity(items);
  return holdings.map((h) => ({
    id: h.id,
    subjectUuid:
      h.material_uuid !== null
        ? (itemByCommodity.get(h.material_uuid) ?? h.material_uuid)
        : h.item_uuid!,
    quality: h.quality,
    quantity: Number(h.quantity),
  }));
}

/** Total reserved per holding row, across every entry and slot. */
export function reservedByHolding(allocations: EntryAllocation[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const a of allocations) {
    for (const s of a.slots) {
      for (const r of s.reserved) {
        out.set(r.holdingId, (out.get(r.holdingId) ?? 0) + r.qty);
      }
    }
  }
  return out;
}
