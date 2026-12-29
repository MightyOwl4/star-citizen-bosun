import {
  boxesAsText,
  boxesNote,
  boxState,
  CAPACITIES,
  describeBox,
  fillIsFull,
  groupBoxes,
  isCapacity,
  isStale,
  staleSince,
  sumBoxes,
  toPayload,
  toSpec,
  undescribedOf,
  validateBox,
} from '@/lib/boxes';
import type { HoldingBoxRow } from '@/types/materials';

const row = (p: Partial<HoldingBoxRow>): HoldingBoxRow => ({
  id: 1, holding_id: 7, capacity_scu: 4, fill_scu: 4, count: 1, source: 'manual', written_at: '2026-11-08T10:00:00Z',
  ...p,
});

it('the vocabulary is the eight box sizes, the eighth-SCU box among them', () => {
  expect(CAPACITIES).toEqual([0.125, 1, 2, 4, 8, 16, 24, 32]);
  expect(isCapacity(0.125)).toBe(true);
  expect(isCapacity(4)).toBe(true);
  expect(isCapacity(5)).toBe(false);
});

it('sumBoxes: count × fill, rounded to the milli-SCU', () => {
  expect(sumBoxes([{ capacity: 4, fill: 4, count: 3 }, { capacity: 1, fill: 0.722, count: 2 }])).toBe(13.444);
  // float dust never leaks: 0.1 + 0.2 territory
  expect(sumBoxes([{ capacity: 1, fill: 0.1, count: 1 }, { capacity: 1, fill: 0.2, count: 1 }])).toBe(0.3);
  expect(sumBoxes([])).toBe(0);
});

it('the state is derived (043 v2): exact, partial below, over above — only over is stale', () => {
  const boxes = [{ capacity: 4, fill: 4, count: 1 }, { capacity: 1, fill: 0.722, count: 1 }];
  expect(boxState(4.722, boxes)).toBe('exact');
  expect(boxState(4.7220001, boxes)).toBe('exact'); // dust
  expect(boxState(4.5, boxes)).toBe('over'); // a craft took some: which box? unknown
  expect(boxState(9, boxes)).toBe('partial'); // refined output landed: the boxes still hold
  expect(boxState(4.5, [])).toBe('none');
  expect(isStale(4.5, boxes)).toBe(true);
  expect(isStale(9, boxes)).toBe(false);
  expect(isStale(4.5, [])).toBe(false);
  expect(undescribedOf(9, boxes)).toBe(4.278);
  expect(undescribedOf(4.5, boxes)).toBe(0);
  expect(undescribedOf(4.722, boxes)).toBe(0);
});

it('staleSince is the newest row; null without rows', () => {
  expect(staleSince([])).toBeNull();
  expect(
    staleSince([
      row({ written_at: '2026-11-08T10:00:00Z' }),
      row({ id: 2, written_at: '2026-11-10T09:30:00Z' }),
      row({ id: 3, written_at: '2026-11-09T23:59:59Z' }),
    ]),
  ).toBe('2026-11-10T09:30:00Z');
});

it('validateBox mirrors the server rules and says why', () => {
  expect(validateBox({ capacity: 4, fill: 4, count: 3 })).toBeNull();
  expect(validateBox({ capacity: 1, fill: 0.722, count: 1 })).toBeNull();
  expect(validateBox({ capacity: 5, fill: 1, count: 1 })).toBe('5 SCU is not a box size');
  expect(validateBox({ capacity: 1, fill: 1.2, count: 1 })).toBe('fill 1.2 exceeds a 1 SCU box');
  expect(validateBox({ capacity: 1, fill: 0, count: 1 })).toBe('fill must be positive');
  expect(validateBox({ capacity: 1, fill: 1, count: 0 })).toBe('count must be a positive whole number');
  expect(validateBox({ capacity: 1, fill: 1, count: 1.5 })).toBe('count must be a positive whole number');
});

it('describeBox: full boxes say so, partials show the fill', () => {
  expect(describeBox({ capacity: 4, fill: 4, count: 3 })).toBe('3 × 4 SCU · full');
  expect(describeBox({ capacity: 1, fill: 0.722, count: 1 })).toBe('1 × 1 SCU · 0.722');
  expect(fillIsFull({ capacity: 24, fill: 24 })).toBe(true);
  expect(fillIsFull({ capacity: 24, fill: 23.999 })).toBe(false);
});

