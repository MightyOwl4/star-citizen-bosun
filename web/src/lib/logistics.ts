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

// ---- 069: amending a transit under way ---------------------------------

/** what the unload dialog collects per cargo line */
export interface UnloadPick {
  cargoId: number;
  /** what is aboard on this line */
  aboard: number;
  /** quantity to leave at the stop — 0 < take ≤ aboard */
  take: number;
  /** the boxes that leave, when part of the line goes BY BOX; a whole
   * line needs none (its boxes go along), and part of a line by
   * quantity has none (the line forgets its boxes) */
  boxes?: BoxSpec[];
}

export function unloadValid(p: UnloadPick): boolean {
  return p.take > 0 && p.take <= p.aboard + QTY_EPSILON;
}

/** the unload_transit(p_transit_id, p_location, p_lines) call (00124).
 * Everything aboard goes as `p_lines: null` — the server reads the
 * cargo itself, so a line added meanwhile is not left behind. */
export function unloadPayload(
  transitId: number,
  locationUuid: string,
  picks: readonly UnloadPick[] | null,
): { p_transit_id: number; p_location: string; p_lines: Array<Record<string, unknown>> | null } {
  return {
    p_transit_id: transitId,
    p_location: locationUuid,
    p_lines:
      picks === null
        ? null
        : picks.map((p) => ({
            cargo_id: p.cargoId,
            // a display-rounded "all of it" must not leave a crumb aboard
            quantity: Math.abs(p.take - p.aboard) <= QTY_EPSILON ? p.aboard : round3(p.take),
            ...(p.boxes && p.boxes.length > 0 && Math.abs(p.take - p.aboard) > QTY_EPSILON
              ? { boxes: p.boxes.map(toPayload) }
              : {}),
          })),
  };
}

/** the load_transit(p_transit_id, p_cargo) call (00124) */
export function loadPayload(
  transitId: number,
  picks: readonly TransitPick[],
): { p_transit_id: number; p_cargo: Array<Record<string, unknown>> } {
  return {
    p_transit_id: transitId,
    p_cargo: picks.map((p) => ({
      holding_id: p.holding.id,
      quantity: round3(p.take),
      ...(p.boxes && p.boxes.length > 0 ? { boxes: p.boxes.map(toPayload) } : {}),
    })),
  };
}
