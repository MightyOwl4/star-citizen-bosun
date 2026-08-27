/**
 * Craft log derivations (029, pure). The log persists qualities only;
 * what a craft consumed comes from the versioned recipe at those
 * qualities — the same list serves the expand table and the refund
 * an undo hands back to the stash.
 */
import type { CraftLogRow, CraftLogSlot, Refund } from '@/lib/api/craftLog';
import { patchOf } from '@/lib/patch';
import type { MaterialRow, SlotOptionRow } from '@/types/crafting';

export interface CraftIngredientLine {
  ordinal: number;
  /** the material (or item) the slot consumed */
  subjectUuid: string;
  name: string;
  quality: number;
  quantity: number;
  unit: 'scu' | 'count';
}

/**
 * One line per slot: the recorded material when the slot names one,
 * else the slot's first option (recipes without alternatives). Slots
 * the recipe no longer has (catalog drift) are skipped.
 */
export function craftIngredients(
  row: Pick<CraftLogRow, 'blueprint_uuid' | 'slots' | 'quality'>,
  options: readonly SlotOptionRow[],
  materialsByUuid: Map<string, MaterialRow>,
  itemNameOf: (uuid: string) => string | undefined = () => undefined,
): CraftIngredientLine[] {
  const lines: CraftIngredientLine[] = [];
  for (const slot of row.slots) {
    const forSlot = options.filter(
      (o) => o.blueprint_uuid === row.blueprint_uuid && o.slot_ordinal === slot.ordinal,
    );
    if (forSlot.length === 0) continue;
    const chosen =
      forSlot.find((o) => slot.material_uuid && (o.material_uuid === slot.material_uuid || o.item_uuid === slot.material_uuid)) ??
      forSlot[0];
    const subjectUuid = chosen.material_uuid ?? chosen.item_uuid;
    if (!subjectUuid) continue;
    const mat = materialsByUuid.get(subjectUuid);
    lines.push({
      ordinal: slot.ordinal,
      subjectUuid,
      name: mat?.name ?? itemNameOf(subjectUuid) ?? '(unknown)',
      quality: slot.quality ?? row.quality ?? 0,
      quantity: chosen.quantity,
      unit: mat?.unit ?? 'count',
    });
  }
  return lines.sort((a, b) => a.ordinal - b.ordinal);
}

/** the refund an undo hands back — material lines only (items in
 * slots are rare and stay where they are) */
export function refundsFor(lines: readonly CraftIngredientLine[], materialsByUuid: Map<string, MaterialRow>): Refund[] {
  return lines
    .filter((l) => materialsByUuid.has(l.subjectUuid))
    .map((l) => ({ materialUuid: l.subjectUuid, quality: l.quality, quantity: l.quantity, unit: l.unit }));
}

/** the average of a recorded mix, for rows without a stored quality */
export function mixAverage(slots: readonly CraftLogSlot[]): number | null {
  if (slots.length === 0) return null;
  return Math.round(slots.reduce((a, s) => a + s.quality, 0) / slots.length);
}

export function craftPatch(row: Pick<CraftLogRow, 'recorded_build'>): string {
  return row.recorded_build ? patchOf(row.recorded_build) : '(unknown)';
}

/** rows in log order with a patch separator flag, like the trade log */
export function withPatchBreaks<T extends Pick<CraftLogRow, 'recorded_build'>>(
  rows: readonly T[],
): Array<{ row: T; patchBreak: string | null }> {
  const patches = new Set(rows.map(craftPatch));
  const multi = patches.size > 1;
  return rows.map((row, i) => {
    const p = craftPatch(row);
    const prev = i > 0 ? craftPatch(rows[i - 1]) : null;
    return { row, patchBreak: multi && p !== prev ? p : null };
  });
}

export interface CraftBatch {
  key: string;
  /** newest first, as listed */
  rows: CraftLogRow[];
}

const dayOf = (iso: string): string => iso.slice(0, 10);
const mixKey = (slots: readonly CraftLogSlot[]): string =>
  [...slots]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((s) => `${s.ordinal}:${s.quality}:${s.material_uuid ?? ''}`)
    .join(',');

/**
 * Fold crafts into batches in the browser (user call 2026-08-27: no
 * batch entity in the DB). The crafts of one wishlist entry are one
 * batch; free crafts batch by recipe + identical slot mix + day.
 * Order follows the first (newest) row of each batch.
 */
export function batchCrafts(rows: readonly CraftLogRow[]): CraftBatch[] {
  const by = new Map<string, CraftBatch>();
  for (const r of rows) {
    const key =
      r.wishlist_entry_id !== null
        ? `entry:${r.wishlist_entry_id}`
        : `free:${r.blueprint_uuid}|${mixKey(r.slots)}|${dayOf(r.crafted_at)}`;
    const b = by.get(key);
    if (b) b.rows.push(r);
    else by.set(key, { key, rows: [r] });
  }
  return [...by.values()];
}

/** totals per (subject, quality) across the units of a batch */
export function sumIngredients(perUnit: readonly (readonly CraftIngredientLine[])[]): CraftIngredientLine[] {
  const by = new Map<string, CraftIngredientLine>();
  for (const lines of perUnit) {
    for (const l of lines) {
      const k = `${l.subjectUuid}:${l.quality}`;
      const cur = by.get(k);
      if (cur) cur.quantity = Math.round((cur.quantity + l.quantity) * 100) / 100;
      else by.set(k, { ...l });
    }
  }
  return [...by.values()].sort((a, b) => a.ordinal - b.ordinal || b.quality - a.quality);
}
