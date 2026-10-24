/**
 * Org wishlist needs (022): the same requirements math the personal
 * wishlist runs — buildAllocEntries over a synthesized wishlist — but
 * the output is advisory arithmetic for the pledge dialog, not an
 * allocation: per entry, what materials the blueprint wants at the
 * curated baseline qualities, and how much of each is still unpledged.
 * Every number here is a HINT (spec decision 7c) — the pledger always
 * types the final quantity.
 */
import type { OrgPledgeRow, OrgWishlistRow } from '@/lib/api/orgs';
import type { BlueprintRow, ItemRow, MaterialRow, SlotOptionRow, SlotRow } from '@/types/crafting';
import { round3 } from '@/lib/quantity';
import { buildAllocEntries, type StopsFor } from '@/lib/wishlistResolve';

export interface OrgNeedLine {
  subjectUuid: string;
  name: string;
  /** total the entry wants (qty per craft × count) */
  required: number;
  unit: 'scu' | 'count';
  /** the slot's quality floor (curated baseline / preset-less default) */
  minQuality: number;
  /** required − every pledge on this entry+subject, any status
   * (a delivered box still fed the need) — never below zero */
  remaining: number;
}

export interface OrgEntryNeeds {
  entryId: number;
  outputItemUuid: string;
  outputName: string;
  lines: OrgNeedLine[];
}

export function orgEntryNeeds(
  entries: OrgWishlistRow[],
  pledges: OrgPledgeRow[],
  blueprints: BlueprintRow[],
  slots: SlotRow[],
  options: SlotOptionRow[],
  items: ItemRow[],
  materials: MaterialRow[],
  stopsFor: StopsFor,
): OrgEntryNeeds[] {
  const itemName = new Map(items.map((i) => [i.uuid, i.name]));
  // the personal resolver, fed a synthesized wishlist: no presets, no
  // offsets, nothing crafted yet
  const resolved = buildAllocEntries(
    {
      entries: entries.map((e) => ({
        id: e.id,
        blueprint_uuid: e.blueprint_uuid,
        preset_id: null,
        count: e.count,
        crafted_count: 0,
        last_crafted_at: null,
        archived_at: null,
        tier: e.tier,
        position: e.position,
        set_group: null,
      })),
      offsets: [],
    },
    [],
    blueprints,
    slots,
    options,
    items,
    materials,
    stopsFor,
  );

  const pledgedBy = new Map<string, number>();
  for (const p of pledges) {
    const key = `${p.entry_id}:${p.subject_uuid}`;
    pledgedBy.set(key, round3((pledgedBy.get(key) ?? 0) + Number(p.quantity)));
  }

  return resolved.map((r) => ({
    entryId: r.alloc.id,
    outputItemUuid: r.outputItemUuid,
    outputName: itemName.get(r.outputItemUuid) ?? '(unknown)',
    lines: r.alloc.slots.map((s) => {
      const required = round3(s.qtyPerUnit * r.alloc.count);
      const pledged = pledgedBy.get(`${r.alloc.id}:${s.subjectUuid}`) ?? 0;
      return {
        subjectUuid: s.subjectUuid,
        name: s.name,
        required,
        unit: s.unit,
        minQuality: s.min,
        remaining: Math.max(0, round3(required - pledged)),
      };
    }),
  }));
}
