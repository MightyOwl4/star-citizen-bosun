import {
  diffContributions,
  drainContributions,
  type ContributionLine,
  type StoredContribution,
} from '@/lib/orgContributions';
import type { FreeStockRow, LensRuleSpec } from '@/lib/lensExposure';

const IRON = '11111111-1111-4111-8111-111111111111';
const GOLD = '22222222-2222-4222-8222-222222222222';
const noBridge = new Map<string, string>();

const stock = (rows: Array<[string, number | null, number]>): FreeStockRow[] =>
  rows.map(([subjectUuid, quality, quantity], i) => ({
    holdingId: i + 1,
    subjectUuid,
    quality,
    quantity,
    unit: 'scu' as const,
  }));

const exposeAll: LensRuleSpec[] = [
  {
    kind: 'include',
    subjectUuids: null,
    subjectCategory: null,
    qualityMin: null,
    qualityMax: null,
    maxQuantity: null,
  },
];

const expose = (subject: string, max: number | null): LensRuleSpec[] => [
  {
    kind: 'include',
    subjectUuids: [subject],
    subjectCategory: null,
    qualityMin: null,
    qualityMax: null,
    maxQuantity: max,
  },
];

describe('drainContributions — the exclusive drain', () => {
  it('what org 1 takes, org 2 never sees', () => {
    const lines = drainContributions(
      [
        { memberId: 1, orgId: 10, rules: exposeAll },
        { memberId: 2, orgId: 20, rules: exposeAll },
      ],
      stock([[IRON, 681, 5]]),
      noBridge,
    );
    expect(lines).toEqual([
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 5, unit: 'scu' },
    ]);
  });

  it('a capped first attachment leaves the rest to the next', () => {
    const lines = drainContributions(
      [
        { memberId: 1, orgId: 10, rules: expose(IRON, 3.25) },
        { memberId: 2, orgId: 20, rules: exposeAll },
      ],
      stock([
        [IRON, 681, 5],
        [GOLD, 907, 1.239],
      ]),
      noBridge,
    );
    // lines come out in the engine's working order: subject, best
    // quality first — IRON (1111…) sorts before GOLD (2222…)
    expect(lines).toEqual([
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3.25, unit: 'scu' },
      { member_id: 2, org_id: 20, subject_uuid: IRON, quality: 681, quantity: 1.75, unit: 'scu' },
      { member_id: 2, org_id: 20, subject_uuid: GOLD, quality: 907, quantity: 1.239, unit: 'scu' },
    ]);
  });

  it("a reserve stays private to its lens but drains to nobody — the pool keeps it for the NEXT attachment", () => {
    const withKeep: LensRuleSpec[] = [
      {
        kind: 'reserve',
        subjectUuids: [IRON],
        subjectCategory: null,
        qualityMin: null,
        qualityMax: null,
        maxQuantity: 2,
      },
      ...exposeAll,
    ];
    const lines = drainContributions(
      [
        { memberId: 1, orgId: 10, rules: withKeep },
        { memberId: 2, orgId: 20, rules: exposeAll },
      ],
      stock([[IRON, 681, 5]]),
      noBridge,
    );
    expect(lines).toEqual([
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3, unit: 'scu' },
      { member_id: 2, org_id: 20, subject_uuid: IRON, quality: 681, quantity: 2, unit: 'scu' },
    ]);
  });
});

describe('diffContributions — the reconciler diff', () => {
  const desired: ContributionLine[] = [
    { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3.25, unit: 'scu' },
    { member_id: 1, org_id: 10, subject_uuid: GOLD, quality: null, quantity: 0.682, unit: 'scu' },
  ];

  it('fixed point: a state diffed against itself writes nothing', () => {
    const stored: StoredContribution[] = desired.map((d, i) => ({ id: i + 1, ...d }));
    expect(diffContributions(desired, stored)).toEqual({ upserts: [], deleteIds: [] });
  });

  it('DB round-trip: numeric-as-string still diffs to zero (the 0.8.2 regression)', () => {
    const stored: StoredContribution[] = desired.map((d, i) => ({
      id: i + 1,
      ...d,
      quantity: String(d.quantity),
    }));
    expect(diffContributions(desired, stored)).toEqual({ upserts: [], deleteIds: [] });
  });

  it('a moved quantity upserts, a vanished line deletes, the rest rests', () => {
    const stored: StoredContribution[] = [
      { id: 1, member_id: 1, subject_uuid: IRON, quality: 681, quantity: '2.000', unit: 'scu' },
      { id: 2, member_id: 1, subject_uuid: GOLD, quality: null, quantity: 0.682, unit: 'scu' },
      { id: 3, member_id: 1, subject_uuid: GOLD, quality: 500, quantity: 1, unit: 'scu' },
    ];
    expect(diffContributions(desired, stored)).toEqual({
      upserts: [desired[0]],
      deleteIds: [3],
    });
  });

  it('null quality and quality 0 are different lines', () => {
    const d: ContributionLine[] = [
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 0, quantity: 1, unit: 'scu' },
    ];
    const stored: StoredContribution[] = [
      { id: 1, member_id: 1, subject_uuid: IRON, quality: null, quantity: 1, unit: 'scu' },
    ];
    expect(diffContributions(d, stored)).toEqual({ upserts: [d[0]], deleteIds: [1] });
  });
});