it('boxesAsText: one line per content, biggest first, pieces summed across lines, WTS style', () => {
  // the Stileron q681 screen (2026-11-17): eight box lines, six contents
  const text = boxesAsText([
    { capacity: 1, fill: 0.186, count: 1 },
    { capacity: 2, fill: 2, count: 1 },
    { capacity: 1, fill: 0.415, count: 1 },
    { capacity: 1, fill: 1, count: 1 },
    { capacity: 1, fill: 0.946, count: 1 },
    { capacity: 1, fill: 1, count: 2 },
    { capacity: 1, fill: 0.871, count: 1 },
  ]);
  expect(text).toBe(
    ['2 SCU - 1 pcs', '1 SCU - 3 pcs', '0.946 SCU - 1 pcs', '0.871 SCU - 1 pcs', '0.415 SCU - 1 pcs', '0.186 SCU - 1 pcs'].join('\n'),
  );
  // content, not container: a 2 SCU box holding 1 joins the full 1 SCU boxes
  expect(boxesAsText([{ capacity: 2, fill: 1, count: 1 }, { capacity: 1, fill: 1, count: 2 }])).toBe('1 SCU - 3 pcs');
  expect(boxesAsText([])).toBe('');
});

it('groupBoxes: full boxes merge per size largest first; one partial keeps its fill, more become churn', () => {
  expect(
    groupBoxes([
      { capacity: 4, fill: 4, count: 2 },
      { capacity: 32, fill: 32, count: 1 },
      { capacity: 4, fill: 4, count: 1 },
      { capacity: 1, fill: 0.722, count: 1 },
    ]),
  ).toEqual([
    { kind: 'box', capacity: 32, count: 1, fill: 32 },
    { kind: 'box', capacity: 4, count: 3, fill: 4 },
    { kind: 'box', capacity: 1, count: 1, fill: 0.722 },
  ]);
  const churn = [
    { capacity: 2, fill: 0.5, count: 2 },
    { capacity: 1, fill: 0.3, count: 1 },
  ];
  expect(groupBoxes([{ capacity: 1, fill: 1, count: 1 }, ...churn])).toEqual([
    { kind: 'box', capacity: 1, count: 1, fill: 1 },
    { kind: 'churn', boxes: 3, volume: 1.3, lines: churn },
  ]);
  expect(groupBoxes([])).toEqual([]);
});

it('rows round-trip to editor specs and RPC payloads', () => {
  // numeric columns can arrive as strings from PostgREST
  const r = row({ capacity_scu: '4' as unknown as number, fill_scu: '3.5' as unknown as number, count: 2 });
  expect(toSpec(r)).toEqual({ capacity: 4, fill: 3.5, count: 2 });
  expect(toPayload({ capacity: 1, fill: 0.72249, count: 1 })).toEqual({ capacity: 1, fill: 0.722, count: 1 });
});

it('boxesNote lists boxes per place in the hover text and flags stale holdings', () => {
  const sound = [row({ capacity_scu: 4, fill_scu: 4, count: 3 }), row({ id: 2, capacity_scu: 1, fill_scu: 0.722, count: 1 })];
  expect(boxesNote([{ place: 'Everus Harbor', quantity: 12.722, rows: sound }])).toEqual({
    hint: 'Everus Harbor: 3 × 4 SCU · full, 1 × 1 SCU · 0.722',
    stale: undefined,
  });
  // a craft took 1.5 SCU after the boxes were written
  expect(
    boxesNote([
      { place: 'Everus Harbor', quantity: 11.222, rows: sound },
      { place: 'MIC-L5', quantity: 4, rows: [] },
    ]),
  ).toEqual({
    hint: 'Everus Harbor: 3 × 4 SCU · full, 1 × 1 SCU · 0.722',
    stale: 'Everus Harbor: boxes stale since 2026-11-08 · total 11.222, boxes 12.722',
    unknown: 'MIC-L5: boxes unknown — scan or enter them',
  });
  // 043 v2: stock on top of the boxes is partial — named, and not stale
  expect(boxesNote([{ place: 'Everus Harbor', quantity: 13.5, rows: sound }])).toEqual({
    hint: 'Everus Harbor: 3 × 4 SCU · full, 1 × 1 SCU · 0.722 + 0.778 undescribed',
    stale: undefined,
    unknown: undefined,
    partial: 'Everus Harbor: 0.778 SCU undescribed — scan to describe it',
  });
  // a holding with no box row is unknown, not stale; an empty one says nothing
  expect(boxesNote([{ place: 'MIC-L5', quantity: 4, rows: [] }])).toEqual({
    hint: undefined,
    stale: undefined,
    unknown: 'MIC-L5: boxes unknown — scan or enter them',
  });
  expect(boxesNote([{ place: 'MIC-L5', quantity: 0, rows: [] }])).toEqual({ hint: undefined, stale: undefined, unknown: undefined });
});
