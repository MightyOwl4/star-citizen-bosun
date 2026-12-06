/**
 * Wishlist sets (048): entries born together from the armor-set
 * fan-out share a `set_group` (00060). A set is a LINK between full
 * entries — no row of its own. This module groups them for the page
 * and plans the uniform craft: every piece — of one suit or several —
 * filled with the same ONE exact quality per slot, at one location,
 * or not at all.
 */
import { round3 } from '@/lib/quantity';
import {
  FAB_BATCH_LIMIT,
  allocateWishlist,
  type AllocEntry,
  type AllocSlot,
  type StockRow,
} from '@/lib/wishlistAllocation';

// ---- grouping ---------------------------------------------------------

/** groups that still ARE sets: two or more open pieces. A set left
 * with one piece is just an entry — no header, no bulk actions. */
export function liveSetGroups(
  open: readonly { set_group: string | null }[],
): Set<string> {
  const n = new Map<string, number>();
  for (const e of open) if (e.set_group !== null) n.set(e.set_group, (n.get(e.set_group) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c >= 2).map(([g]) => g));
}

export interface Fragment<T> {
  /** the set these entries belong to; null = one stand-alone entry */
  group: string | null;
  entries: T[];
}

/**
 * One tier's entries (already in position order) as blocks: a lone
 * entry, or a run of ADJACENT pieces of one live set. Order is never
 * bent — a piece moved away from its siblings is its own fragment.
 */
export function setFragments<T>(
  list: readonly T[],
  groupOf: (e: T) => string | null,
  live: ReadonlySet<string>,
): Fragment<T>[] {
  const out: Fragment<T>[] = [];
  for (const e of list) {
    const g = groupOf(e);
    const group = g !== null && live.has(g) ? g : null;
    const last = out[out.length - 1];
    if (group !== null && last && last.group === group) last.entries.push(e);
    else out.push({ group, entries: [e] });
  }
  return out;
}

/**
 * New positions after moving block `index` one step: the two blocks
 * trade places and the positions they occupied are dealt out again in
 * the new order. Null when there is nothing to trade with.
 */
export function moveFragment<T>(
  fragments: readonly Fragment<T>[],
  index: number,
  dir: -1 | 1,
  ref: (e: T) => { id: number; position: number },
): { id: number; position: number }[] | null {
  const other = fragments[index + dir];
  if (!other) return null;
  const [first, second] = dir === -1 ? [other, fragments[index]] : [fragments[index], other];
  const before = [...first.entries, ...second.entries].map(ref);
  const after = [...second.entries, ...first.entries].map(ref);
  const positions = before.map((e) => e.position).sort((a, b) => a - b);
  return after
    .map((e, i) => ({ id: e.id, position: positions[i] }))
    .filter((e, i) => e.position !== after[i].position);
}

// ---- the uniform craft plan -------------------------------------------

export interface SetSlotCandidate {
  quality: number;
  /** held at the location at this quality */
  qty: number;
  /** inside every piece's wish for the slot (exact target, or range) */
  meetsWish: boolean;
}

export interface SetSlotPlan {
  ordinal: number;
  name: string;
  unit: 'scu' | 'count';
  /** combined need of every piece, times the suits crafted */
  need: number;
  /** held qualities whose pile covers the whole need, best first */
  candidates: SetSlotCandidate[];
  /** the quality every piece gets here; null = none chosen / possible */
  pick: number | null;
  /** the largest pile that fell short — the "why not" line */
  largest: { quality: number; qty: number } | null;
}

export interface SetPieceCraft {
  entryId: number;
  productQuality: number;
  slots: { ordinal: number; quality: number; subjectUuid: string }[];
  deductions: { holdingId: number; take: number }[];
}

export interface SetPlan {
  /** the pieces cannot share a plan at all (slot structure differs) */
  structureProblem: string | null;
  slots: SetSlotPlan[];
  /** one craft per piece per suit — null unless EVERY slot of EVERY
   * unit is covered from its single picked quality */
  crafts: SetPieceCraft[] | null;
}

const isPrecise = (s: AllocSlot): boolean => s.min === s.max;

/** does one exact quality satisfy this piece's wish for the slot? */
export function meetsWish(slot: AllocSlot, quality: number): boolean {
  return isPrecise(slot) ? quality === slot.min : quality >= slot.min && quality <= slot.max;
}

/** how many suits one run may craft: every open piece must still
 * want that many, and the fab takes six of a kind as one job */
export function maxSetUnits(pieces: readonly AllocEntry[]): number {
  return Math.max(1, Math.min(FAB_BATCH_LIMIT, ...pieces.map((p) => p.count)));
}

/**
 * Plan `units` of every piece out of `stock` (ONE location's rows).
 * `picks` are the operator's per-slot choices (ordinal → quality);
 * a slot without one takes the default: the best covering quality
 * that meets every piece's wish — and none when nothing does (a
 * below-wish quality is the operator's call, never ours).
 */
