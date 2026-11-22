/**
 * Boxes (042), pure: the container rows under a material holding.
 *
 * The game stores a material as boxes — 1/2/4/8/16/24/32 SCU each,
 * filled to some fraction, identical boxes stacked on one slot (a
 * refinery hands over "3 × 4 SCU"). The ledger keeps the total in
 * holdings.quantity; holding_boxes describes it. THE STATE IS DERIVED
 * from the same two numbers (043 v2): `exact` when the boxes add up
 * to the quantity; `partial` when they sum to LESS — stock was added
 * with unknown boxing (refinery output, a trade in, a transit landing
 * on stock that was there) and the known boxes are still true, the
 * difference being the undescribed amount; `over` when they sum to
 * MORE — something left or was consumed without naming boxes (a
 * typed take, a sale, a craft), so some box changed and nobody knows
 * which: by quantity until the next scan. Only `over` is "stale". No
 * row has an "empty" state — absence of rows means unboxed.
 */
import vocab from '../../../shared/vocab/box-capacities.json';
import { formatQty, round3 } from '@/lib/quantity';
import type { HoldingBoxRow } from '@/types/materials';

/** the closed set of box sizes, ascending (shared/vocab/box-capacities.json) */
export const CAPACITIES: readonly number[] = vocab.capacities_scu;

/** one box line as the editor holds it (count × capacity, each at fill) */
export interface BoxSpec {
  capacity: number;
  fill: number;
  count: number;
}

export const isCapacity = (n: number): boolean => CAPACITIES.includes(n);

export const fillIsFull = (b: Pick<BoxSpec, 'capacity' | 'fill'>): boolean =>
  Math.abs(b.fill - b.capacity) < 0.0005;

/** total SCU the boxes describe (what the RPCs set the holding to) */
export function sumBoxes(rows: readonly BoxSpec[]): number {
  return round3(rows.reduce((acc, b) => acc + b.count * round3(b.fill), 0));
}

export type BoxState = 'none' | 'exact' | 'partial' | 'over';

/**
 * The description's state against the holding (043 v2). A tolerance
 * of half a milli-SCU absorbs float dust; the server rounds both
 * sides to 3 places so a true match is exact.
 */
export function boxState(quantity: number, rows: readonly BoxSpec[]): BoxState {
  if (rows.length === 0) return 'none';
  const diff = round3(quantity) - sumBoxes(rows);
  if (Math.abs(diff) < 0.0005) return 'exact';
  return diff > 0 ? 'partial' : 'over';
}

/** the SCU a partial holding carries beyond its boxes; 0 otherwise */
export function undescribedOf(quantity: number, rows: readonly BoxSpec[]): number {
  return boxState(quantity, rows) === 'partial' ? round3(quantity - sumBoxes(rows)) : 0;
}

/**
 * Stale: the boxes sum to MORE than the holding — some box changed
 * and nobody knows which (043 v2: a partial description is not
 * stale; its boxes still hold).
 */
export function isStale(quantity: number, rows: readonly BoxSpec[]): boolean {
  return boxState(quantity, rows) === 'over';
}

/** "since": the newest box row — the last time the description was true */
export function staleSince(rows: readonly HoldingBoxRow[]): string | null {
  let latest: string | null = null;
  for (const r of rows) if (latest === null || r.written_at > latest) latest = r.written_at;
  return latest;
}

/**
 * The boxes as chat text, in the spirit of the WTS post: one line per
 * distinct content, biggest first, pieces summed across box lines —
 * "2 SCU - 1 pcs". A buyer cares what is in the box, so lines group
 * by fill, not by capacity (a full 1 SCU box and a 2 SCU box at 1 are
 * one line).
 */
export function boxesAsText(rows: readonly BoxSpec[]): string {
  const pcs = new Map<number, number>();
  for (const b of rows) {
    const fill = round3(b.fill);
    pcs.set(fill, (pcs.get(fill) ?? 0) + b.count);
  }
  return [...pcs.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([fill, n]) => `${formatQty(fill)} SCU - ${n} pcs`)
    .join('\n');
}

/** null when the box is sound, else the reason it is not (the same
 * three rules set_holding_boxes enforces — the UI says it first) */
export function validateBox(b: BoxSpec): string | null {
  if (!isCapacity(b.capacity)) return `${b.capacity} SCU is not a box size`;
  if (!Number.isFinite(b.fill) || b.fill <= 0) return 'fill must be positive';
  if (b.fill > b.capacity + 0.0005) return `fill ${formatQty(b.fill)} exceeds a ${b.capacity} SCU box`;
  if (!Number.isInteger(b.count) || b.count <= 0) return 'count must be a positive whole number';
  return null;
}

/** `3 × 4 SCU · full` / `1 × 1 SCU · 0.722` */
export function describeBox(b: BoxSpec): string {
  const fill = fillIsFull(b) ? 'full' : formatQty(b.fill);
  return `${b.count} × ${b.capacity} SCU · ${fill}`;
}

/**
 * The glyph strip's reading of a holding's boxes: full boxes merged per
 * size (largest first), then the partials — ONE partial box shows its
 * fill; two or more are "churn", one group with the box count and
 * their total volume (a refinery leaves a trail of odd-filled boxes
 * nobody wants to read one by one).
 */
