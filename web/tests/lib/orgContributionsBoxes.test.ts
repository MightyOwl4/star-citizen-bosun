/** 043 — the exclusive drain hands whole boxes down the line */
import { describe, expect, it } from 'vitest';
import { drainContributions } from '@/lib/orgContributions';
import type { FreeStockRow, LensRuleSpec } from '@/lib/lensExposure';

const GOLD = '22222222-2222-4222-8222-222222222222';
const noBridge = new Map<string, string>();

const expose = (max: number | null): LensRuleSpec[] => [
  { kind: 'include', subjectUuids: [GOLD], subjectCategory: null, qualityMin: null, qualityMax: null, maxQuantity: max },
];

const gold: FreeStockRow = {
  holdingId: 1,
  subjectUuid: GOLD,
  quality: 864,
  quantity: 2.202,
  unit: 'scu',
  held: 2.202,
  locked: 0,
  boxes: [{ capacity: 1, fill: 1, count: 2 }, { capacity: 1, fill: 0.202, count: 1 }],
};

describe('drainContributions over boxed stock', () => {
  it('org 1 takes whole boxes under its budget; org 2 gets the boxes that are left', () => {
    const lines = drainContributions(
      [
        { memberId: 1, orgId: 10, rules: expose(1.5) },
        { memberId: 2, orgId: 20, rules: expose(null) },
      ],
      [gold],
      noBridge,
    );
    expect(lines.map((l) => [l.org_id, l.quantity])).toEqual([
      [10, 1.202], // one 1 SCU box and the partial fit under 1.5
      [20, 1], // the other full box
    ]);
  });
});
