import {
  diffContributions,
  drainContributions,
  drainStashContributions,
  type ContributionLine,
  type StoredContribution,
} from '@/lib/orgContributions';
import type { FreeStockRow, LensRuleSpec } from '@/lib/lensExposure';
import type { StashRow } from '@/lib/stash';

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
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 5, unit: 'scu', shelf: 'materials', stats: null },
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
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3.25, unit: 'scu', shelf: 'materials', stats: null },
      { member_id: 2, org_id: 20, subject_uuid: IRON, quality: 681, quantity: 1.75, unit: 'scu', shelf: 'materials', stats: null },
      { member_id: 2, org_id: 20, subject_uuid: GOLD, quality: 907, quantity: 1.239, unit: 'scu', shelf: 'materials', stats: null },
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
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3, unit: 'scu', shelf: 'materials', stats: null },
      { member_id: 2, org_id: 20, subject_uuid: IRON, quality: 681, quantity: 2, unit: 'scu', shelf: 'materials', stats: null },
    ]);
  });
});

describe('diffContributions — the reconciler diff', () => {
  const desired: ContributionLine[] = [
    { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 681, quantity: 3.25, unit: 'scu', shelf: 'materials', stats: null },
    { member_id: 1, org_id: 10, subject_uuid: GOLD, quality: null, quantity: 0.682, unit: 'scu', shelf: 'materials', stats: null },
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
      { member_id: 1, org_id: 10, subject_uuid: IRON, quality: 0, quantity: 1, unit: 'scu', shelf: 'materials', stats: null },
    ];
    const stored: StoredContribution[] = [
      { id: 1, member_id: 1, subject_uuid: IRON, quality: null, quantity: 1, unit: 'scu' },
    ];
    expect(diffContributions(d, stored)).toEqual({ upserts: [d[0]], deleteIds: [1] });
  });
});

// ---- 050: the stash shelf ------------------------------------------

describe('the stash shelf', () => {
  const HELMET = '33333333-3333-4333-8333-333333333333';
  const gear: FreeStockRow[] = [{ holdingId: 9, subjectUuid: HELMET, quality: 883, quantity: 3, unit: 'count' }];
  const row = (pct: string): StashRow =>
    ({ key: `${HELMET}|883`, itemUuid: HELMET, quality: 883, primeStat: { name: 'Damage reduction', pct }, ingredients: [] }) as unknown as StashRow;
  const drained = () =>
    drainStashContributions(
      [
        { memberId: 1, orgId: 10, rules: expose(HELMET, 2) },
        { memberId: 2, orgId: 20, rules: exposeAll },
      ],
      gear,
      new Map(),
      [row('+45%')],
    );

  it('drains the pieces in attachment order onto the items shelf, stats as text', () => {
    const stats = { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [] };
    expect(drained()).toEqual([
      { member_id: 1, org_id: 10, subject_uuid: HELMET, quality: 883, quantity: 2, unit: 'count', shelf: 'items', stats },
      { member_id: 2, org_id: 20, subject_uuid: HELMET, quality: 883, quantity: 1, unit: 'count', shelf: 'items', stats },
    ]);
  });

  it('051: a set line tells the pool its name and pieces, without stats per piece; a rename is a write', () => {
    const SET = '44444444-4444-4444-8444-444444444444';
    const setRow = (name: string): StashRow =>
      ({
        key: `${SET}|883`, itemUuid: SET, quality: 883, primeStat: null, ingredients: [],
        set: { name, pieces: [{ itemUuid: HELMET, quality: 883, name: 'Helmet', stats: { prime: null, lines: [{ name: 'x', pct: '+1%' }] } }] },
      }) as unknown as StashRow;
    const drain = (name: string) =>
      drainStashContributions(
        [{ memberId: 1, orgId: 10, rules: exposeAll }],
        [{ holdingId: 9, subjectUuid: SET, quality: 883, quantity: 2, unit: 'count' }],
        new Map(),
        [setRow(name)],
      );
    const desired = drain('Defiance suit');
    expect(desired[0].stats).toEqual({
      prime: null, lines: [],
      set: { name: 'Defiance suit', pieces: [{ item_uuid: HELMET, quality: 883 }] },
    });
    const stored: StoredContribution[] = desired.map((d, i) => ({
      id: i + 1, member_id: d.member_id, subject_uuid: d.subject_uuid, quality: d.quality,
      quantity: String(d.quantity), unit: d.unit, shelf: 'items', stats: JSON.parse(JSON.stringify(d.stats)),
    }));
    expect(diffContributions(desired, stored)).toEqual({ upserts: [], deleteIds: [] });
    expect(diffContributions(drain('Renamed'), stored).upserts).toHaveLength(1);
  });

  it('fixed point through jsonb; a re-rolled stat or a moved shelf is a write', () => {
    const desired = drained();
    // the stored side: keys reordered by the database
    const stored: StoredContribution[] = desired.map((d, i) => ({
      id: i + 1,
      member_id: d.member_id,
      subject_uuid: d.subject_uuid,
      quality: d.quality,
      quantity: String(d.quantity),
      unit: d.unit,
      shelf: 'items',
      stats: { lines: [], prime: { pct: '+45%', name: 'Damage reduction' } },
    }));
    expect(diffContributions(desired, stored)).toEqual({ upserts: [], deleteIds: [] });
    const rerolled = stored.map((s) => ({ ...s, stats: { lines: [], prime: { pct: '+46%', name: 'Damage reduction' } } }));
    expect(diffContributions(desired, rerolled).upserts).toHaveLength(2);
    // a row read before the shelves existed counts as materials
    const preShelf = stored.map(({ shelf: _s, ...rest }) => rest);
    expect(diffContributions(desired, preShelf).upserts).toHaveLength(2);
  });
});
