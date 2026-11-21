/**
 * 043 — the engine moves whole boxes when a row carries them. The
 * byte-identity corpus lives in lensExposure.test.ts and is untouched;
 * every row here is boxed unless the test says otherwise.
 */
import { describe, expect, it } from 'vitest';
import type { BoxSpec } from '@/lib/boxes';
import { freeStock, lensExposure, type FreeStockRow, type LensRuleSpec } from '@/lib/lensExposure';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';

const GOLD = 'gold-uuid';
const NO_BRIDGE = new Map<string, string>();
const box = (capacity: number, fill: number, count = 1): BoxSpec => ({ capacity, fill, count });
// spec 043 scenario 1: Gold q864 as 2 × 1 SCU full and 1 × 1 SCU at 0.202
const GOLD_BOXES = () => [box(1, 1, 2), box(1, 0.202)];

const rule = (
  kind: LensRuleSpec['kind'],
  maxQuantity: number | null = null,
  extra: Partial<LensRuleSpec> = {},
): LensRuleSpec => ({
  kind,
  subjectUuids: [GOLD],
  subjectCategory: null,
  qualityMin: null,
  qualityMax: null,
  maxQuantity,
  ...extra,
});

const holding = (id: number, quantity: number): HoldingRow => ({
  id,
  user_id: 'u',
  material_uuid: GOLD,
  item_uuid: null,
  location_uuid: 'mic-l5',
  quality: 864,
  quantity,
  unit: 'scu',
  recorded_build: '4.8',
  updated_at: '',
});
const boxRows = (holdingId: number, specs: BoxSpec[]): HoldingBoxRow[] =>
  specs.map((b, i) => ({
    id: i + 1,
    holding_id: holdingId,
    capacity_scu: b.capacity,
    fill_scu: b.fill,
    count: b.count,
    source: 'scan',
    written_at: '2026-11-14T00:00:00Z',
  }));

/** the gold row as freeStock hands it over, with `locked` already off */
const goldRow = (locked = 0): FreeStockRow[] =>
  freeStock([holding(7, 2.202)], new Map(locked > 0 ? [[7, locked]] : []), new Map([[7, boxRows(7, GOLD_BOXES())]]));

describe('freeStock with boxes', () => {
  it('a boxed, non-stale row carries held, the lock and all its boxes; free is by box', () => {
    const [row] = goldRow(0.4);
    expect(row).toMatchObject({ quantity: 1.202, held: 2.202, locked: 0.4 });
    expect(row.boxes).toEqual(GOLD_BOXES());
  });

  it('an over row walks the continuous path (scenario 3)', () => {
    const [row] = freeStock([holding(7, 2.0)], new Map([[7, 0.4]]), new Map([[7, boxRows(7, GOLD_BOXES())]]));
    expect(row.quantity).toBe(1.6);
    expect(row.boxes).toBeUndefined();
  });

  it('a partial row is two rows: its boxes whole, its remainder by quantity (043 v2, scenario 9)', () => {
    // 2 × 1 SCU full plus 0.6 of refined Gold that landed unboxed
    const rows = freeStock([holding(7, 2.6)], new Map([[7, 0.4]]), new Map([[7, boxRows(7, [box(1, 1, 2)])]]));
    expect(rows).toEqual([
      { holdingId: 7, subjectUuid: GOLD, quality: 864, quantity: 1, unit: 'scu', held: 2, locked: 0.4, boxes: [box(1, 1, 2)] },
      { holdingId: 7, subjectUuid: GOLD, quality: 864, quantity: 0.6, unit: 'scu', undescribed: true },
    ]);
    // a lock the boxes absorb whole leaves the remainder untouched (scenario 10)
    const [boxed, rest] = freeStock([holding(7, 2.6)], new Map([[7, 1]]), new Map([[7, boxRows(7, [box(1, 1, 2)])]]));
    expect(boxed).toMatchObject({ quantity: 1, locked: 1 });
    expect(rest).toMatchObject({ quantity: 0.6, undescribed: true });
    // a lock past the boxes eats the remainder; the boxed row drops when nothing of it is free
    const only = freeStock([holding(7, 2.6)], new Map([[7, 2.3]]), new Map([[7, boxRows(7, [box(1, 1, 2)])]]));
    expect(only).toEqual([{ holdingId: 7, subjectUuid: GOLD, quality: 864, quantity: 0.3, unit: 'scu', undescribed: true }]);
  });

  it('without a boxes map the rows are exactly today\'s', () => {
    expect(freeStock([holding(7, 2.202)], new Map([[7, 0.4]]))).toEqual([
      { holdingId: 7, subjectUuid: GOLD, quality: 864, quantity: 1.802, unit: 'scu' },
    ]);
  });
});

