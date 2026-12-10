import type { OrgContributionRow } from '@/lib/api/orgs';
import { contributionsToStock, orgGearCategories, orgStashPayload, saneQuantity } from '@/lib/orgLensStock';
import { poolStash } from '@/pages/OrgStash';

const row = (id: number, quantity: unknown): OrgContributionRow =>
  ({
    id,
    member_id: 1,
    org_id: 1,
    user_id: 'u',
    subject_uuid: 'm',
    quality: 500,
    quantity: quantity as number,
    unit: 'scu',
    updated_at: '2026-11-04T00:00:00Z',
  }) as OrgContributionRow;

it('a pool row is another client\'s number: only finite positives count (038 H3)', () => {
  expect(saneQuantity(1.23456)).toBe(1.235);
  expect(saneQuantity('2.5')).toBe(2.5);
  expect(saneQuantity(Infinity)).toBe(0);
  expect(saneQuantity(Number.NaN)).toBe(0);
  expect(saneQuantity(-4)).toBe(0);
  expect(saneQuantity(null)).toBe(0);
  expect(saneQuantity('1e400')).toBe(0);
});

it('poisoned rows drop out of the stock instead of poisoning the payload', () => {
  const stock = contributionsToStock([row(1, 3), row(2, Infinity), row(3, 'junk'), row(4, 0.5)]);
  expect(stock.map((r) => [r.holdingId, r.quantity])).toEqual([
    [1, 3],
    [4, 0.5],
  ]);
});

// ---- 050: the org's gear shelf --------------------------------------

describe('orgStashPayload / poolStash (050)', () => {
  const HELMET = '33333333-3333-4333-8333-333333333333';
  const stats = (pct: string) => ({ prime: { name: 'Damage reduction', pct }, lines: [] });
  const gearRow = (id: number, member: number, quantity: number, pct: string | null, quality = 883) =>
    ({
      id, member_id: member, org_id: 10, user_id: `user-${member}`, subject_uuid: HELMET, quality, quantity,
      unit: 'count', shelf: 'items', stats: pct === null ? null : stats(pct), updated_at: `2026-12-0${id}T10:00:00Z`,
    }) as OrgContributionRow;
  const line = (quality: number, quantity: number) => ({ subjectUuid: HELMET, quality, quantity, unit: 'count' as const });

  it('a line carries its stats only when every roll behind it reads the same', () => {
    const same = orgStashPayload([line(883, 3)], [gearRow(1, 1, 2, '+45%'), gearRow(2, 2, 1, '+45%')]);
    expect(same).toEqual({
      kind: 'items',
      rows: [{ subject_uuid: HELMET, quality: 883, quantity: 3, unit: 'count', stats: stats('+45%') }],
    });
    const mixed = orgStashPayload([line(883, 3)], [gearRow(1, 1, 2, '+45%'), gearRow(2, 2, 1, '+41%')]);
    expect(mixed.rows[0]).toEqual({ subject_uuid: HELMET, quality: 883, quantity: 3, unit: 'count' });
  });

  it('the Stash tab pools by item, quality and roll, naming the holders', () => {
    const lines = poolStash(
      [gearRow(1, 1, 2, '+45%'), gearRow(2, 2, 1, '+45%'), gearRow(3, 2, 4, '+41%')],
      (memberId) => (memberId === 1 ? 'ann' : 'bob'),
      () => ({ name: 'Defiance Helmet', type: 'Armor', subtype: 'Helmet' }),
    );
    expect(lines.map((l) => [l.total, l.holders.map((h) => `${h.handle}:${h.quantity}`), l.asOf])).toEqual([
      [3, ['ann:2', 'bob:1'], '2026-12-02T10:00:00Z'],
      [4, ['bob:4'], '2026-12-03T10:00:00Z'],
    ]);
  });

  it('051: a set line belongs to its member — named by its row, never pooled, and it answers to All sets', () => {
    const setStats = (name: string) => ({ prime: null, lines: [], set: { name, pieces: [{ item_uuid: HELMET, quality: 883 }] } });
    const setRow = (id: number, member: number, subject: string, name: string) =>
      ({ ...gearRow(id, member, 2, null), subject_uuid: subject, stats: setStats(name) }) as OrgContributionRow;
    const gear = [setRow(1, 1, 'set-ann', 'Defiance suit'), setRow(2, 2, 'set-bob', 'Defiance suit'), gearRow(3, 2, 1, '+45%')];
    const lines = poolStash(
      gear,
      (memberId) => (memberId === 1 ? 'ann' : 'bob'),
      (_uuid, stats) => (stats?.set ? { name: stats.set.name, type: 'Set', subtype: '—' } : { name: 'Defiance Helmet', type: 'Armor', subtype: 'Helmet' }),
    );
    expect(lines.map((l) => [l.name, l.type, l.total, l.holders.map((h) => h.handle)])).toEqual([
      ['Defiance Helmet', 'Armor', 1, ['bob']],
      ['Defiance suit', 'Set', 2, ['ann']],
      ['Defiance suit', 'Set', 2, ['bob']],
    ]);
    expect(orgGearCategories([], [], gear).get('set-ann')).toBe('item:@sets');
    // the org's link passes the set descriptor through
    const payload = orgStashPayload([{ subjectUuid: 'set-ann', quality: 883, quantity: 2, unit: 'count' }], gear);
    expect(payload.rows[0].stats).toEqual(setStats('Defiance suit'));
  });
});
