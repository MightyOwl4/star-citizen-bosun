/**
 * 044: the share payload carries the boxes a lens releases — merged
 * across the holdings behind an aggregated line, only when the caller
 * passes the exposure's trace (personal links that opted in).
 */
import { rowsPayload, samePayload } from '@/lib/api/lensShare';
import type { BoxSpec } from '@/lib/boxes';
import type { ExposureLine, LensRowTrace } from '@/lib/lensExposure';

const line = (quality: number, quantity: number): ExposureLine => ({
  subjectUuid: 'm-gold',
  quality,
  quantity,
  unit: 'scu',
});
const trace = (holdingId: number, quality: number, exposed: BoxSpec[]): LensRowTrace => ({
  row: { holdingId, subjectUuid: 'm-gold', quality, quantity: 1, unit: 'scu' },
  steps: [],
  boxes: { held: 1, locked: 0, bound: 0, exposed, free: exposed },
});

it('rowsPayload: with the trace, a line carries its exposed boxes merged across holdings; without, none', () => {
  const exposed = [line(864, 3.202), line(500, 1)];
  const t = [
    // q864 at two places: two full boxes here, one full and a partial there
    trace(1, 864, [{ capacity: 1, fill: 1, count: 2 }]),
    trace(2, 864, [{ capacity: 1, fill: 1, count: 1 }, { capacity: 1, fill: 0.202, count: 1 }]),
    // q500 is by quantity — no boxes known
    { row: { holdingId: 3, subjectUuid: 'm-gold', quality: 500, quantity: 1, unit: 'scu' }, steps: [] } as LensRowTrace,
  ];
  const withBoxes = rowsPayload(exposed, t);
  expect(withBoxes.rows[0]).toEqual({
    subject_uuid: 'm-gold',
    quality: 864,
    quantity: 3.202,
    unit: 'scu',
    boxes: [{ capacity: 1, fill: 1, count: 3 }, { capacity: 1, fill: 0.202, count: 1 }],
  });
  expect(withBoxes.rows[1]).toEqual({ subject_uuid: 'm-gold', quality: 500, quantity: 1, unit: 'scu' });
  // the org shape (and a link that did not opt in): no boxes key at all
  const plain = rowsPayload(exposed);
  expect(plain.rows.every((r) => !('boxes' in r))).toBe(true);
});

it('samePayload: boxes count, field by field — the sync must push when only the boxes moved', () => {
  const a = rowsPayload([line(864, 2)], [trace(1, 864, [{ capacity: 1, fill: 1, count: 2 }])]);
  const b = rowsPayload([line(864, 2)], [trace(1, 864, [{ capacity: 2, fill: 2, count: 1 }])]);
  expect(samePayload(a, a)).toBe(true);
  expect(samePayload(a, b)).toBe(false);
  expect(samePayload(a, rowsPayload([line(864, 2)]))).toBe(false);
  expect(samePayload(a, null)).toBe(false);
  expect(samePayload({ rows: [] }, { rows: [] })).toBe(true);
});
