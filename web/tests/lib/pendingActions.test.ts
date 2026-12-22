import { expect, it } from 'vitest';
import {
  fromEvent,
  groupTransfers,
  matches,
  placeAt,
  qualityHint,
  sellSeed,
  unmatched,
  type CommodityAction,
  type EventLike,
  type TradeLike,
} from '@/lib/pendingActions';

const STIL = '8cd317a3-df9b-4315-8ac3-0f1fca42dfd4';
// 2026-12-13, Lorville: the box list says 2 × 1 SCU, the quantity 72
const SALE: EventLike = {
  id: 9,
  occurred_at: '2026-12-13T11:43:47.986Z',
  kind: 'commodity_trade',
  payload: {
    direction: 'sold',
    shop: 'SCShop_CommEx_Transfers_Lorville',
    total: 10108800,
    material_uuid: STIL,
    boxes_total: 72,
    boxes: [{ scu: 1, count: 2 }],
  },
};
const sale = fromEvent(SALE, 'Stanton1_Lorville') as CommodityAction;
const manual = (over: Partial<TradeLike> & { amount?: number | null; quantity?: number } = {}): TradeLike => ({
  id: 1,
  direction: 'sell',
  facility: 'commodity',
  traded_at: '2026-12-13T19:00:00.000Z',
  lines: [{ material_uuid: STIL, quantity: over.quantity ?? 72, unit: 'scu', amount: over.amount === undefined ? 10108800 : over.amount }],
  ...over,
});

it('a sale reads its quantity and total, never its box list', () => {
  expect(sale).toMatchObject({ direction: 'sell', materialUuid: STIL, scu: 72, total: 10108800, unitPrice: 140400 });
  expect(sale.placeCode).toBe('Stanton1_Lorville');
});

it('a purchase carries the price the log states; a broken event is nothing', () => {
  const bought = fromEvent(
    { id: 2, occurred_at: '2026-12-13T12:00:00Z', kind: 'commodity_trade', payload: { direction: 'bought', total: 1200, scu: 4, unit_price_cscu: 3, material_uuid: STIL } },
    null,
  )!;
  expect(bought).toMatchObject({ direction: 'buy', scu: 4, unitPrice: 300, total: 1200 });
  expect(fromEvent({ ...SALE, payload: { ...SALE.payload, material_uuid: undefined } }, null)).toBeNull();
  expect(fromEvent({ ...SALE, payload: { ...SALE.payload, boxes_total: 0 } }, null)).toBeNull();
  expect(fromEvent({ ...SALE, kind: 'purchase' }, null)).toBeNull();
});

it('the place is the last arrival before the trade, unless the player had left', () => {
  const loc = (id: number, at: string, phase: string, code: string): EventLike => ({ id, occurred_at: at, kind: 'location', payload: { phase, code } });
  const trail = [
    loc(3, '2026-12-13T10:24:40Z', 'arrived', 'Stanton1_Lorville'),
    loc(2, '2026-12-13T10:21:20Z', 'left', 'RR_HUR_LEO'),
    loc(1, '2026-12-13T10:15:03Z', 'arrived', 'RR_HUR_LEO'),
    loc(4, '2026-12-13T12:30:00Z', 'left', 'Stanton1_Lorville'),
  ];
  expect(placeAt(trail, SALE.occurred_at)).toBe('Stanton1_Lorville');
  expect(placeAt(trail, '2026-12-13T10:22:00Z')).toBeNull();
  expect(placeAt(trail, '2026-12-13T13:00:00Z')).toBeNull();
  expect(placeAt([loc(1, '2026-12-13T10:00:00Z', 'arrived', '#317')], SALE.occurred_at)).toBeNull();
});

it('a hand-recorded trade is the same deal when the money is loosely the same', () => {
  expect(matches(sale, manual())).toBe(true);
  expect(matches(sale, manual({ amount: 10_000_000 }))).toBe(true); // "10M"
  expect(matches(sale, manual({ amount: 10_100_000 }))).toBe(true); // "10.1M"
  expect(matches(sale, manual({ amount: 9_000_000 }))).toBe(false);
  expect(matches(sale, manual({ amount: null }))).toBe(true); // rode in a bundle
  expect(matches(sale, manual({ quantity: 70 }))).toBe(false);
  expect(matches(sale, manual({ direction: 'buy' }))).toBe(false);
  expect(matches(sale, manual({ traded_at: '2026-12-15T12:00:00.000Z' }))).toBe(false);
  expect(matches(sale, { ...manual(), lines: [{ material_uuid: 'other', quantity: 72, unit: 'scu', amount: 10108800 }] })).toBe(false);
});

