import { filterHistory, historyRows, refPath } from '@/lib/history';
import type { PlaceName } from '@/lib/locationNames';
import type { ItemRow } from '@/types/crafting';
import type { HoldingChangeRow } from '@/types/materials';

const ITEM = '44444444-4444-4444-8444-444444444444';
const LOC = '22222222-2222-4222-8222-222222222222';
const SHIP = '55555555-5555-4555-8555-555555555555';

const items = new Map<string, ItemRow>([[ITEM, { uuid: ITEM, name: 'Helix II' } as ItemRow]]);
const places = new Map<string, PlaceName>([
  [LOC, { name: 'Everus Harbor', kind: 'location' }],
  [SHIP, { name: 'MOLE · Digger', kind: 'ship' }],
]);

const change = (over: Partial<HoldingChangeRow>): HoldingChangeRow => ({
  id: 1,
  item_uuid: ITEM,
  location_uuid: LOC,
  quality: 822,
  change: 'updated',
  quantity_before: 2,
  quantity_after: 1,
  channel: 'edited',
  ref_kind: null,
  ref_id: null,
  note: null,
  changed_at: '2026-08-28T10:00:00Z',
  ...over,
});

it('turns audit rows into signed deltas with names, ship places and references', () => {
  const rows = historyRows(
    [
      change({ id: 3, channel: 'lost', quantity_before: 1, quantity_after: null, change: 'deleted', note: 'blew up', location_uuid: SHIP }),
      change({ id: 2, channel: 'trade', ref_kind: 'trade', ref_id: 7 }),
      change({ id: 1, channel: 'craft', ref_kind: 'craft', ref_id: 12, change: 'created', quantity_before: null, quantity_after: 2 }),
      change({ id: 0, item_uuid: null }),
    ],
    items,
    places,
  );
  expect(rows.map((r) => [r.id, r.itemName, r.place, r.delta, r.after, r.channel, r.ref, r.note])).toEqual([
    [3, 'Helix II', 'aboard MOLE · Digger', -1, null, 'lost', null, 'blew up'],
    [2, 'Helix II', 'Everus Harbor', -1, 1, 'trade', { kind: 'trade', id: 7 }, null],
    [1, 'Helix II', 'Everus Harbor', 2, 2, 'craft', { kind: 'craft', id: 12 }, null],
  ]);
  expect(refPath({ kind: 'craft', id: 12 })).toBe('/wishlist/log');
});

it('a re-save with the same quantity is a null delta; filters narrow by item, channel and text', () => {
  const rows = historyRows(
    [change({ id: 1, quantity_before: 2, quantity_after: 2 }), change({ id: 2, channel: 'lost', note: 'Ruin Station' })],
    items,
    places,
  );
  expect(rows[0].delta).toBeNull();
  expect(filterHistory(rows, { item: null, channel: 'lost', query: '' }).map((r) => r.id)).toEqual([2]);
  expect(filterHistory(rows, { item: null, channel: null, query: 'ruin' }).map((r) => r.id)).toEqual([2]);
  expect(filterHistory(rows, { item: 'other', channel: null, query: '' })).toEqual([]);
});
