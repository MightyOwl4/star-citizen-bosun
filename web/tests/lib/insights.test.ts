import { expect, it } from 'vitest';
import {
  BUNDLE_KEY,
  OTHER_KEY,
  balanceScales,
  dailySeries,
  dayMs,
  earners,
  niceTicks,
  refinedTotals,
  shareWords,
  topSlices,
} from '@/lib/insights';

const s = (key: string, value: number) => ({ key, label: key, value });

it('a pie keeps the biggest slices and folds the rest into Other', () => {
  const rows = 'abcdefghij'.split('').map((k, i) => s(k, 10 - i));
  const out = topSlices(rows, 7);
  expect(out.map((r) => r.key)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', OTHER_KEY]);
  expect(out.at(-1)).toMatchObject({ label: 'Other (3)', value: 3 + 2 + 1 });
});

it('a lone leftover keeps its name; empty and negative rows are dropped; order is by value', () => {
  const rows = [s('z', 0), s('b', 2), s('a', 5), s('c', 1), s('n', -3)];
  expect(topSlices(rows, 2).map((r) => r.key)).toEqual(['a', 'b', 'c']);
});

it('a share is a whole percent, and a sliver is never 0%', () => {
  expect(shareWords(1, 3)).toBe('33%');
  expect(shareWords(1, 1000)).toBe('<1%');
  expect(shareWords(0, 10)).toBe('0%');
  expect(shareWords(5, 0)).toBe('0%');
});

it('refined totals add every quality of a material, in SCU, within the period', () => {
  const yields = [
    { material_uuid: 'gold', yield_cscu: 250, captured_at: '2026-12-10T00:00:00Z' },
    { material_uuid: 'gold', yield_cscu: 150, captured_at: '2026-12-11T00:00:00Z' },
    { material_uuid: 'iron', yield_cscu: 1000, captured_at: '2026-06-01T00:00:00Z' },
  ];
  expect(refinedTotals(yields, null)).toEqual([
    { materialUuid: 'iron', scu: 10, lines: 1 },
    { materialUuid: 'gold', scu: 4, lines: 2 },
  ]);
  expect(refinedTotals(yields, new Date('2026-12-01T00:00:00Z').getTime())).toEqual([
    { materialUuid: 'gold', scu: 4, lines: 2 },
  ]);
});

it('earners add sales and purchases per item; an unpriced line counts nothing, a bundle is its own row', () => {
  const line = (over: object) => ({ material_uuid: null, item_uuid: null, quantity: 1, unit: 'scu' as const, amount: null, ...over });
  const rows = earners(
    [
      {
        direction: 'sell',
        traded_at: '2026-12-10T00:00:00Z',
        lines: [line({ material_uuid: 'gold', quantity: 4, amount: 400 }), line({ item_uuid: 'gun', unit: 'count', amount: 50 })],
      },
      { direction: 'buy', traded_at: '2026-12-11T00:00:00Z', lines: [line({ material_uuid: 'gold', quantity: 1, amount: 90 })] },
      {
        direction: 'sell',
        traded_at: '2026-12-12T00:00:00Z',
        lines: [line({ item_uuid: 'gun', unit: 'count' }), line({ quantity: 1, unit: 'count', amount: 1000 })],
      },
      { direction: 'sell', traded_at: '2026-01-01T00:00:00Z', lines: [line({ material_uuid: 'old', amount: 9999 })] },
    ],
    new Date('2026-12-01T00:00:00Z').getTime(),
  );
  expect(rows).toEqual([
    { key: BUNDLE_KEY, subject: 'bundle', unit: 'count', soldQty: 0, earned: 1000, boughtQty: 0, spent: 0 },
    { key: 'gold', subject: 'material', unit: 'scu', soldQty: 4, earned: 400, boughtQty: 1, spent: 90 },
    { key: 'gun', subject: 'item', unit: 'count', soldQty: 1, earned: 50, boughtQty: 0, spent: 0 },
  ]);
});

it('the balance plot runs to today, is at least a week wide, and leaves air around the range', () => {
  const today = dayMs('2026-12-14') + 3_600_000;
  const days = [{ day: '2026-12-13', opening: 100, low: 100, high: 300, closing: 200, readings: 3 }];
  const { x0, x1, y0, y1 } = balanceScales(days, today);
  expect(x1).toBe(dayMs('2026-12-14'));
  expect(x0).toBe(dayMs('2026-12-08'));
  expect(y0).toBeLessThan(100);
  expect(y0).toBeGreaterThanOrEqual(0);
  expect(y1).toBeGreaterThan(300);
});

it('the daily series has a point for every day to today; an unplayed day keeps the last close', () => {
  const d = (day: string, opening: number, closing: number) => ({ day, opening, low: opening, high: closing, closing, readings: 1 });
  const series = dailySeries([d('2026-12-10', 100, 200), d('2026-12-12', 200, 50)], dayMs('2026-12-14') + 5);
  expect(series.map((s) => [new Date(s.ms).toISOString().slice(0, 10), s.closing, s.played !== null])).toEqual([
    ['2026-12-10', 200, true],
    ['2026-12-11', 200, false],
    ['2026-12-12', 50, true],
    ['2026-12-13', 50, false],
    ['2026-12-14', 50, false],
  ]);
  expect(dailySeries([])).toEqual([]);
});

it('axis ticks are round values inside the range', () => {
  expect(niceTicks(0, 10_000_000)).toEqual([0, 2_500_000, 5_000_000, 7_500_000, 10_000_000]);
  expect(niceTicks(5, 5)).toEqual([5]);
});
