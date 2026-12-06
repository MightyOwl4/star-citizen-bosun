/**
 * Wishlist sets (048): grouping the pieces for the page, and the
 * uniform craft plan — one exact quality per slot for the whole set.
 */
import type { AllocEntry, AllocSlot, StockRow } from '@/lib/wishlistAllocation';
import {
  bestSetLocation,
  bestSetStart,
  maxSetUnits,
  liveSetGroups,
  meetsWish,
  moveFragment,
  setFragments,
  uniformSetPlan,
} from '@/lib/wishlistSet';

const A = 'mat-a';
const B = 'mat-b';

const slot = (ordinal: number, subjectUuid: string, qtyPerUnit: number, min: number, max = min): AllocSlot => ({
  ordinal, subjectUuid, name: subjectUuid, qtyPerUnit, unit: 'scu', min, max, stops: [], offset: 0,
});
const piece = (id: number, slots: AllocSlot[], count = 1): AllocEntry => ({
  id, tier: 1, position: id, count, slots,
});
const stock = (id: number, subjectUuid: string, quality: number, quantity: number): StockRow => ({
  id, subjectUuid, quality, quantity,
});

describe('grouping', () => {
  const e = (id: number, set_group: string | null, position = id) => ({ id, set_group, position });

  it('a set needs two open pieces to be one', () => {
    expect(liveSetGroups([e(1, 'x'), e(2, 'x'), e(3, 'y'), e(4, null)])).toEqual(new Set(['x']));
  });

  it('wraps runs of adjacent pieces; order is never bent', () => {
    const list = [e(1, null), e(2, 'x'), e(3, 'x'), e(4, null), e(5, 'x'), e(6, 'y')];
    const f = setFragments(list, (r) => r.set_group, new Set(['x']));
    expect(f.map((x) => [x.group, x.entries.map((r) => r.id)])).toEqual([
      [null, [1]],
      ['x', [2, 3]],
      [null, [4]],
      ['x', [5]], // moved away from its siblings: its own fragment
      [null, [6]], // 'y' is not a live set — a plain entry
    ]);
  });

  it('moves a block past its neighbour by re-dealing the positions they held', () => {
    const list = [e(1, null, 10), e(2, 'x', 20), e(3, 'x', 30), e(4, null, 40)];
    const f = setFragments(list, (r) => r.set_group, new Set(['x']));
    const ref = (r: { id: number; position: number }) => r;
    // the set (block 1) moves up past entry 1
    expect(moveFragment(f, 1, -1, ref)).toEqual([
      { id: 2, position: 10 },
      { id: 3, position: 20 },
      { id: 1, position: 30 },
    ]);
    // …and down past entry 4
    expect(moveFragment(f, 1, 1, ref)).toEqual([
      { id: 4, position: 20 },
      { id: 2, position: 30 },
      { id: 3, position: 40 },
    ]);
    expect(moveFragment(f, 0, -1, ref)).toBeNull();
  });
});

describe('meetsWish', () => {
  it('precise is exact; a range is inclusive', () => {
    expect(meetsWish(slot(0, A, 1, 900), 900)).toBe(true);
    expect(meetsWish(slot(0, A, 1, 900), 950)).toBe(false);
    expect(meetsWish(slot(0, A, 1, 800, 950), 950)).toBe(true);
    expect(meetsWish(slot(0, A, 1, 800, 950), 951)).toBe(false);
    expect(meetsWish(slot(0, A, 1, 800, 950), 799)).toBe(false);
  });
});

