/**
 * 044: the share payload carries the boxes a lens releases — merged
 * across the holdings behind an aggregated line, only when the caller
 * passes the exposure's trace (personal links that opted in).
 */
import { rowsPayload, samePayload, stashRowsPayload } from '@/lib/api/lensShare';
import type { StashRow } from '@/lib/stash';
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

// ---- 050: a stash lens's payload ------------------------------------

const gear = (subjectUuid: string, quality: number, quantity: number): ExposureLine => ({
  subjectUuid, quality, quantity, unit: 'count',
});
const stashRow = (itemUuid: string, quality: number, over: Partial<StashRow> = {}): StashRow =>
  ({ key: `${itemUuid}|${quality}`, itemUuid, quality, primeStat: null, ingredients: [], ...over }) as StashRow;

it('stashRowsPayload: a gear list — kind items, stats as text, never a slot quality or a box', () => {
  const rows = [
    stashRow('helmet', 883, {
      primeStat: { name: 'Damage reduction', pct: '+45%' },
      ingredients: [
        { slotOrdinal: 0, propName: 'Damage reduction', tier: 'primary', quality: 907, valuePct: '+30%' },
      ] as StashRow['ingredients'],
    }),
    stashRow('pistol', 963),
  ];
  const payload = stashRowsPayload([gear('helmet', 883, 2), gear('pistol', 963, 1)], rows);
  expect(payload).toEqual({
    kind: 'items',
    rows: [
      {
        subject_uuid: 'helmet', quality: 883, quantity: 2, unit: 'count',
        stats: { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [{ name: 'Damage reduction', pct: '+30%' }] },
      },
      // nothing known about the pistol's stats: no stats key at all
      { subject_uuid: 'pistol', quality: 963, quantity: 1, unit: 'count' },
    ],
  });
  expect(JSON.stringify(payload)).not.toContain('907');
});

it('samePayload: the kind and the stats count, key order does not', () => {
  const rows = [stashRow('helmet', 883, { primeStat: { name: 'Damage reduction', pct: '+45%' } })];
  const a = stashRowsPayload([gear('helmet', 883, 2)], rows);
  // the stored side: round-tripped through jsonb, keys reordered
  const stored = JSON.parse(
    JSON.stringify({
      rows: [{ stats: { lines: [], prime: { pct: '+45%', name: 'Damage reduction' } }, unit: 'count', quantity: 2, quality: 883, subject_uuid: 'helmet' }],
      kind: 'items',
    }),
  );
  expect(samePayload(a, stored)).toBe(true);
  // a re-rolled stat is a drift
  const rerolled = stashRowsPayload([gear('helmet', 883, 2)], [stashRow('helmet', 883, { primeStat: { name: 'Damage reduction', pct: '+46%' } })]);
  expect(samePayload(rerolled, stored)).toBe(false);
  // stats appearing or vanishing is a drift
  expect(samePayload(stashRowsPayload([gear('helmet', 883, 2)], []), stored)).toBe(false);
  // the same rows under another kind are another payload
  expect(samePayload({ rows: a.rows }, stored)).toBe(false);
});
