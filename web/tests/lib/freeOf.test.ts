import { describe, expect, it } from 'vitest';
import { DP_CELLS_MAX, freeOf, freeOfHolding, minusClaims, splitBoxes } from '@/lib/freeOf';
import type { BoxSpec } from '@/lib/boxes';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';

const box = (capacity: number, fill: number, count = 1): BoxSpec => ({ capacity, fill, count });

// spec 043 scenario 1: Gold q864 at MIC-L5 as 2 × 1 SCU full and
// 1 × 1 SCU at 0.202
const gold = () => [box(1, 1, 2), box(1, 0.202)];

describe('freeOf — continuous (no boxes: today\'s arithmetic, verbatim)', () => {
  it('free is quantity minus the lock, bound is zero', () => {
    expect(freeOf(2.202, 0.4)).toEqual({
      locked: 0.4, free: 1.802, bound: 0, byBox: false, leaving: [], staying: [],
    });
  });

  it('a lock past the quantity leaves nothing free, never a negative', () => {
    expect(freeOf(1, 1.5).free).toBe(0);
    expect(freeOf(1, 1.5).locked).toBe(1);
  });

  it('over boxes are ignored: something left without naming a box', () => {
    const r = freeOf(2.0, 0.4, gold()); // boxes add up to 2.202, the holding is 2.0
    expect(r.byBox).toBe(false);
    expect(r.free).toBe(1.6);
    expect(r.undescribed).toBeUndefined();
  });

  it('an empty box list is unboxed', () => {
    expect(freeOf(1, 0.2, []).byBox).toBe(false);
  });
});

describe('freeOf — partial holdings (043 v2, scenarios 9 and 10)', () => {
  // Gold q864 as 2 × 1 SCU full, then 0.6 of refined Gold landed on it
  const two = () => [box(1, 1, 2)];

  it('scenario 9: boxes by box, the 0.6 by quantity; a 0.4 lock pins one box', () => {
    const r = freeOf(2.6, 0.4, two());
    expect(r.byBox).toBe(true);
    expect(r.undescribed).toBe(0.6);
    expect(r.locked).toBe(0.4);
    expect(r.staying).toEqual([box(1, 1)]);
    expect(r.leaving).toEqual([box(1, 1)]);
    expect(r.bound).toBe(0.6);
    expect(r.undescribedFree).toBe(0.6);
    expect(r.free).toBe(1.6); // one box + the undescribed 0.6
  });

  it('scenario 10: a lock of 1.0 takes a box first, the 0.6 stays free by quantity', () => {
    const r = freeOf(2.6, 1.0, two());
    expect(r.staying).toEqual([box(1, 1)]);
    expect(r.bound).toBe(0);
    expect(r.undescribedFree).toBe(0.6);
    expect(r.free).toBe(1.6);
  });

  it('a lock the boxes cannot absorb falls on the remainder', () => {
    const r = freeOf(2.6, 2.3, two());
    expect(r.staying).toEqual([box(1, 1, 2)]);
    expect(r.leaving).toEqual([]);
    expect(r.undescribedFree).toBe(0.3);
    expect(r.free).toBe(0.3);
    expect(freeOf(2.6, 2.6, two()).free).toBe(0);
  });

  it('no lock: every box and the remainder are free', () => {
    const r = freeOf(2.6, 0, two());
    expect(r.free).toBe(2.6);
    expect(r.leaving).toEqual([box(1, 1, 2)]);
    expect(r.undescribedFree).toBe(0.6);
  });
});

describe('freeOf — by box (scenario 1)', () => {
  it('keeping 0.4 pins one 1 SCU box: locked 0.4 · bound 0.6 · free 1.202', () => {
    const r = freeOf(2.202, 0.4, gold());
    expect(r.byBox).toBe(true);
    expect(r.locked).toBe(0.4);
    expect(r.bound).toBe(0.6);
    expect(r.free).toBe(1.202);
    expect(r.staying).toEqual([box(1, 1)]);
    expect(r.leaving).toEqual([box(1, 1), box(1, 0.202)]);
  });

  it('a second 0.4 lock adds: locked 0.8, bound 0.2, free still 1.202 — rounding does not compound', () => {
    const r = freeOf(2.202, 0.8, gold());
    expect(r).toMatchObject({ locked: 0.8, bound: 0.2, free: 1.202 });
    expect(r.staying).toEqual([box(1, 1)]);
  });

  it('two full 1 SCU boxes with 0.4 + 0.4 locked: one may leave', () => {
    expect(freeOf(2, 0.8, [box(1, 1, 2)])).toMatchObject({ locked: 0.8, free: 1, bound: 0.2 });
  });

  it('no lock: everything leaves; a lock of everything: nothing does, nothing bound', () => {
    expect(freeOf(2.202, 0, gold())).toMatchObject({ free: 2.202, bound: 0, staying: [] });
    expect(freeOf(2.202, 2.202, gold())).toMatchObject({ free: 0, bound: 0, leaving: [] });
  });

  it('a partial counts at its fill: a 0.2 lock pins the 0.202 box, not a full one', () => {
    const r = freeOf(2.202, 0.2, gold());
    expect(r.staying).toEqual([box(1, 0.202)]);
    expect(r.bound).toBe(0.002);
    expect(r.free).toBe(2);
  });
});