describe('uniformSetPlan', () => {
  // helmet needs 1 + 0.5, core needs 2 + 1.5
  const helmet = piece(1, [slot(0, A, 1, 800, 950), slot(1, B, 0.5, 700)]);
  const core = piece(2, [slot(0, A, 2, 800, 950), slot(1, B, 1.5, 700)], 3);

  it('fills every piece from one quality per slot — the best that meets the wish', () => {
    const plan = uniformSetPlan([helmet, core], [
      stock(1, A, 990, 5), // above the range: not the default
      stock(2, A, 950, 5),
      stock(3, A, 900, 5),
      stock(4, B, 700, 2),
    ]);
    expect(plan.structureProblem).toBeNull();
    expect(plan.slots.map((s) => [s.ordinal, s.need, s.pick])).toEqual([
      [0, 3, 950],
      [1, 2, 700],
    ]);
    expect(plan.slots[0].candidates.map((c) => [c.quality, c.meetsWish])).toEqual([
      [990, false],
      [950, true],
      [900, true],
    ]);
    // one unit of each piece, whatever its remaining count
    expect(plan.crafts).toEqual([
      {
        entryId: 1, productQuality: 825,
        slots: [{ ordinal: 0, quality: 950, subjectUuid: A }, { ordinal: 1, quality: 700, subjectUuid: B }],
        deductions: [{ holdingId: 2, take: 1 }, { holdingId: 4, take: 0.5 }],
      },
      {
        entryId: 2, productQuality: 825,
        slots: [{ ordinal: 0, quality: 950, subjectUuid: A }, { ordinal: 1, quality: 700, subjectUuid: B }],
        deductions: [{ holdingId: 2, take: 2 }, { holdingId: 4, take: 1.5 }],
      },
    ]);
  });

  it('a pile too small for the COMBINED need is no candidate, even when it covers one piece', () => {
    const plan = uniformSetPlan([helmet, core], [
      stock(1, A, 950, 2.5), // covers either piece, not both
      stock(2, A, 900, 0.4),
      stock(3, B, 700, 2),
    ]);
    expect(plan.slots[0]).toMatchObject({ candidates: [], pick: null, largest: { quality: 950, qty: 2.5 } });
    expect(plan.crafts).toBeNull();
  });

  it('two piles of one quality add up — that is still one exact quality', () => {
    const plan = uniformSetPlan([helmet, core], [
      stock(1, A, 950, 1.5),
      stock(2, A, 950, 1.5),
      stock(3, B, 700, 2),
    ]);
    expect(plan.slots[0].pick).toBe(950);
    expect(plan.crafts).not.toBeNull();
  });

  it('nothing meets the wish: no default, but the operator may pick', () => {
    const rows = [stock(1, A, 990, 5), stock(2, B, 700, 2)];
    const plan = uniformSetPlan([helmet, core], rows);
    expect(plan.slots[0]).toMatchObject({ pick: null });
    expect(plan.crafts).toBeNull();
    const picked = uniformSetPlan([helmet, core], rows, new Map([[0, 990]]));
    expect(picked.slots[0].pick).toBe(990);
    expect(picked.crafts?.map((c) => c.slots[0].quality)).toEqual([990, 990]);
  });

  it('a pick that is not a covering quality is no pick', () => {
    const plan = uniformSetPlan([helmet, core], [stock(1, A, 950, 5), stock(2, B, 700, 2)], new Map([[0, 123]]));
    expect(plan.slots[0].pick).toBeNull();
    expect(plan.crafts).toBeNull();
  });

  it('twin slots of one material compete for the same pile', () => {
    const twinA = piece(1, [slot(0, A, 1, 900), slot(1, A, 1, 900)]);
    const twinB = piece(2, [slot(0, A, 1, 900), slot(1, A, 1, 900)]);
    // each slot's combined need (2) is covered, both together (4) are not
    expect(uniformSetPlan([twinA, twinB], [stock(1, A, 900, 3)]).crafts).toBeNull();
    expect(uniformSetPlan([twinA, twinB], [stock(1, A, 900, 4)]).crafts).toHaveLength(2);
  });

  it('pieces that do not share a slot structure cannot be planned', () => {
    const odd = piece(3, [slot(0, B, 1, 900), slot(1, B, 1, 700)]);
    expect(uniformSetPlan([helmet, odd], []).structureProblem).toMatch(/slot structure/);
    expect(uniformSetPlan([helmet], []).structureProblem).toMatch(/two or more/);
  });

  it('several suits: the need scales, one quality still covers all, takes go suit by suit', () => {
    const two = [{ ...helmet, count: 2 }, { ...core, count: 3 }];
    expect(maxSetUnits(two)).toBe(2);
    expect(maxSetUnits([{ ...helmet, count: 9 }, { ...core, count: 8 }])).toBe(6);
    // q950 covers one suit (3) but not two (6); q900 covers both
    const rows = [stock(2, A, 950, 5), stock(3, A, 900, 6), stock(4, B, 700, 4)];
    const plan = uniformSetPlan(two, rows, undefined, 2);
    expect(plan.slots.map((s) => [s.need, s.pick])).toEqual([[6, 900], [4, 700]]);
    expect(plan.crafts!.map((c) => [c.entryId, c.deductions])).toEqual([
      [1, [{ holdingId: 3, take: 1 }, { holdingId: 4, take: 0.5 }]],
      [2, [{ holdingId: 3, take: 2 }, { holdingId: 4, take: 1.5 }]],
      [1, [{ holdingId: 3, take: 1 }, { holdingId: 4, take: 0.5 }]],
      [2, [{ holdingId: 3, take: 2 }, { holdingId: 4, take: 1.5 }]],
    ]);
    // more suits than the pieces want is no plan at all
    expect(uniformSetPlan(two, rows, undefined, 3).crafts).toBeNull();
    // the dialog opens on the most suits a run may craft, where most of them craft as wished
    expect(bestSetStart(two, new Map([['here', rows]]))).toEqual({ units: 2, location: 'here' });
    expect(bestSetStart(two, new Map([['here', rows.slice(0, 1).concat(rows[2])]]))).toEqual({ units: 2, location: 'here' });
  });

  it('bestSetLocation: the first place the set crafts as wished', () => {
    const by = new Map<string, StockRow[]>([
      ['short', [stock(1, A, 950, 1), stock(2, B, 700, 2)]],
      ['good', [stock(3, A, 950, 3), stock(4, B, 700, 2)]],
    ]);
    expect(bestSetLocation([helmet, core], by)).toBe('good');
    expect(bestSetLocation([helmet, core], new Map([['short', by.get('short')!]]))).toBeNull();
  });
});
