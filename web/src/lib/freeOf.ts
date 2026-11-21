/**
 * Free stock (043), pure: THE answer to "how much of this holding may
 * leave" — asked today in five places by hand as quantity − reserved.
 *
 * Claims stay exact and add up (`locked`). When the holding's boxes
 * are known and not stale, the box question is asked ONCE, of the
 * sum: which boxes can leave while at least `locked` stays behind?
 * `free` is their fill; `bound` is the surplus pinned in a box a lock
 * holds (quantity − locked − free) — never claimed, never exposed, a
 * hint. Boxless, stale or piece-counted stock keeps the continuous
 * arithmetic verbatim, so nothing changes until boxes are known.
 *
 * A PARTIAL holding (043 v2: boxes sum below the quantity) is its
 * boxes plus an undescribed remainder. Holds land on the described
 * boxes first (user, 2026-11-21: a hold pinned to real boxes is
 * certain; one on undescribed stock is a promise about packaging
 * nobody has seen — if the remainder could fit better, scan it);
 * only a lock the boxes cannot absorb falls on the remainder. The
 * remainder is free by quantity after that, exposed as a quantity
 * line, never as a box.
 *
 * `splitBoxes` is the one primitive in both directions: a budget B
 * over boxes S (an expose budget, a cap ceiling) is the same split
 * with stay = sum(S) − B — what leaves fits under B, whole boxes.
 */
import { boxState, sumBoxes, toSpec, type BoxSpec } from '@/lib/boxes';
import { round3 } from '@/lib/quantity';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';

export interface FreeSplit {
  /** the exact claims, clamped to [0, quantity] */
  locked: number;
  /** what may leave */
  free: number;
  /** quantity − locked − free: stock sitting in a box a lock pins; 0 when continuous */
  bound: number;
  /** the split was decided by boxes */
  byBox: boolean;
  /** boxes that may leave (empty when continuous) */
  leaving: BoxSpec[];
  /** boxes that must stay (empty when continuous) */
  staying: BoxSpec[];
  /** 043 v2, partial holdings only: the SCU beyond the boxes, and how
   * much of it is free after the lock the boxes could not absorb */
  undescribed?: number;
  undescribedFree?: number;
}

export interface BoxSplit {
  staying: BoxSpec[];
  leaving: BoxSpec[];
  /** sum(staying) − stay: the surplus the boxes force; negative when
   * the boxes cannot cover the stay amount (everything stays) */
  excess: number;
}

/** one pickable box — a stack of `count` is `count` of these */
interface Unit {
  capacity: number;
  fill: number;
  milli: number;
}

/** the DP's cell budget (units × milli-SCU sums); above it the
 * greedy fallback answers — a few hundred boxes of a big hold */
export const DP_CELLS_MAX = 16_000_000;

const milliOf = (n: number): number => Math.round(n * 1000);

/** stacks → individually pickable units, largest first (stable) */
function expand(boxes: readonly BoxSpec[]): Unit[] {
  const sorted = [...boxes].sort((a, b) => b.capacity - a.capacity || b.fill - a.fill);
  const units: Unit[] = [];
  for (const b of sorted) {
    const fill = round3(b.fill);
    for (let i = 0; i < b.count; i++) units.push({ capacity: b.capacity, fill, milli: milliOf(fill) });
  }
  return units;
}

/** units → BoxSpec rows by (capacity, fill), largest first */
function regroup(units: readonly Unit[]): BoxSpec[] {
  const out = new Map<string, BoxSpec>();
  for (const u of units) {
    const key = `${u.capacity}:${u.milli}`;
    const row = out.get(key);
    if (row) row.count += 1;
    else out.set(key, { capacity: u.capacity, fill: u.fill, count: 1 });
  }
  return [...out.values()].sort((a, b) => b.capacity - a.capacity || b.fill - a.fill);
}

/**
 * Which boxes stay so that at least `stay` SCU stays: the subset with
 * the SMALLEST EXCESS over `stay`, ties to the FEWEST boxes, then to
 * the stable unit order — deterministic. 0/1 knapsack over milli-SCU
 * sums with a per-stage "used" matrix for an exact reconstruction;
 * past DP_CELLS_MAX a greedy largest-first fill answers instead.
 */
export function splitBoxes(boxes: readonly BoxSpec[], stay: number): BoxSplit {
  const units = expand(boxes);
  const total = units.reduce((acc, u) => acc + u.milli, 0);
  const need = Math.max(0, milliOf(stay));
  if (need <= 0) return { staying: [], leaving: regroup(units), excess: 0 };
  if (need >= total) {
    return { staying: regroup(units), leaving: [], excess: round3((total - need) / 1000) };
  }

  const picked = new Array<boolean>(units.length).fill(false);
  if (units.length * (total + 1) > DP_CELLS_MAX) {
    // greedy: largest boxes first until the stay amount is covered
    let sum = 0;
    for (let i = 0; i < units.length && sum < need; i++) {
      picked[i] = true;
      sum += units[i].milli;
    }
  } else {
    const INF = 0x3fffffff;
    const best = new Int32Array(total + 1).fill(INF);
    best[0] = 0;
    const used = new Uint8Array(units.length * (total + 1));
    for (let i = 0; i < units.length; i++) {
      const m = units[i].milli;
      const base = i * (total + 1);
      for (let s = total; s >= m; s--) {
        const via = best[s - m];
        if (via !== INF && via + 1 < best[s]) {
          best[s] = via + 1;
          used[base + s] = 1;
        }
      }
    }
    let target = need;
    while (target <= total && best[target] === INF) target++;
    let s = target;
    for (let i = units.length - 1; i >= 0 && s > 0; i--) {
      if (used[i * (total + 1) + s]) {
        picked[i] = true;
        s -= units[i].milli;
      }
    }
  }

  const staying = units.filter((_, i) => picked[i]);
  const leaving = units.filter((_, i) => !picked[i]);
  const stayMilli = staying.reduce((acc, u) => acc + u.milli, 0);
  return {
    staying: regroup(staying),
    leaving: regroup(leaving),
    excess: round3((stayMilli - need) / 1000),
  };
}