describe('splitBoxes — the one primitive, both directions', () => {
  it('scenario 2: "expose up to 0.9" = stay 1.302 → only the 0.202 box leaves', () => {
    const s = splitBoxes(gold(), 2.202 - 0.9);
    expect(s.leaving).toEqual([box(1, 0.202)]);
    expect(s.staying).toEqual([box(1, 1, 2)]);
    expect(s.excess).toBe(0.698);
  });

  it('"expose up to 3 SCU" of 4 SCU boxes exposes nothing, which is the truth', () => {
    const s = splitBoxes([box(4, 4, 3)], 12 - 3);
    expect(s.leaving).toEqual([]);
    expect(s.excess).toBe(3);
  });

  it('ties on excess go to the fewest boxes staying', () => {
    // 3.5 must stay: the 4 SCU box (1 box, excess 0.5) beats four 1 SCU (4 boxes, excess 0.5)
    const s = splitBoxes([box(4, 4), box(1, 1, 4)], 3.5);
    expect(s.staying).toEqual([box(4, 4)]);
    expect(s.leaving).toEqual([box(1, 1, 4)]);
  });

  it('smallest excess wins over fewest boxes', () => {
    // 2.1 must stay: 1 + 1 + 0.202 (excess 0.102) beats the 4 SCU box (excess 1.9)
    const s = splitBoxes([box(4, 4), box(1, 1, 2), box(1, 0.202)], 2.1);
    expect(s.staying).toEqual([box(1, 1, 2), box(1, 0.202)]);
    expect(s.excess).toBe(0.102);
  });

  it('a stay the boxes cannot cover keeps everything, with the shortfall as negative excess', () => {
    const s = splitBoxes(gold(), 5);
    expect(s.leaving).toEqual([]);
    expect(s.excess).toBe(-2.798);
  });

  it('regroups identical boxes it split apart', () => {
    const s = splitBoxes([box(1, 1, 5)], 2);
    expect(s.staying).toEqual([box(1, 1, 2)]);
    expect(s.leaving).toEqual([box(1, 1, 3)]);
  });

  it('above the cell guard a greedy largest-first fill answers', () => {
    const boxes = [box(32, 32, 600)]; // 600 units × 19.2M sums ≫ the guard
    expect(600 * (600 * 32_000 + 1)).toBeGreaterThan(DP_CELLS_MAX);
    const s = splitBoxes(boxes, 100);
    expect(s.staying).toEqual([box(32, 32, 4)]);
    expect(s.leaving).toEqual([box(32, 32, 596)]);
    expect(s.excess).toBe(28);
  });
});

describe('freeOfHolding / minusClaims', () => {
  const holding = (id: number, quantity: number, unit: 'scu' | 'count' = 'scu'): HoldingRow => ({
    id,
    user_id: 'u',
    material_uuid: 'gold',
    item_uuid: null,
    location_uuid: 'mic-l5',
    quality: 864,
    quantity,
    unit,
    recorded_build: '4.8',
    updated_at: '',
  });
  const rows = (holdingId: number, specs: BoxSpec[]): HoldingBoxRow[] =>
    specs.map((b, i) => ({
      id: i + 1,
      holding_id: holdingId,
      capacity_scu: b.capacity,
      fill_scu: b.fill,
      count: b.count,
      source: 'scan',
      written_at: '2026-11-14T00:00:00Z',
    }));

  it('reads the claim and the boxes for the row', () => {
    const boxes = new Map([[7, rows(7, gold())]]);
    const r = freeOfHolding(holding(7, 2.202), new Map([[7, 0.4]]), boxes);
    expect(r).toMatchObject({ byBox: true, free: 1.202, bound: 0.6 });
  });

  it('a piece-counted row never consults boxes', () => {
    const boxes = new Map([[7, rows(7, [box(1, 1, 3)])]]);
    expect(freeOfHolding(holding(7, 3, 'count'), new Map([[7, 1]]), boxes).byBox).toBe(false);
  });

  it('minusClaims returns the same array when nothing is claimed, nets box-aware otherwise', () => {
    const hs = [holding(7, 2.202), holding(8, 1)];
    expect(minusClaims(hs, new Map())).toBe(hs);
    const boxes = new Map([[7, rows(7, gold())]]);
    const net = minusClaims(hs, new Map([[7, 0.4], [8, 1]]), boxes);
    expect(net).toEqual([{ ...hs[0], quantity: 1.202 }]);
    // without boxes: today's continuous subtraction
    expect(minusClaims(hs, new Map([[7, 0.4]]))).toEqual([{ ...hs[0], quantity: 1.802 }, hs[1]]);
  });
});
