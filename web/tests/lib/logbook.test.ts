import { expect, it } from 'vitest';
import { ageWords, eventWords, exactBalance, formatBalance, placeName, type LogbookKind } from '@/lib/logbook';

it('a balance reads at a glance: one decimal at most, trailing zero dropped', () => {
  expect(formatBalance(11_300_000)).toBe('11.3M');
  expect(formatBalance(900_000)).toBe('900k');
  expect(formatBalance(50_400)).toBe('50.4k');
  expect(formatBalance(742)).toBe('742');
  expect(formatBalance(10_062_299)).toBe('10.1M');
  expect(formatBalance(10_000_000)).toBe('10M');
  expect(formatBalance(1_000)).toBe('1k');
  expect(formatBalance(999)).toBe('999');
  expect(formatBalance(0)).toBe('0');
});

it('never shows a thousand thousands', () => {
  expect(formatBalance(999_949)).toBe('999.9k');
  expect(formatBalance(999_950)).toBe('1M');
  expect(formatBalance(999_999)).toBe('1M');
  expect(formatBalance(2_500_000_000)).toBe('2.5B');
});

it('the exact figure is for the tooltip', () => {
  expect(exactBalance(10_062_299)).toBe('10,062,299 aUEC');
});

it('ages are short', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  expect(ageWords('2026-12-13T11:59:40Z', now)).toBe('now');
  expect(ageWords('2026-12-13T11:46:00Z', now)).toBe('14 min');
  expect(ageWords('2026-12-13T09:00:00Z', now)).toBe('3 h');
  expect(ageWords('2026-12-10T12:00:00Z', now)).toBe('3 d');
  expect(ageWords('2026-12-13T12:05:00Z', now)).toBe('now'); // a clock ahead of ours
  expect(ageWords(null, now)).toBe('');
});

it('a place is named from the table, else as the game wrote it', () => {
  const names = { RR_P6_LEO: 'Ruin Station' };
  expect(placeName('RR_P6_LEO', names)).toBe('Ruin Station');
  expect(placeName('RR_ARC_L1', names)).toBe('RR ARC L1');
  expect(placeName('Stanton1_HurdynMining_HDMSStanhope', names)).toBe('HurdynMining HDMSStanhope');
  expect(placeName('#3170699229', names)).toBe('Unknown place');
  expect(placeName(null, names)).toBe('');
});

it('every kind of event reads as a sentence', () => {
  const names = { RR_HUR_LEO: 'Everus Harbor' };
  const w = (kind: LogbookKind, p: Record<string, unknown>) => eventWords(kind, p, names);
  expect(w('location', { phase: 'left', code: 'RR_HUR_LEO' })).toBe('Left Everus Harbor');
  expect(w('location', { phase: 'arrived', code: '#317' })).toBe('Arrived at Unknown place');
  expect(w('balance', { balance: 15036213, delta: -167 })).toBe('15,036,213 aUEC (−167)');
  expect(w('balance', { balance: 742 })).toBe('742 aUEC');
  expect(w('ship_boarded', { ship: 'RSI Zeus Mk II ES' })).toBe('Boarded RSI Zeus Mk II ES');
  expect(w('ship_left', { ship: 'Argo MOLE', owner: 'SomeFriend' })).toBe('Left Argo MOLE (SomeFriend’s)');
  expect(w('ship_called', {})).toBe('Called a ship');
  expect(w('ship_stored', {})).toBe('Stored a ship');
  expect(w('item_moved', { type: 'move', item: 'Hadanite', amount: 3, from: { kind: 'location' }, to: { kind: 'container' } })).toBe(
    '3 × Hadanite: local inventory → a container',
  );
  expect(w('cargo_left', { tiles: 1, code: 'RR_HUR_LEO', stacks_loaded: 4 })).toBe(
    '1 tile(s) taken down the elevator at Everus Harbor, 4 stack(s) boxed first',
  );
  // an event sent before the rename still carries `price`
  expect(w('sale', { quantity: 1, item: 'smg', price: 168 })).toBe('Sold 1 × smg for 168 aUEC');
  expect(w('purchase', { quantity: 3, item: 'bottle', total: 21, to: 'local' })).toBe(
    'Bought 3 × bottle for 21 aUEC → local inventory',
  );
  expect(w('commodity_trade', { direction: 'sold', total: 90000, shop: 'TDD', boxes: [{ scu: 8, count: 2 }, { scu: 1, count: 3 }] })).toBe(
    'Sold 2 × 8 SCU, 3 × 1 SCU for 90,000 aUEC at TDD',
  );
  expect(w('commodity_trade', { direction: 'sold', total: 10108800, boxes_total: 72, boxes: [{ scu: 1, count: 2 }] })).toBe(
    'Sold 72 SCU for 10,108,800 aUEC',
  );
  expect(w('commodity_trade', { direction: 'bought', total: 1200, scu: 4 })).toBe('Bought 4 SCU for 1,200 aUEC');
  expect(w('ore_sale', { shop: 'Refinery_HUR_L1' })).toBe('Sold ore at Refinery HUR L1');
  expect(w('transfer', { direction: 'sent', amount: 5000, counterparty: 'SomeFriend' })).toBe('Sent 5,000 aUEC to SomeFriend');
  expect(w('commodity_listing', { shop: 'TDD', boxes: [{ scu: 2, count: 1 }] })).toBe('Terminal listing at TDD: 1 × 2 SCU');
});

it('062: entering and leaving the universe read as such', () => {
  expect(eventWords('session', { phase: 'joined' }, {})).toBe('Entered the universe');
  expect(eventWords('session', { phase: 'left' }, {})).toBe('Left the universe');
  expect(eventWords('session', { phase: 'started' }, {})).toBe('Game started');
});
