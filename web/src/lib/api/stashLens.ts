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
import { useStashSets } from '@/lib/api/stashSets';
import { lensExposure, type FreeStockRow, type LensExposure, type LensRuleSpec } from '@/lib/lensExposure';
import { linksByHolding } from '@/lib/loadout';
import { aggregateStash, type StashRow } from '@/lib/stash';
import {
  itemCategoryMap, kittedByHolding, SET_CATEGORY, setStashRow, stashFreeUnits, stockOfUnits,
} from '@/lib/stashLens';
import { inSetsByLine, standSets, type SetStanding } from '@/lib/stashSets';

export interface StashLensInputs {
  /** every input has answered — never compute (or write) before this */
  ready: boolean;
  /** free item stock: holdings minus mounted and worn units */
  stock: FreeStockRow[];
  /** the Stash page's rows (item × quality, stats) */
  rows: StashRow[];
  /** item uuid → category key, for category rules (051: a set's id →
   * "All sets") */
  categories: Map<string, string>;
  /** 051: every set's standing, complete or not */
  standings: SetStanding[];
  /** 051: units per line (`item|quality`) standing in complete sets */
  inSets: Map<string, number>;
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
  const sets = useStashSets();

  const ready =
    enabled &&
    v !== null &&
    [holdings, items, blueprints, slots, modifiers, properties, slotQualities, loadouts, kits, lockerSlots, sets].every(
      (q) => q.data !== undefined,
    );

  return useMemo(() => {
    if (!ready) return { ready: false, stock: [], rows: [], categories: new Map(), standings: [], inSets: new Map() };
    // the claims: fleet ports and WORN rows. A stowed kit's link is a
    // preference, never a claim (046)
    const worn = wornKitOf(kits.data!);
    const wornRows = worn ? lockerSlots.data!.filter((s) => s.kit_id === worn.id) : [];
    const mounted = linksByHolding([...loadouts.data!, ...wornRows]);
    // …but the pieces a STORED kit lists are told apart, so a rule can
    // name them ("hide Stored kits")
    const kitted = kittedByHolding(kits.data!, lockerSlots.data!, holdings.data!);
    const units = stashFreeUnits(holdings.data!, mounted, items.data!, kitted);
    // 051: complete sets stand as lines of their own
    const stood = standSets(sets.data!, units);
    const pieceRows = aggregateStash(
      holdings.data!, items.data!, blueprints.data!, slots.data!, modifiers.data!, properties.data!,
      slotQualities.data!,
    );
    const categories = itemCategoryMap(items.data!, blueprints.data!);
    for (const s of sets.data!) categories.set(s.id, SET_CATEGORY);
    return {
      ready: true,
      stock: stockOfUnits(units, stood),
      rows: [
        ...stood.standings.filter((s) => s.complete > 0).map((s) => setStashRow(s, pieceRows)),
        ...pieceRows,
      ],
      categories,
      standings: stood.standings,
      inSets: inSetsByLine(units, stood.taken),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready, holdings.data, items.data, blueprints.data, slots.data, modifiers.data, properties.data,
    slotQualities.data, loadouts.data, kits.data, lockerSlots.data, sets.data,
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