describe('lensExposure — a partial holding (043 v2, scenario 9)', () => {
  it('exposes the boxes by box and the remainder by quantity, as one line', () => {
    const stock = freeStock([holding(7, 2.6)], new Map(), new Map([[7, boxRows(7, [box(1, 1, 2)])]]));
    const r = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(r.exposed).toEqual([{ subjectUuid: GOLD, quality: 864, quantity: 2.6, unit: 'scu' }]);
    const boxedTrace = r.trace.find((t) => t.row.boxes !== undefined)!;
    expect(boxedTrace.boxes?.exposed).toEqual([box(1, 1, 2)]);
    const restTrace = r.trace.find((t) => t.row.undescribed)!;
    expect(restTrace.steps.map((s) => [s.action, s.quantity])).toEqual([['exposed', 0.6]]);
  });

  it('an expose budget under one box still exposes the remainder by quantity', () => {
    const stock = freeStock([holding(7, 2.6)], new Map(), new Map([[7, boxRows(7, [box(1, 1, 2)])]]));
    const r = lensExposure([rule('include', 0.9)], stock, NO_BRIDGE);
    // whole boxes do not fit under 0.9; the undescribed 0.6 does
    expect(r.exposed.reduce((a, l) => a + l.quantity, 0)).toBeLessThanOrEqual(0.9);
    expect(r.exposed.reduce((a, l) => a + l.quantity, 0)).toBeGreaterThan(0);
  });
});

describe('lensExposure — boxed rows (scenario 1)', () => {
  it('keep 0.4 then expose: locked 0.4 · bound 0.6 · free 1.202 as 1 × 1 plus the partial', () => {
    const r = lensExposure([rule('reserve', 0.4), rule('include')], goldRow(), NO_BRIDGE);
    expect(r.withheld).toEqual([{ subjectUuid: GOLD, quality: 864, quantity: 0.4, unit: 'scu' }]);
    expect(r.exposed).toEqual([{ subjectUuid: GOLD, quality: 864, quantity: 1.202, unit: 'scu' }]);
    const [t] = r.trace;
    expect(t.boxes).toEqual({
      held: 2.202,
      locked: 0,
      bound: 0.6,
      exposed: [box(1, 1), box(1, 0.202)],
      free: [box(1, 1), box(1, 0.202)],
    });
    expect(t.steps).toContainEqual({ ruleIndex: null, kind: 'rest', action: 'bound', quantity: 0.6 });
  });

  it('a second 0.4 (the ladder) and a keep of 0.4 add up: bound 0.2, free still 1.202', () => {
    const r = lensExposure([rule('reserve', 0.4), rule('include')], goldRow(0.4), NO_BRIDGE);
    expect(r.exposed[0].quantity).toBe(1.202);
    expect(r.trace[0].boxes).toMatchObject({ locked: 0.4, bound: 0.2 });
  });

  it('expose up to 0.9 lets only the 0.202 box out (scenario 2)', () => {
    const r = lensExposure([rule('include', 0.9)], goldRow(), NO_BRIDGE);
    expect(r.exposed[0].quantity).toBe(0.202);
    expect(r.trace[0].boxes!.exposed).toEqual([box(1, 0.202)]);
    expect(r.trace[0].steps).toContainEqual({ ruleIndex: 0, kind: 'include', action: 'exposed', quantity: 0.202 });
    // nothing is bound: no lock pins anything, the full boxes are simply private
    expect(r.trace[0].steps).toContainEqual({ ruleIndex: null, kind: 'rest', action: 'private', quantity: 2 });
  });

  it('expose up to 3 SCU of 4 SCU boxes exposes nothing', () => {
    const stock = freeStock([holding(7, 12)], new Map(), new Map([[7, boxRows(7, [box(4, 4, 3)])]]));
    const r = lensExposure([rule('include', 3)], stock, NO_BRIDGE);
    expect(r.exposed).toEqual([]);
    expect(r.trace[0].steps[0]).toEqual({ ruleIndex: 0, kind: 'include', action: 'exposed', quantity: 0 });
  });

  it('a cap trims whole boxes back: expose all, cap 1.5 → 1.202 stays out', () => {
    const r = lensExposure([rule('include'), rule('cap', 1.5)], goldRow(), NO_BRIDGE);
    expect(r.exposed[0].quantity).toBe(1.202);
    expect(r.trace[0].steps).toContainEqual({ ruleIndex: 1, kind: 'cap', action: 'trimmed', quantity: 1 });
    expect(r.trace[0].boxes!.exposed).toEqual([box(1, 1), box(1, 0.202)]);
  });

  it('hide pulls every box back', () => {
    const r = lensExposure([rule('include'), rule('exclude')], goldRow(), NO_BRIDGE);
    expect(r.exposed).toEqual([]);
    expect(r.trace[0].boxes!.exposed).toEqual([]);
    expect(r.remaining[0]).toMatchObject({ quantity: 2.202, held: 2.202, boxes: GOLD_BOXES() });
  });

  it('all-but 0.4 keeps the exact 0.4 and lets the leaving boxes out', () => {
    const r = lensExposure([rule('include', 0.4, { allBut: true })], goldRow(), NO_BRIDGE);
    expect(r.withheld[0].quantity).toBe(0.4);
    expect(r.exposed[0].quantity).toBe(1.202);
    expect(r.trace[0].boxes).toMatchObject({ bound: 0.6 });
  });

  it('remaining hands the next lens the boxes still here under the ladder lock only', () => {
    const r = lensExposure([rule('reserve', 0.4), rule('include', 1)], goldRow(), NO_BRIDGE);
    // one full box went out; the keep is per lens, so the rest is free again
    expect(r.exposed[0].quantity).toBe(1);
    expect(r.remaining).toEqual([
      {
        holdingId: 7, subjectUuid: GOLD, quality: 864, unit: 'scu',
        quantity: 1.202, held: 1.202, locked: 0, boxes: [box(1, 1), box(1, 0.202)],
      },
    ]);
  });

  it('a lock of everything exposes nothing and binds nothing', () => {
    const stock = goldRow(2.202);
    expect(stock).toEqual([]);
  });
});