it('one manual trade removes at most one pending action', () => {
  const twin = { ...sale, eventId: 10, at: '2026-12-13T12:10:00.000Z' };
  expect(unmatched([sale, twin], [])).toHaveLength(2);
  const left = unmatched([twin, sale], [manual()]);
  expect(left.map((a) => a.eventId)).toEqual([10]); // the older one was accounted for
  expect(unmatched([sale, twin], [manual(), manual({ id: 2 })])).toEqual([]);
});

it('selling N SCU means N SCU of one quality was held', () => {
  const s = (quality: number | null, quantity: number) => ({ quality, quantity });
  // only one quality held
  expect(qualityHint(sale, [s(330, 40), s(330, 32)])).toEqual({ quality: 330, why: 'only', candidates: [330] });
  // several held, one has enough (two rows of it add up)
  expect(qualityHint(sale, [s(330, 40), s(330, 32), s(610, 8)])).toEqual({ quality: 330, why: 'covers', candidates: [330] });
  // two could cover it: nothing is filled, both are offered
  expect(qualityHint(sale, [s(330, 72), s(610, 100), s(900, 3)])).toEqual({ quality: null, why: null, candidates: [610, 330] });
  // nothing covers it: no suggestion, everything held is offered
  expect(qualityHint(sale, [s(330, 10), s(610, 20), s(null, 500)])).toEqual({ quality: null, why: null, candidates: [610, 330] });
  expect(qualityHint(sale, [])).toEqual({ quality: null, why: null, candidates: [] });
});

it('the sell form is seeded from the stock at the place, else from the one place that could cover it', () => {
  const h = (id: number, location_uuid: string, quality: number | null, quantity: number, material_uuid = STIL) => ({
    id, material_uuid, location_uuid, quality, quantity, unit: 'scu',
  });
  // at the place, one quality with enough: that row is filled
  expect(sellSeed(sale, [h(1, 'lorville', 330, 72), h(2, 'lorville', 610, 8)], 'lorville')).toMatchObject({
    locationUuid: 'lorville', holdingId: 1, elsewhere: false, hint: { quality: 330, why: 'covers' },
  });
  // two could cover it: the place, no row filled
  expect(sellSeed(sale, [h(1, 'lorville', 330, 72), h(2, 'lorville', 610, 90)], 'lorville')).toMatchObject({
    locationUuid: 'lorville', holdingId: null, hint: { quality: null },
  });
  // nothing at the place, one other place covers it
  expect(sellSeed(sale, [h(1, 'everus', 330, 80), h(2, 'cru', 330, 5)], 'lorville')).toMatchObject({
    locationUuid: 'everus', holdingId: 1, elsewhere: true,
  });
  // the only quality held does not hold enough: suggested, but no row is filled
  expect(sellSeed(sale, [h(1, 'lorville', 330, 10)], 'lorville')).toMatchObject({
    locationUuid: 'lorville', holdingId: null, elsewhere: false, hint: { quality: 330, why: 'only' },
  });
  // two other places could: no guess; another material is not stock of this one
  expect(sellSeed(sale, [h(1, 'everus', 330, 80), h(2, 'cru', 330, 80), h(3, 'lorville', 330, 500, 'other')], 'lorville')).toMatchObject({
    locationUuid: 'lorville', holdingId: null, elsewhere: false,
  });
  expect(sellSeed(sale, [], null)).toMatchObject({ locationUuid: null, holdingId: null });
});

// 2026-12-13: 5,000,000 aUEC received for a box of goods handed over
const PAID: EventLike = {
  id: 20,
  occurred_at: '2026-12-13T01:48:00.000Z',
  kind: 'transfer',
  payload: { direction: 'received', amount: 5000000, counterparty: 'SomeTrader' },
};

it('money between players is a trade to prove otherwise: received is a sale, sent a purchase', () => {
  const paid = fromEvent(PAID, 'RR_HUR_LEO')!;
  expect(paid).toMatchObject({
    kind: 'player', direction: 'sell', total: 5000000, counterparty: 'SomeTrader', materialUuid: null, scu: null,
  });
  expect(fromEvent({ ...PAID, payload: { ...PAID.payload, direction: 'sent' } }, null)).toMatchObject({ direction: 'buy' });
  expect(fromEvent({ ...PAID, payload: { direction: 'received', amount: 0 } }, null)).toBeNull();
  expect(fromEvent({ ...PAID, payload: { direction: 'sideways', amount: 5 } }, null)).toBeNull();
});

