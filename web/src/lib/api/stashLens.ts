/**
 * Stash lens inputs (050): the one hook every stash-lens consumer
 * reads — the editor's preview, the Stash view-through, the share
 * sync, the UEX sync and the org sync. It composes queries the Stash,
 * Fleet and Locker pages already run; nothing is fetched twice.
 */
import { useMemo } from 'react';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useSlotModifiers,
} from '@/lib/api/crafting';
import { useFleetLoadouts } from '@/lib/api/fleet';
import { useLockerKits, useLockerSlots, wornKitOf } from '@/lib/api/locker';
import { useHoldings } from '@/lib/api/materials';
import { useHoldingSlotQualities } from '@/lib/api/stash';
import { lensExposure, type FreeStockRow, type LensExposure, type LensRuleSpec } from '@/lib/lensExposure';
import { linksByHolding } from '@/lib/loadout';
import { aggregateStash, type StashRow } from '@/lib/stash';
import { itemCategoryMap, stashLensStock } from '@/lib/stashLens';

export interface StashLensInputs {
  /** every input has answered — never compute (or write) before this */
  ready: boolean;
  /** free item stock: holdings minus mounted and worn units */
  stock: FreeStockRow[];
  /** the Stash page's rows (item × quality, stats) */
  rows: StashRow[];
  /** item uuid → category key, for category rules */
  categories: Map<string, string>;
}

const EMPTY_BRIDGE = new Map<string, string>();
const EMPTY: LensExposure = { exposed: [], withheld: [], trace: [], remaining: [] };

/** `enabled: false` mounts nothing heavy — a session with no stash
 * lens in play pays for none of this */
export function useStashLensInputs(versionId: number | null, enabled = true): StashLensInputs {
  const v = enabled ? versionId : null;
  const holdings = useHoldings();
  const items = useItems(v);
  const blueprints = useBlueprints(v);
  const slots = useBlueprintSlots(v);
  const modifiers = useSlotModifiers(v);
  const properties = useCraftingProperties(v);
  const slotQualities = useHoldingSlotQualities();
  const loadouts = useFleetLoadouts();
  const kits = useLockerKits();
  const lockerSlots = useLockerSlots();

  const ready =
    enabled &&
    v !== null &&
    [holdings, items, blueprints, slots, modifiers, properties, slotQualities, loadouts, kits, lockerSlots].every(
      (q) => q.data !== undefined,
    );

  return useMemo(() => {
    if (!ready) return { ready: false, stock: [], rows: [], categories: new Map() };
    // the claims: fleet ports and WORN rows. A stowed kit's link is a
    // preference, never a claim (046)
    const worn = wornKitOf(kits.data!);
    const wornRows = worn ? lockerSlots.data!.filter((s) => s.kit_id === worn.id) : [];
    const mounted = linksByHolding([...loadouts.data!, ...wornRows]);
    // …but the pieces a STORED kit lists are told apart, so a rule can
    // name them ("hide Stored kits")
    const stored = new Set(kits.data!.filter((k) => k.location_uuid !== null).map((k) => k.id));
    const kitted = linksByHolding(lockerSlots.data!.filter((s) => stored.has(s.kit_id)));
    return {
      ready: true,
      stock: stashLensStock(holdings.data!, mounted, items.data!, kitted),
      rows: aggregateStash(
        holdings.data!, items.data!, blueprints.data!, slots.data!, modifiers.data!, properties.data!,
        slotQualities.data!,
      ),
      categories: itemCategoryMap(items.data!, blueprints.data!),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready, holdings.data, items.data, blueprints.data, slots.data, modifiers.data, properties.data,
    slotQualities.data, loadouts.data, kits.data, lockerSlots.data,
  ]);
}

/** one stash lens's answer over prepared inputs (pure) — item subjects
 * have no commodity bridge */
export function stashExposure(rules: LensRuleSpec[] | null, inputs: StashLensInputs): LensExposure {
  if (!rules || !inputs.ready) return EMPTY;
  return lensExposure(rules, inputs.stock, EMPTY_BRIDGE, inputs.categories);
}

/** what one stash lens exposes right now */
export function useStashLensExposure(
  rules: LensRuleSpec[] | null,
  versionId: number | null,
): { exposure: LensExposure; inputs: StashLensInputs } {
  const inputs = useStashLensInputs(versionId, rules !== null);
  const exposure = useMemo(() => stashExposure(rules, inputs), [rules, inputs]);
  return { exposure, inputs };
}
