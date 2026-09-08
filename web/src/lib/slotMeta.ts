/**
 * Per-slot property metadata: the slot's (first) affected property and
 * its modifier curve — the convention shared by the configurator's
 * preset cards, the wishlist ladders, and the stash's ingredient
 * columns. A slot may modify several properties; the headline is the
 * one the curated priorities (026) rank highest for the output's type
 * — the first one when the type has no entry.
 */
import { headlineKey, tierOf, type StatTier } from '@/lib/statPriority';
import type { SlotModifierRow, SlotRow } from '@/types/crafting';

export interface SlotMeta {
  /** the slot's headline property key (additive-vs-× lives on it) */
  key: string | null;
  /** the slot's headline property, for display */
  propName: string | null;
  /** its curated tier (026) — primary earns the ● mark */
  tier: StatTier;
  /** that property's modifier segments — the value curve */
  segs: SlotModifierRow[];
  /** how many DISTINCT properties the slot moves (a Riccite frame
   * moves all three recoil axes) — >1 earns the wishlist's * mark */
  movedKeyCount: number;
}

export function buildSlotMeta(
  blueprintUuid: string,
  slots: SlotRow[],
  modifiers: SlotModifierRow[],
  propNameByKey: Map<string, string>,
  /** the output item's type — picks the primary property as the headline */
  outputType: string | null = null,
): Map<number, SlotMeta> {
  const meta = new Map<number, SlotMeta>();
  for (const s of slots.filter((x) => x.blueprint_uuid === blueprintUuid)) {
    const mods = modifiers.filter(
      (m) => m.blueprint_uuid === blueprintUuid && m.slot_ordinal === s.ordinal,
    );
    const key = headlineKey(outputType, mods.map((m) => m.property_key));
    meta.set(s.ordinal, {
      key,
      propName: key ? (propNameByKey.get(key) ?? key) : null,
      tier: key ? tierOf(outputType, key) : 'tertiary',
      segs: key ? mods.filter((m) => m.property_key === key) : [],
      movedKeyCount: new Set(mods.map((m) => m.property_key)).size,
    });
  }
  return meta;
}
