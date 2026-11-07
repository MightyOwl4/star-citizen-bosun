import type { OrgContributionRow } from '@/lib/api/orgs';
import { contributionsToStock, saneQuantity } from '@/lib/orgLensStock';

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
