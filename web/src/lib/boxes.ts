/**
 * Boxes (042), pure: the container rows under a material holding.
 *
 * The game stores a material as boxes — 1/2/4/8/16/24/32 SCU each,
 * filled to some fraction, identical boxes stacked on one slot (a
 * refinery hands over "3 × 4 SCU"). The ledger keeps the total in
 * holdings.quantity; holding_boxes describes it. STALE IS DERIVED:
 * a holding whose quantity differs from sum(count × fill) was changed
 * after its boxes were written (a craft, a move, a hand edit) and the
 * description no longer matches. No row has an "empty" state —
 * absence of rows means unboxed, not "no boxes".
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

/**
 * Stale: boxes exist and no longer add up to the holding. A tolerance
 * of half a milli-SCU absorbs float dust; the server rounds both
 * sides to 3 places so a true match is exact.
 */
export function isStale(quantity: number, rows: readonly BoxSpec[]): boolean {
  if (rows.length === 0) return false;
  return Math.abs(round3(quantity) - sumBoxes(rows)) >= 0.0005;
}

/** "since": the newest box row — the last time the description was true */
export function staleSince(rows: readonly HoldingBoxRow[]): string | null {
  let latest: string | null = null;
  for (const r of rows) if (latest === null || r.written_at > latest) latest = r.written_at;
  return latest;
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
 * the boxes per location, and a stale holding gets the warn glyph with
 * the stale text). Both undefined when no line has boxes.
 */
export function boxesNote(lines: readonly BoxesLine[]): { hint?: string; stale?: string } {
  const hints: string[] = [];
  const stales: string[] = [];
  for (const l of lines) {
    if (l.rows.length === 0) continue;
    const specs = l.rows.map(toSpec);
    hints.push(`${l.place}: ${specs.map(describeBox).join(', ')}`);
    if (isStale(l.quantity, specs)) {
      const since = staleSince(l.rows);
      stales.push(
        `${l.place}: boxes stale since ${since ? since.slice(0, 10) : '?'} · total ${formatQty(l.quantity)}, boxes ${formatQty(sumBoxes(specs))}`,
      );
    }
  }
  return {
    hint: hints.length > 0 ? hints.join('\n') : undefined,
    stale: stales.length > 0 ? stales.join('\n') : undefined,
  };
}
