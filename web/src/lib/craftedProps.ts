/**
 * The crafted properties of one owned unit (027): every property its
 * blueprint moves, evaluated at the unit's slot mix — exact per-slot
 * qualities when the craft recorded them, the flat average otherwise —
 * in curated priority order (026). The ship page shows these after a
 * stash part's name, the way the Stash quality column shows the prime.
 */
import { evaluatePiecewise, formatDelta, modifierDelta } from '@/lib/craftQuality';
import { orderByTier, tierOf, type StatTier } from '@/lib/statPriority';
import type { BlueprintRow, SlotModifierRow } from '@/types/crafting';

export interface CraftedProp {
  key: string;
  name: string;
  tier: StatTier;
  /** "+9.9%" or "+1 pip" */
  value: string;
}

export function craftedProps(
  itemUuid: string,
  itemType: string | null,
  quality: number | null,
  slotQualities: Map<number, number> | undefined,
  blueprints: readonly BlueprintRow[],
  modifiers: readonly SlotModifierRow[],
  propNames: Map<string, string>,
): CraftedProp[] {
  if (quality === null && !slotQualities?.size) return [];
  const bp = blueprints.find((b) => b.output_item_uuid === itemUuid);
  if (!bp) return [];
  const mods = modifiers.filter((m) => m.blueprint_uuid === bp.uuid);
  const props: CraftedProp[] = [];
  for (const key of new Set(mods.map((m) => m.property_key))) {
    const byKey = mods.filter((m) => m.property_key === key);
    let total = 0;
    let any = false;
    // per-slot deltas ADD across slots (the detail-page rule)
    for (const ordinal of new Set(byKey.map((m) => m.slot_ordinal))) {
      const q = slotQualities?.get(ordinal) ?? quality;
      if (q === null) continue;
      const v = evaluatePiecewise(
        byKey.filter((m) => m.slot_ordinal === ordinal),
        q,
      );
      if (v === null) continue;
      total += modifierDelta(key, v);
      any = true;
    }
    if (!any) continue;
    props.push({
      key,
      name: propNames.get(key) ?? key,
      tier: tierOf(itemType, key),
      value: formatDelta(key, total, 1),
    });
  }
  return orderByTier(itemType, props, (p) => p.key);
}
