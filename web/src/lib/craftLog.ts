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
