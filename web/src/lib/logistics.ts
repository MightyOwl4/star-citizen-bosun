/**
 * Logistics helpers (pure — unit tested): validating what a transit
 * takes from holdings at the origin, planning the holdings decrement,
 * and converting refinery yields into transit cargo.
 */
import type { HoldingRow, RefineryYieldRow, TransitCargoRow } from '@/types/materials';
import { toPayload, type BoxSpec } from '@/lib/boxes';
import { round3 } from '@/lib/quantity';

/** What the new-transit dialog collects per holdings row at the origin. */
export interface TransitPick {
  holding: HoldingRow;
  /** quantity to load — must satisfy 0 < take ≤ held */
  take: number;
  /** 043: the boxes that leave, when the load is BY BOX (their fill is
   * the take); absent = by quantity, the origin's boxes go stale */
  boxes?: BoxSpec[];
}

export interface TransitHead {
  means: 'personal' | 'ship';
  carrier: string;
  originUuid: string;
  destinationUuid: string;
}

/** the start_transit(p_head, p_cargo) call (00083), one transaction:
 * the server copies each holding's identity into the cargo, inserts
 * the boxes and shrinks the origin */
export function startTransitPayload(
  head: TransitHead,
  picks: readonly TransitPick[],
): { p_head: Record<string, string>; p_cargo: Array<Record<string, unknown>> } {
  return {
    p_head: {
      means: head.means,
      carrier: head.carrier,
      origin_uuid: head.originUuid,
      destination_uuid: head.destinationUuid,
    },
    p_cargo: picks.map((p) => ({
      holding_id: p.holding.id,
      quantity: round3(p.take),
      ...(p.boxes && p.boxes.length > 0 ? { boxes: p.boxes.map(toPayload) } : {}),
    })),
  };
}

export type CargoDraft = Omit<TransitCargoRow, 'id' | 'transit_id'>;


// half a centi-SCU of tolerance: display-rounded takes (3.64) must
// validate against raw stored floats (3.6399999…)
const QTY_EPSILON = 0.005;

export function pickValid(p: TransitPick): boolean {
  return p.take > 0 && p.take <= Number(p.holding.quantity) + QTY_EPSILON;
}

export function cargoFromPicks(picks: TransitPick[]): CargoDraft[] {
  return picks.map((p) => ({
    material_uuid: p.holding.material_uuid,
    item_uuid: p.holding.item_uuid,
    quality: p.holding.quality,
    quantity: round3(p.take),
    unit: p.holding.unit,
    recorded_build: p.holding.recorded_build,
  }));
}

/**
 * The holdings-side effect of loading a transit: partial takes shrink
 * the row, full takes delete it (null quantity = delete).
 */
export function planHoldingDecrements(
  picks: TransitPick[],
): Array<{ id: number; quantity: number | null }> {
  return picks.map((p) => {
    const rest = round3(Number(p.holding.quantity) - p.take);
    return { id: p.holding.id, quantity: rest > 0 ? rest : null };
  });
}

/** Refinery yields ride as material cargo, cSCU ÷ 100 → SCU. */
export function cargoFromYields(
  yields: RefineryYieldRow[],
  recordedBuild: string,
): CargoDraft[] {
  return yields.map((y) => ({
    material_uuid: y.material_uuid,
    item_uuid: null,
    quality: y.quality,
    quantity: round3(y.yield_cscu / 100),
    unit: 'scu',
    recorded_build: recordedBuild,
  }));
}
