/**
 * Org wishlist needs (022): the same requirements math the personal
 * wishlist runs — buildAllocEntries over a synthesized wishlist — but
 * fed by the org's own facts: preset SNAPSHOTS carried on the entry
 * (00073 — personal presets never cross RLS) and PLEDGES as the stock
 * the allocator reserves from. The result renders the personal card
 * widget verbatim: chevron ladders fill as pledges land, Σ mixes and
 * all. Every number is still a HINT (spec decision 7c) — the pledger
 * always types the final quantity.
 */
import type { OrgPledgeRow, OrgWishlistRow } from '@/lib/api/orgs';
import type { WishlistPreset } from '@/lib/api/wishlist';
import type { BlueprintRow, ItemRow, MaterialRow, SlotOptionRow, SlotRow } from '@/types/crafting';
import { round3 } from '@/lib/quantity';
import {
  allocateWishlist,
  type AllocEntry,
  type EntryAllocation,
  type StockRow,
} from '@/lib/wishlistAllocation';
import { buildAllocEntries, type StopsFor } from '@/lib/wishlistResolve';

export interface OrgNeedLine {
  subjectUuid: string;
  name: string;
  /** total the entry wants (qty per craft × count) */
  required: number;
  unit: 'scu' | 'count';
  /** the slot's quality floor (preset snapshot / preset-less default) */
  minQuality: number;
  /** the range top — equals minQuality for precise slots */
  maxQuality: number;
  /** required − every pledge on this entry+subject, any status
   * (a delivered box still fed the need) — never below zero */
  remaining: number;
}

export interface OrgEntryCard {
  row: OrgWishlistRow;
  /** the resolver's entry — slot defs with min/max/stops */
  alloc: AllocEntry;
  mode: 'precise' | 'range';
  presetName: string | null;
  outputItemUuid: string;
  outputName: string;
  /** pledges-as-stock: reserved/missing/steps for the chevron ladder */
  allocation: EntryAllocation;
  lines: OrgNeedLine[];
}

export interface OrgEntryNeeds {
  entryId: number;
  outputItemUuid: string;
  outputName: string;
  lines: OrgNeedLine[];
}

/** entry snapshots → the resolver's preset space: one synthetic preset
 * per entry, keyed by the entry's own id (never a default fallback) */
function snapshotPresets(entries: OrgWishlistRow[]): WishlistPreset[] {
  return entries
    .filter((e) => e.preset_mode !== null)
    .map((e) => ({
      id: e.id,
      item_uuid: '',
      name: e.preset_name ?? 'preset',
      is_default: false,
      mode: e.preset_mode!,
      values: new Map((e.preset_values ?? []).map((v) => [v.ordinal, { min: v.min, max: v.max }])),
    }));
}

export function orgWishlistCards(
  entries: OrgWishlistRow[],
  pledges: OrgPledgeRow[],
  blueprints: BlueprintRow[],
  slots: SlotRow[],
  options: SlotOptionRow[],
  items: ItemRow[],
  materials: MaterialRow[],
  stopsFor: StopsFor,
): OrgEntryCard[] {
  const itemName = new Map(items.map((i) => [i.uuid, i.name]));
  const rowById = new Map(entries.map((e) => [e.id, e]));
  const resolved = buildAllocEntries(
    {
      entries: entries.map((e) => ({
        id: e.id,
        blueprint_uuid: e.blueprint_uuid,
        preset_id: e.preset_mode !== null ? e.id : null,
        count: e.count,
        crafted_count: 0,
        last_crafted_at: null,
        archived_at: null,
        tier: e.tier,
        position: e.position,
        set_group: null, note: null, uex: false, uex_min_stock: null,
      })),
      offsets: [],
    },
    snapshotPresets(entries),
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

  return resolved.map((r) => {
    // pledges are entry-scoped stock: someone's iron for entry A never
    // fills entry B — so each entry allocates alone against its own
    const minBySubject = new Map<string, number>();
    for (const s of r.alloc.slots) {
      minBySubject.set(
        s.subjectUuid,
        Math.min(minBySubject.get(s.subjectUuid) ?? Infinity, s.min),
      );
    }
    const stock: StockRow[] = pledges
      .filter((p) => p.entry_id === r.alloc.id)
      .map((p) => ({
        id: p.id,
        subjectUuid: p.subject_uuid,
        // a quality-less pledge promised the need itself — count it at
        // the slot's floor (advisory, like every number here)
        quality: p.quality ?? minBySubject.get(p.subject_uuid) ?? 0,
        quantity: Number(p.quantity),
      }));
    const allocation = allocateWishlist([r.alloc], stock)[0];

    return {
      row: rowById.get(r.alloc.id)!,
      alloc: r.alloc,
      mode: r.mode,
      presetName: r.preset?.name ?? null,
      outputItemUuid: r.outputItemUuid,
      outputName: itemName.get(r.outputItemUuid) ?? '(unknown)',
      allocation,
      lines: r.alloc.slots.map((s) => {
        const required = round3(s.qtyPerUnit * r.alloc.count);
        const pledged = pledgedBy.get(`${r.alloc.id}:${s.subjectUuid}`) ?? 0;
        return {
          subjectUuid: s.subjectUuid,
          name: s.name,
          required,
          unit: s.unit,
          minQuality: s.min,
          maxQuality: s.max,
          remaining: Math.max(0, round3(required - pledged)),
        };
      }),
    };
  });
}

/** the lines-only view (notices, dialogs) — same resolution, less card */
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
  return orgWishlistCards(
    entries, pledges, blueprints, slots, options, items, materials, stopsFor,
  ).map((c) => ({
    entryId: c.row.id,
    outputItemUuid: c.outputItemUuid,
    outputName: c.outputName,
    lines: c.lines,
  }));
}