export type BoxGroup =
  | { kind: 'box'; capacity: number; count: number; fill: number }
  | { kind: 'churn'; boxes: number; volume: number; lines: BoxSpec[] };

export function groupBoxes(rows: readonly BoxSpec[]): BoxGroup[] {
  const full = new Map<number, number>();
  const partial: BoxSpec[] = [];
  for (const b of rows) {
    if (fillIsFull(b)) full.set(b.capacity, (full.get(b.capacity) ?? 0) + b.count);
    else partial.push(b);
  }
  const out: BoxGroup[] = [...full]
    .sort((a, b) => b[0] - a[0])
    .map(([capacity, count]) => ({ kind: 'box', capacity, count, fill: capacity }));
  const boxes = partial.reduce((acc, b) => acc + b.count, 0);
  if (boxes === 1) {
    const b = partial[0];
    out.push({ kind: 'box', capacity: b.capacity, count: 1, fill: b.fill });
  } else if (boxes > 1) {
    out.push({ kind: 'churn', boxes, volume: sumBoxes(partial), lines: partial });
  }
  return out;
}

/** the (capacity, fill) identity two box lines merge on */
const boxKey = (b: Pick<BoxSpec, 'capacity' | 'fill'>): string => `${b.capacity}:${Math.round(b.fill * 1000)}`;

/**
 * Boxes merged by (capacity, fill): identical boxes stack, the result
 * is largest first — the server's merge on transit completion, for
 * the client's optimistic view and the engine's bookkeeping (043).
 */
export function mergeBoxes(rows: readonly BoxSpec[], incoming: readonly BoxSpec[]): BoxSpec[] {
  const out = new Map<string, BoxSpec>();
  for (const b of [...rows, ...incoming]) {
    if (b.count <= 0) continue;
    const key = boxKey(b);
    const have = out.get(key);
    if (have) have.count += b.count;
    else out.set(key, { capacity: b.capacity, fill: round3(b.fill), count: b.count });
  }
  return [...out.values()].sort((a, b) => b.capacity - a.capacity || b.fill - a.fill);
}

/**
 * Boxes with `taken` removed — count by count, a line gone at zero.
 * Throws when a taken box is not there: the by-box selector only
 * offers what the holding has, so this is a bug, not a user error.
 */
export function removeBoxes(rows: readonly BoxSpec[], taken: readonly BoxSpec[]): BoxSpec[] {
  const left = mergeBoxes(rows, []);
  for (const t of taken) {
    const key = boxKey(t);
    const have = left.find((b) => boxKey(b) === key);
    if (!have || have.count < t.count) {
      throw new Error(`the holding does not have ${describeBox(t)}`);
    }
    have.count -= t.count;
  }
  return left.filter((b) => b.count > 0);
}

/** the editor's view of a stored row */
export const toSpec = (r: HoldingBoxRow): BoxSpec => ({
  capacity: Number(r.capacity_scu),
  fill: Number(r.fill_scu),
  count: r.count,
});

/** the RPC payload shape (set_holding_boxes / replace_scanned_boxes) */
export const toPayload = (b: BoxSpec): { capacity: number; fill: number; count: number } => ({
  capacity: b.capacity,
  fill: round3(b.fill),
  count: b.count,
});

/** one holding's boxes as a tier-cell line */
export interface BoxesLine {
  place: string;
  quantity: number;
  rows: readonly HoldingBoxRow[];
}

/**
 * A tier cell's box annotation (no new column — the hover text lists
 * the boxes per location, a stale holding gets the warn glyph with
 * the stale text, and an unboxed holding the muted "unknown" glyph
 * so a rescan is visibly owed; a partial holding's line says how
 * much is undescribed, 043 v2). All three undefined when no line has
 * boxes and none is held; `unknown` names the places that hold stock
 * without a box row.
 */
export function boxesNote(lines: readonly BoxesLine[]): {
  hint?: string;
  stale?: string;
  unknown?: string;
  /** 043 v2: boxes below the holding — the rest is undescribed, a scan is owed */
  partial?: string;
} {
  const hints: string[] = [];
  const stales: string[] = [];
  const unknowns: string[] = [];
  const partials: string[] = [];
  for (const l of lines) {
    if (l.rows.length === 0) {
      if (l.quantity > 0) unknowns.push(`${l.place}: boxes unknown — scan or enter them`);
      continue;
    }
    const specs = l.rows.map(toSpec);
    const undescribed = undescribedOf(l.quantity, specs);
    hints.push(
      `${l.place}: ${specs.map(describeBox).join(', ')}` +
        (undescribed > 0 ? ` + ${formatQty(undescribed)} undescribed` : ''),
    );
    if (isStale(l.quantity, specs)) {
      const since = staleSince(l.rows);
      stales.push(
        `${l.place}: boxes stale since ${since ? since.slice(0, 10) : '?'} · total ${formatQty(l.quantity)}, boxes ${formatQty(sumBoxes(specs))}`,
      );
    } else if (undescribed > 0) {
      partials.push(`${l.place}: ${formatQty(undescribed)} SCU undescribed — scan to describe it`);
    }
  }
  return {
    hint: hints.length > 0 ? hints.join('\n') : undefined,
    stale: stales.length > 0 ? stales.join('\n') : undefined,
    unknown: unknowns.length > 0 ? unknowns.join('\n') : undefined,
    partial: partials.length > 0 ? partials.join('\n') : undefined,
  };
}
