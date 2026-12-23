import { expect, it } from 'vitest';
import {
  BUNDLE_KEY,
  OTHER_KEY,
  bucketSeries,
  chainDays,
  dailySeries,
  dayMs,
  durationWords,
  earners,
  mergeEstimated,
  niceTicks,
  playSeries,
  playSummary,
  refinedTotals,
  seriesWindow,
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

it('the plot shows the last days asked for and fits its range to what is shown', () => {
  const d = (day: string, low: number, high: number) => ({ day, opening: low, low, high, closing: high, readings: 2 });
  const series = dailySeries([d('2026-12-01', 10, 20), d('2026-12-10', 1000, 3000), d('2026-12-12', 2000, 2500)], dayMs('2026-12-12'));
  const all = seriesWindow(series, 90);
  expect(all.shown).toHaveLength(12);
  expect(all.y0).toBeLessThan(10);
  const week = seriesWindow(series, 4);
  expect(week.shown.map((s) => s.played !== null)).toEqual([false, true, false, true]);
  // the first shown day is unplayed and still sits at the old close of 20
  expect(week.y0).toBe(0);
  expect(week.y1).toBeGreaterThan(3000);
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

it('a day opens at the previous close, and its range takes that in', () => {
  const d = (day: string, opening: number, low: number, high: number, closing: number) => ({ day, opening, low, high, closing, readings: 2 });
  expect(chainDays([d('2026-12-10', 100, 100, 300, 300), d('2026-12-12', 210, 210, 220, 220), d('2026-12-13', 500, 400, 500, 400)])).toEqual([
    d('2026-12-10', 100, 100, 300, 300),
    // fell from 300 before its first reading: a falling day, high 300
    d('2026-12-12', 300, 210, 300, 220),
    d('2026-12-13', 220, 220, 500, 400),
  ]);
});

it('axis ticks are round values inside the range', () => {
  expect(niceTicks(0, 10_000_000)).toEqual([0, 2_500_000, 5_000_000, 7_500_000, 10_000_000]);
  expect(niceTicks(5, 5)).toEqual([5]);
});

const play = (day: string, seconds: number, sessions = 1, longest = seconds) => ({ day, sessions, seconds, longest });

it('playtime has a slot for every day to today, empty where the game was not started', () => {
  const slots = playSeries([play('2026-12-10', 3600), play('2026-12-12', 7200, 2, 5000)], dayMs('2026-12-13'));
  expect(slots.map((s) => s.played?.seconds ?? null)).toEqual([3600, null, 7200, null]);
  expect(playSeries([])).toEqual([]);
});

it('a playtime summary covers the last days asked for, today included', () => {
  const days = [play('2026-12-01', 3600), play('2026-12-08', 1800), play('2026-12-14', 7200, 2, 5400)];
  const today = dayMs('2026-12-14');
  expect(playSummary(days, 7, today)).toEqual({ span: 7, seconds: 9000, sessions: 3, daysPlayed: 2, longest: 5400 });
  expect(playSummary(days, 30, today)).toMatchObject({ seconds: 12600, sessions: 4, daysPlayed: 3 });
  expect(playSummary([], 7, today)).toEqual({ span: 7, seconds: 0, sessions: 0, daysPlayed: 0, longest: 0 });
});

it('a duration reads in hours and minutes', () => {
  expect(durationWords(12600)).toBe('3 h 30 min');
  expect(durationWords(2700)).toBe('45 min');
  expect(durationWords(7200)).toBe('2 h');
  expect(durationWords(20)).toBe('under a minute');
  expect(durationWords(0)).toBe('0 min');
});

it('estimated days go in front of the read ones and stop where readings begin', () => {
  const d = (day: string, opening: number, closing: number, readings = 1) => ({
    day, opening, low: Math.min(opening, closing), high: Math.max(opening, closing), closing, readings,
  });
  const read = [d('2026-12-13', 900, 1000, 3), d('2026-12-14', 1000, 700)];
  const merged = mergeEstimated(read, [d('2026-12-10', 400, 600), d('2026-12-13', 600, 950, 2), d('2026-12-14', 1, 2)]);
  expect(merged.map((m) => [m.day, m.opening, m.closing, m.readings, m.estimated ?? false])).toEqual([
    ['2026-12-10', 400, 600, 1, true],
    // the shared day: the read day, opened where the estimate opened it
    ['2026-12-13', 600, 1000, 5, true],
    ['2026-12-14', 1000, 700, 1, false],
  ]);
  expect(merged[1].low).toBe(600);
  // no reading, no anchor: nothing is shown
  expect(mergeEstimated([], [d('2026-12-10', 400, 600)])).toEqual([]);
  expect(mergeEstimated(read, [])).toEqual(read);
});

it('finer candles: a slot per bucket up to now; before the first one the balance sits at the carry, or the series starts there', () => {
  const H = 3_600_000;
  const t = (iso: string) => new Date(`${iso}:00Z`).getTime();
  const b = (iso: string, opening: number, closing: number) => ({
    ms: t(iso), opening, low: Math.min(opening, closing), high: Math.max(opening, closing), closing, readings: 1,
  });
  const buckets = [b('2026-12-17T08:00', 1, 2), b('2026-12-18T10:00', 100, 300), b('2026-12-18T12:00', 300, 250)];
  const o = { step: H, end: t('2026-12-18T13:40'), slots: 6 };
  // 08:00 … 13:00; the bucket of the day before is outside the window
  expect(bucketSeries(buckets, { ...o, carry: 100 }).map((s) => [new Date(s.ms).getUTCHours(), s.closing, s.played !== null])).toEqual([
    [8, 100, false],
    [9, 100, false],
    [10, 300, true],
    [11, 300, false],
    [12, 250, true],
    [13, 250, false],
  ]);
  // the readings begin inside the window: nothing is drawn before them
  expect(bucketSeries(buckets, { ...o, carry: null }).map((s) => new Date(s.ms).getUTCHours())).toEqual([10, 11, 12, 13]);
  // nothing moved in the window: flat at the carry, or nothing at all
  expect(bucketSeries([], { ...o, carry: 70 }).map((s) => s.closing)).toEqual([70, 70, 70, 70, 70, 70]);
  expect(bucketSeries([], { ...o, carry: null })).toEqual([]);
  // six-hour buckets end in the one now falls in
  expect(bucketSeries([], { step: 6 * H, end: t('2026-12-18T13:40'), slots: 2, carry: 5 }).map((s) => new Date(s.ms).getUTCHours())).toEqual([6, 12]);
});

it('a donation earns nothing and buys nothing: it stays out of the earners (068)', () => {
  const line = (over: object) => ({ material_uuid: 'm', item_uuid: null, quantity: 2, unit: 'scu' as const, amount: 0 as number | null, ...over });
  const rows = earners(
    [
      { direction: 'sell', traded_at: '2026-12-22T10:00:00Z', lines: [line({ amount: 100 })] },
      { direction: 'donate', traded_at: '2026-12-22T10:00:00Z', lines: [line({ amount: null }), line({ material_uuid: null, quantity: 1, unit: 'count', amount: 500 })] },
    ],
    null,
  );
  expect(rows).toEqual([{ key: 'm', subject: 'material', unit: 'scu', soldQty: 2, earned: 100, boughtQty: 0, spent: 0 }]);
});

describe('earners: sold sets (070)', () => {
  it('a set sale is a row of its own, counted in sets; a plain bundle stays the bundle row', async () => {
    const { earners, BUNDLE_KEY, SET_KEY_PREFIX } = await import('@/lib/insights');
    const bundle = (amount: number, quantity = 1, set_name: string | null = null) => ({
      material_uuid: null, item_uuid: null, quantity, unit: 'count' as const, amount, set_name,
    });
    const piece = { material_uuid: null, item_uuid: 'helm', quantity: 2, unit: 'count' as const, amount: null };
    const rows = earners(
      [
        { direction: 'sell', traded_at: '2026-12-01T00:00:00Z', lines: [piece, bundle(4_000_000, 2, 'Woodland suit')] },
        { direction: 'sell', traded_at: '2026-12-02T00:00:00Z', lines: [piece, bundle(2_500_000, 1, 'Woodland suit')] },
        { direction: 'sell', traded_at: '2026-12-03T00:00:00Z', lines: [piece, bundle(100_000)] },
      ],
      null,
    );
    expect(rows.map((r) => [r.key, r.subject, r.soldQty, r.earned])).toEqual([
      [SET_KEY_PREFIX + 'Woodland suit', 'set', 3, 6_500_000],
      [BUNDLE_KEY, 'bundle', 0, 100_000],
    ]);
  });
});

describe('sinceOf', () => {
  it('month is the last 30 days, recent the logbook window, all has no start', async () => {
    const { sinceOf } = await import('@/lib/insights');
    const now = Date.UTC(2026, 11, 23);
    expect(sinceOf('month', 90, now)).toBe(now - 30 * 86_400_000);
    expect(sinceOf('recent', 90, now)).toBe(now - 90 * 86_400_000);
    expect(sinceOf('all', 90, now)).toBeNull();
  });
});