export function uniformSetPlan(
  pieces: readonly AllocEntry[],
  stock: readonly StockRow[],
  picks: ReadonlyMap<number, number> = new Map(),
  units = 1,
): SetPlan {
  if (units < 1 || units > maxSetUnits(pieces)) {
    return { structureProblem: 'more suits than the pieces still want, or than one run takes', slots: [], crafts: null };
  }
  if (pieces.length < 2) return { structureProblem: 'a set craft needs two or more pieces', slots: [], crafts: null };
  const [head, ...rest] = pieces;
  const sig = (p: AllocEntry) =>
    [...p.slots].sort((a, b) => a.ordinal - b.ordinal).map((s) => `${s.ordinal}:${s.subjectUuid}`).join('|');
  if (rest.some((p) => sig(p) !== sig(head))) {
    return { structureProblem: 'the pieces do not share one slot structure', slots: [], crafts: null };
  }

  const chosen = new Map<number, number>();
  const slots: SetSlotPlan[] = [...head.slots]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((def) => {
      const defs = pieces.map((p) => p.slots.find((s) => s.ordinal === def.ordinal)!);
      const need = round3(defs.reduce((acc, s) => acc + s.qtyPerUnit, 0) * units);
      const perQ = new Map<number, number>();
      for (const r of stock) {
        if (r.subjectUuid !== def.subjectUuid || r.quality === null) continue;
        perQ.set(r.quality, round3((perQ.get(r.quality) ?? 0) + r.quantity));
      }
      const piles = [...perQ].map(([quality, qty]) => ({ quality, qty }));
      const candidates = piles
        .filter((p) => p.qty + 1e-9 >= need)
        .map((p) => ({ ...p, meetsWish: defs.every((s) => meetsWish(s, p.quality)) }))
        .sort((a, b) => b.quality - a.quality);
      const asked = picks.get(def.ordinal);
      const pick =
        asked !== undefined
          ? candidates.some((c) => c.quality === asked) ? asked : null
          : (candidates.find((c) => c.meetsWish)?.quality ?? null);
      if (pick !== null) chosen.set(def.ordinal, pick);
      const short = piles.filter((p) => p.qty + 1e-9 < need).sort((a, b) => b.qty - a.qty)[0] ?? null;
      return {
        ordinal: def.ordinal, name: def.name, unit: def.unit, need, candidates, pick,
        largest: candidates.length === 0 ? short : null,
      };
    });

  if (slots.some((s) => s.pick === null)) return { structureProblem: null, slots, crafts: null };

  // the takes: the pieces allocate TOGETHER, each slot narrowed to its
  // one picked quality — twin slots of one material compete honestly
  const allocs = allocateWishlist(
    pieces.map((p) => ({ ...p, count: units })),
    [...stock],
    chosen,
  );
  if (allocs.some((a) => a.slots.some((s) => s.missing > 0))) {
    return { structureProblem: null, slots, crafts: null };
  }
  // suit by suit: each piece's reserve is chunked into per-unit takes
  // (bookkeeping only — every unit is the same product)
  const pools = allocs.map((a) => {
    const piece = pieces.find((p) => p.id === a.entryId)!;
    return a.slots.map((s) => ({
      perUnit: piece.slots.find((d) => d.ordinal === s.ordinal)!.qtyPerUnit,
      left: s.reserved.map((r) => ({ holdingId: r.holdingId, left: r.qty })),
    }));
  });
  const crafts: SetPieceCraft[] = [];
  for (let k = 0; k < units; k++) {
    allocs.forEach((a, ai) => {
      const deductions: SetPieceCraft['deductions'] = [];
      for (const pool of pools[ai]) {
        let need = pool.perUnit;
        for (const p of pool.left) {
          if (need <= 0) break;
          if (p.left <= 0) continue;
          const take = round3(Math.min(p.left, need));
          p.left = round3(p.left - take);
          need = round3(need - take);
          deductions.push({ holdingId: p.holdingId, take });
        }
      }
      crafts.push({
        entryId: a.entryId,
        productQuality: a.productQuality,
        slots: a.slots.map((s) => ({ ordinal: s.ordinal, quality: chosen.get(s.ordinal)!, subjectUuid: s.subjectUuid })),
        deductions,
      });
    });
  }
  return { structureProblem: null, slots, crafts };
}

/** the first location whose stock crafts `units` suits as wished
 * (default picks only) */
export function bestSetLocation(
  pieces: readonly AllocEntry[],
  stockByLocation: ReadonlyMap<string, StockRow[]>,
  units = 1,
): string | null {
  for (const [uuid, rows] of stockByLocation) {
    if (uniformSetPlan(pieces, rows, undefined, units).crafts !== null) return uuid;
  }
  return null;
}

/** where the dialog opens: on the most suits one run may craft (the
 * operator steps down, never has to step up), at the location that
 * crafts the most of them as wished */
export function bestSetStart(
  pieces: readonly AllocEntry[],
  stockByLocation: ReadonlyMap<string, StockRow[]>,
): { units: number; location: string | null } {
  const units = maxSetUnits(pieces);
  for (let n = units; n >= 1; n--) {
    const location = bestSetLocation(pieces, stockByLocation, n);
    if (location !== null) return { units, location };
  }
  return { units, location: null };
}