it('a hand-recorded UEX or Discord trade accounts for a transfer when its money adds up', () => {
  const paid = fromEvent(PAID, null)!;
  const deal = (over: Partial<TradeLike>, amounts: Array<number | null>): TradeLike => ({
    id: 5,
    direction: 'sell',
    facility: 'uex',
    traded_at: '2026-12-13T02:10:00.000Z',
    lines: amounts.map((amount) => ({ material_uuid: 'whatever', quantity: 1, unit: 'scu', amount })),
    ...over,
  });
  expect(matches(paid, deal({}, [5000000]))).toBe(true);
  expect(matches(paid, deal({ facility: 'discord' }, [3000000, 1900000]))).toBe(true); // two lines, loosely the sum
  expect(matches(paid, deal({}, [null, 5000000]))).toBe(true); // an unpriced line beside the bundle line
  expect(matches(paid, deal({}, [4000000]))).toBe(false);
  expect(matches(paid, deal({ facility: 'commodity' }, [5000000]))).toBe(false);
  expect(matches(paid, deal({ direction: 'buy' }, [5000000]))).toBe(false);
  expect(matches(paid, deal({ traded_at: '2026-12-15T02:10:00.000Z' }, [5000000]))).toBe(false);
});

it('a deal paid in several transfers is one action: 20 + 20 + 30 is 70', () => {
  const t = (id: number, at: string, amount: number, counterparty: string | null = 'SomeTrader', direction = 'sent') =>
    fromEvent({ id, occurred_at: at, kind: 'transfer', payload: { direction, amount, counterparty } }, null)!;
  const grouped = groupTransfers([
    t(3, '2026-12-01T20:04:00Z', 30_000_000),
    t(1, '2026-12-01T20:00:00Z', 20_000_000),
    t(2, '2026-12-01T20:02:00Z', 20_000_000),
    t(4, '2026-12-01T20:03:00Z', 1_000, 'SomeoneElse'), // another player in between
    t(5, '2026-12-01T20:05:00Z', 500, 'SomeTrader', 'received'), // the other direction
    t(6, '2026-12-01T21:30:00Z', 4_000_000), // the same player, much later
    t(7, '2026-12-01T20:06:00Z', 9, null), // no name on it: never grouped
    t(8, '2026-12-01T20:07:00Z', 9, null),
    sale,
  ]);
  const deal = grouped.find((a) => a.eventId === 1)!;
  expect(deal).toMatchObject({ total: 70_000_000, eventIds: [1, 2, 3], at: '2026-12-01T20:00:00Z', direction: 'buy' });
  expect(grouped.map((a) => a.eventId).sort((a, b) => a - b)).toEqual([1, 4, 5, 6, 7, 8, 9]);
  expect(grouped.find((a) => a.eventId === 9)).toEqual(sale); // a commodity trade passes through
  // a chain: each within 15 minutes of the one before, not of the first
  const chain = groupTransfers([
    t(1, '2026-12-01T20:00:00Z', 1), t(2, '2026-12-01T20:14:00Z', 1), t(3, '2026-12-01T20:28:00Z', 1),
    t(4, '2026-12-01T20:44:00Z', 1),
  ]);
  expect(chain.map((a) => a.eventIds)).toEqual([[1, 2, 3], [4]]);
});

it('money sent is accounted for by a donation of that money; money received and kiosk deals never are (068)', () => {
  const sent = fromEvent(
    { id: 70, occurred_at: '2026-12-22T10:00:00Z', kind: 'transfer', payload: { direction: 'sent', amount: 250_000, counterparty: 'SomeFriend' } },
    null,
  )!;
  const got = fromEvent(
    { id: 71, occurred_at: '2026-12-22T10:00:00Z', kind: 'transfer', payload: { direction: 'received', amount: 250_000, counterparty: 'SomeFriend' } },
    null,
  )!;
  const gift = (amount: number | null, over: Partial<TradeLike> = {}): TradeLike => ({
    id: 5, direction: 'donate', facility: 'direct', traded_at: '2026-12-22T11:00:00Z',
    lines: [{ material_uuid: null, quantity: 1, unit: 'count', amount }],
    ...over,
  });
  expect(sent.direction).toBe('buy');
  expect(matches(sent, gift(250_000))).toBe(true);
  expect(matches(sent, gift(255_000))).toBe(true); // loosely the same
  expect(matches(sent, gift(100_000))).toBe(false);
  // goods given with no money say nothing about a transfer
  expect(matches(sent, gift(null))).toBe(false);
  expect(matches(sent, gift(250_000, { traded_at: '2026-12-25T11:00:00Z' }))).toBe(false);
  expect(matches(got, gift(250_000))).toBe(false);
  expect(matches(sale, gift(10108800))).toBe(false);
});
