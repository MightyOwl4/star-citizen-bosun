/**
 * Per-slot property metadata: the slot's (first) affected property and
 * its modifier curve — the convention shared by the configurator's
 * preset cards, the wishlist ladders, and the stash's ingredient
 * columns. A slot may modify several properties; the FIRST one is the
 * headline the UI leads with.
 */
import type { SlotModifierRow, SlotRow } from '@/types/crafting';

export interface SlotMeta {
  /** the slot's (first) affected property, for display */
  propName: string | null;
  /** that property's modifier segments — the value curve */
  segs: SlotModifierRow[];
}

export function buildSlotMeta(
  blueprintUuid: string,
  slots: SlotRow[],
  modifiers: SlotModifierRow[],
  propNameByKey: Map<string, string>,
): Map<number, SlotMeta> {
  const meta = new Map<number, SlotMeta>();
  for (const s of slots.filter((x) => x.blueprint_uuid === blueprintUuid)) {
    const mods = modifiers.filter(
      (m) => m.blueprint_uuid === blueprintUuid && m.slot_ordinal === s.ordinal,
    );
    const key = mods[0]?.property_key ?? null;
    meta.set(s.ordinal, {
      propName: key ? (propNameByKey.get(key) ?? key) : null,
      segs: key ? mods.filter((m) => m.property_key === key) : [],
    });
  }
  return meta;
}
