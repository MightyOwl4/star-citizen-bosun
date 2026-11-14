import { CHANNELS, CHANNEL_LABEL, filterHistory, historyRows, refPath } from '@/lib/history';
import type { PlaceName } from '@/lib/locationNames';
import type { ItemRow, MaterialRow } from '@/types/crafting';
import type { HoldingChangeRow } from '@/types/materials';

const ITEM = '44444444-4444-4444-8444-444444444444';
const LOC = '22222222-2222-4222-8222-222222222222';
const SHIP = '55555555-5555-4555-8555-555555555555';

const items = new Map<string, ItemRow>([
  [ITEM, { uuid: ITEM, name: 'Helix II', commodity_uuid: null } as ItemRow],
]);
const places = new Map<string, PlaceName>([
  [LOC, { name: 'Everus Harbor', kind: 'location' }],
  [SHIP, { name: 'MOLE · Digger', kind: 'ship' }],
]);

const noFlags = {
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
  density_g_per_cc: null,
  instability: null,
  resistance: null,
  volatility: null,
  volatility_health_decay: null,
  signature: null,
};
const mat = (
  uuid: string,
  name: string,
  kind: MaterialRow['kind'],
  category: string | null,
  refines_to_uuid: string | null = null,
): MaterialRow => ({
  uuid, name, kind, unit: 'scu', tier: null, category, refines_to_uuid,
  ...noFlags, image_url: null,
});
const MATERIALS: MaterialRow[] = [
  mat('m-agri-ref', 'Agricium', 'refined', 'Metal'),
  mat('m-agri-raw', 'Raw Agricium', 'raw_resource', 'Ore', 'm-agri-ref'),
  mat('m-widow', 'WiDoW', 'raw_resource', 'Vice'),
  { ...mat('m-hada', 'Hadanite', 'raw_resource', 'Mineral'), has_harvestables: true },
];

const change = (over: Partial<HoldingChangeRow>): HoldingChangeRow => ({
  id: 1,
  material_uuid: null,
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
    MATERIALS,
  );
  expect(rows.map((r) => [r.id, r.name, r.place, r.delta, r.after, r.channel, r.ref, r.note])).toEqual([
    [3, 'Helix II', 'aboard MOLE · Digger', -1, null, 'lost', null, 'blew up'],
    [2, 'Helix II', 'Everus Harbor', -1, 1, 'trade', { kind: 'trade', id: 7 }, null],
    [1, 'Helix II', 'Everus Harbor', 2, 2, 'craft', { kind: 'craft', id: 12 }, null],
  ]);
  expect(rows[0]).toMatchObject({ kind: 'stash', unit: 'count' });
  expect(refPath({ kind: 'craft', id: 12 })).toBe('/wishlist/log');
});

it('a re-save with the same quantity is a null delta; filters narrow by item, channel and text', () => {
  const rows = historyRows(
    [change({ id: 1, quantity_before: 2, quantity_after: 2 }), change({ id: 2, channel: 'lost', note: 'Ruin Station' })],
    items,
    places,
    MATERIALS,
  );
  expect(rows[0].delta).toBeNull();
  expect(filterHistory(rows, { item: null, kind: null, channel: 'lost', query: '' }).map((r) => r.id)).toEqual([2]);
  expect(filterHistory(rows, { item: null, kind: null, channel: null, query: 'ruin' }).map((r) => r.id)).toEqual([2]);
  expect(filterHistory(rows, { item: 'other', kind: null, channel: null, query: '' })).toEqual([]);
});

it('032: material and commodity changes join with kinds and units, and the kind filter narrows', () => {
  const rows = historyRows(
    [
      change({ id: 1, item_uuid: null, material_uuid: 'm-agri-ref', quality: 700, quantity_before: 1, quantity_after: 2.25 }),
      change({ id: 2, item_uuid: null, material_uuid: 'm-agri-ref', quality: 0 }),
      change({ id: 3, item_uuid: null, material_uuid: 'm-widow', quality: 0 }),
      change({ id: 4, item_uuid: null, material_uuid: 'm-hada', quality: null }),
    ],
    items,
    places,
    MATERIALS,
  );
  expect(rows.map((r) => [r.id, r.name, r.kind, r.unit])).toEqual([
    [1, 'Agricium', 'material', 'scu'],
    // q0 shop-refined reads as commodity ONLY (user call 2026-09-02)
    [2, 'Agricium', 'commodity', 'scu'],
    [3, 'WiDoW', 'commodity', 'scu'],
    // harvestable gems count in pieces and live on the Materials shelf
    [4, 'Hadanite', 'material', 'count'],
  ]);
  expect(rows[0].delta).toBe(1.25);
  expect(rows[0].itemUuid).toBeNull();
  expect(filterHistory(rows, { item: null, kind: 'commodity', channel: null, query: '' }).map((r) => r.id)).toEqual([2, 3]);
});

it('the scan channel (042) is a filter option and reads "scanned"', () => {
  expect(CHANNELS).toContain('scan');
  expect(CHANNEL_LABEL.scan).toBe('scanned');
});