/**
 * The three numbers of a holding. Continuous (today's arithmetic,
 * verbatim) when no boxes are given, the boxes are over the quantity
 * (stale), or the list is empty; by box otherwise — a partial holding
 * by box for its boxes, by quantity for the remainder (043 v2).
 */
export function freeOf(
  quantity: number,
  locked: number,
  boxes?: readonly BoxSpec[] | null,
): FreeSplit {
  const q = Number(quantity);
  const lock = Math.min(Math.max(0, round3(locked)), round3(q));
  const continuous = (): FreeSplit => {
    const left = round3(q - locked);
    return { locked: lock, free: left > 0 ? left : 0, bound: 0, byBox: false, leaving: [], staying: [] };
  };
  if (!boxes || boxes.length === 0) return continuous();
  const state = boxState(q, boxes);
  if (state === 'over') return continuous();
  if (state === 'partial') {
    // boxes first, the remainder takes only what the boxes cannot
    const boxed = sumBoxes(boxes);
    const undescribed = round3(q - boxed);
    const lockOnBoxes = Math.min(lock, boxed);
    const lockOnRest = round3(lock - lockOnBoxes);
    const inner = freeOf(boxed, lockOnBoxes, boxes);
    const undescribedFree = Math.max(0, round3(undescribed - lockOnRest));
    return {
      locked: lock,
      free: round3(inner.free + undescribedFree),
      bound: inner.bound,
      byBox: true,
      leaving: inner.leaving,
      staying: inner.staying,
      undescribed,
      undescribedFree,
    };
  }
  if (lock <= 0) {
    return { locked: 0, free: round3(q), bound: 0, byBox: true, leaving: [...boxes], staying: [] };
  }
  if (lock >= round3(q)) {
    return { locked: lock, free: 0, bound: 0, byBox: true, leaving: [], staying: [...boxes] };
  }
  const split = splitBoxes(boxes, lock);
  const free = sumBoxes(split.leaving);
  return {
    locked: lock,
    free,
    bound: Math.max(0, round3(q - lock - free)),
    byBox: true,
    leaving: split.leaving,
    staying: split.staying,
  };
}

/**
 * The boxes whose fill is EXACTLY `take`, or null: a take typed as a
 * quantity that happens to be whole boxes (3 on 1 SCU boxes) is by box;
 * one that is not (2.5) is by quantity and leaves the boxes stale.
 */
export function wholeBoxTake(boxes: readonly BoxSpec[], take: number): BoxSpec[] | null {
  if (!(take > 0) || boxes.length === 0) return null;
  const total = sumBoxes(boxes);
  if (take > total + 0.0005) return null;
  const split = splitBoxes(boxes, round3(total - take));
  return split.excess === 0 && split.leaving.length > 0 ? split.leaving : null;
}

/**
 * The smallest set of boxes whose fill COVERS `take` (≥, smallest
 * excess, fewest boxes): what a hand-over of 0.682 means in boxes —
 * "that 0.682 box", or a full 1 SCU box when no partial fits. Empty
 * when the boxes cannot cover the take.
 */
export function boxesCovering(boxes: readonly BoxSpec[], take: number): BoxSpec[] {
  if (!(take > 0) || boxes.length === 0) return [];
  const split = splitBoxes(boxes, take);
  return split.excess < 0 ? [] : split.staying;
}

/** the holding_boxes rows per holding id — the shape useHoldingBoxes selects */
export type BoxRowsByHolding = ReadonlyMap<number, readonly HoldingBoxRow[]>;

/** freeOf for a ledger row: its claim from the map, its boxes from the
 * rows (SCU holdings only — pieces never have boxes) */
export function freeOfHolding(
  h: HoldingRow,
  claims: ReadonlyMap<number, number>,
  boxes?: BoxRowsByHolding,
): FreeSplit {
  const rows = h.unit === 'scu' ? boxes?.get(h.id) : undefined;
  return freeOf(Number(h.quantity), claims.get(h.id) ?? 0, rows?.map(toSpec));
}

/** holdings with a claim map taken out of them (rows left with
 * nothing drop out); box-aware when boxes are given, so a page's
 * "free stock only" view shows what can actually leave */
export function minusClaims(
  holdings: HoldingRow[],
  claims: ReadonlyMap<number, number>,
  boxes?: BoxRowsByHolding,
): HoldingRow[] {
  if (claims.size === 0) return holdings;
  return holdings.flatMap((h) => {
    const { free } = freeOfHolding(h, claims, boxes);
    return free > 0 ? [{ ...h, quantity: free }] : [];
  });
}
