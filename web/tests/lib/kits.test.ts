/**
 * Kits, second pass (046): a kit is a list of gear keyed by the
 * character's attachment points. Stowing in part names the rows that
 * go; equipping paints the kit onto the worn body — what is already
 * worn as listed is kept, swapped armor hands its gear over, what
 * cannot be found or placed is reported, never faked.
 */
import { describe, expect, it } from 'vitest';
import {
  equipPlan,
  kitContents,
  kitKeyOf,
  kitMembership,
  pointLabel,
  pointOf,
  stowRows,
  type EquipPlanInput,
} from '@/lib/kits';
import { bodyPoints, shownPointKeys, type LockerSlotRow } from '@/lib/locker';
import type { ItemPortRow, ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const item = (over: Partial<ItemRow> & { uuid: string; name: string }): ItemRow =>
  ({ type: 'Char_Armor_Torso', sub_type: null, grade: null, size: null, classifier: null, commodity_uuid: null, image_url: null, ...over }) as ItemRow;
const port = (
  item_uuid: string, ordinal: number, name: string, port_type: string,
  sub_type: string | null = null, size_min: number | null = 1, size_max: number | null = 1,
): ItemPortRow => ({ item_uuid, ordinal, name, port_type, sub_type, size_min, size_max, editable: true });

const ADP = item({ uuid: 'adp', name: 'ADP Core', sub_type: 'Heavy' });
const COR = item({ uuid: 'cor', name: 'Corbel Core', sub_type: 'Medium' });
const STONE = item({ uuid: 'stone', name: 'Stoneskin Undersuit', type: 'Char_Armor_Undersuit' });
const BIGPACK = item({ uuid: 'bigpack', name: 'Zeus Pack', type: 'Char_Armor_Backpack', size: 3 });
const SMALLPACK = item({ uuid: 'smallpack', name: 'Pouch', type: 'Char_Armor_Backpack', size: 1 });
const P6 = item({ uuid: 'p6', name: 'P6-LR', type: 'WeaponPersonal', sub_type: 'Medium', size: 3 });
const P8 = item({ uuid: 'p8', name: 'P8-SC', type: 'WeaponPersonal', sub_type: 'Medium', size: 2 });
const TRACTOR = item({ uuid: 'tractor', name: 'MaxLift', type: 'WeaponPersonal', sub_type: 'Gadget', size: 3 });
const MEDGUN = item({ uuid: 'medgun', name: 'ParaMed', type: 'WeaponPersonal', sub_type: 'Gadget', size: 1 });
const SIGHT = item({ uuid: 'sight', name: 'Thunderstrike', type: 'WeaponAttachment', sub_type: 'IronSight', size: 3 });
const items = new Map([ADP, COR, STONE, BIGPACK, SMALLPACK, P6, P8, TRACTOR, MEDGUN, SIGHT].map((i) => [i.uuid, i]));

// the same points on every provider, at DIFFERENT ordinals — the
// Corbel's are the ADP's reversed, which is what re-homing is about
const ports = new Map<string, ItemPortRow[]>([
  ['adp', [
    port('adp', 0, 'wep_stocked_2', 'WeaponPersonal', 'Medium', 2, 4),
    port('adp', 1, 'wep_stocked_3', 'WeaponPersonal', 'Medium', 2, 5),
    port('adp', 2, 'magazine_attach_1', 'WeaponAttachment', 'Magazine'),
    port('adp', 3, 'gadget_attach_1', 'Gadget', null, 1, 2),
    port('adp', 4, 'backpack', 'Char_Armor_Backpack', null, 1, 3),
  ]],
  ['cor', [
    port('cor', 0, 'wep_stocked_3', 'WeaponPersonal', 'Medium', 2, 5),
    port('cor', 1, 'wep_stocked_2', 'WeaponPersonal', 'Medium', 2, 4),
    port('cor', 2, 'gadget_attach_1', 'Gadget', null, 1, 2),
  ]],
  ['stone', [
    port('stone', 0, 'wep_stocked_3', 'WeaponPersonal', 'Medium', 2, 5),
    port('stone', 1, 'utility_attach_1', 'WeaponPersonal', 'Gadget'),
    port('stone', 2, 'wep_sidearm', 'WeaponPersonal', 'Small'),
  ]],
  ['bigpack', [
    port('bigpack', 0, 'wep_stocked_2', 'WeaponPersonal', 'Medium', 2, 4),
    port('bigpack', 1, 'wep_stocked_3', 'WeaponPersonal', 'Medium', 2, 5),
    port('bigpack', 2, 'gadget_attach_1', 'Gadget', null, 1, 2),
  ]],
  ['smallpack', [port('smallpack', 0, 'gadget_attach_1', 'Gadget', null, 1, 2)]],
  ['p6', [
    port('p6', 0, 'magazine', 'WeaponAttachment', 'Magazine'),
    port('p6', 1, 'optics', 'WeaponAttachment', 'IronSight', 1, 3),
  ]],
]);

const LOC = 'lorville';
const WORN = 'worn';
const KIT = 'kit';
const row = (
  kit_id: string, slot_key: string, item_uuid: string,
  holding_id: number | null = null, quality: number | null = null, from_stash = holding_id !== null,
): LockerSlotRow => ({ kit_id, slot_key, item_uuid, holding_id, quality, from_stash, updated_at: '' });
const holding = (id: number, item_uuid: string, location_uuid: string, quality: number | null = null, quantity = 1): HoldingRow =>
  ({ id, user_id: 'u', material_uuid: null, item_uuid, location_uuid, quality, quantity, unit: 'count', recorded_build: '4.10', updated_at: '' });

const plan = (over: Partial<EquipPlanInput>) =>
  equipPlan({
    kitRows: [], kitLocation: LOC, wornRows: [], holdings: [], claimed: new Map(),
    itemsByUuid: items, itemPortsByItem: ports, ...over,
  });

describe('points', () => {
  it('a point hangs on the outermost provider while empty, on its occupant once taken', () => {
    const body = new Map([['torso', ADP], ['undersuit', STONE]]);
    const points = bodyPoints(body, ports);
    expect(points.map((p) => p.point)).toEqual([
      'wep_stocked_3', 'utility_attach_1', 'wep_sidearm', 'wep_stocked_2', 'wep_stocked_3', 'gadget_attach_1',
    ]);
    expect(shownPointKeys(points, new Set())).toEqual(new Set(['torso/0', 'torso/1', 'torso/3', 'undersuit/1', 'undersuit/2']));
    expect(shownPointKeys(points, new Set(['undersuit/0']))).toContain('undersuit/0');
    expect(shownPointKeys(points, new Set(['undersuit/0']))).not.toContain('torso/1');
  });

  it('names the point a worn key hangs on; rails ride the point; roots stay roots', () => {
    const body = new Map([['torso', ADP]]);
    expect(pointOf('torso/0', body, ports)).toBe('wep_stocked_2');
    expect(pointOf('torso/0/1', body, ports)).toBe('wep_stocked_2/1');
    expect(pointOf('torso', body, ports)).toBeNull();
    expect(pointOf('legs/0', body, ports)).toBeNull();
    expect(pointOf('torso/9', body, ports)).toBeNull();
    expect(kitKeyOf('torso', body, ports)).toBe('torso');
    expect(kitKeyOf('torso/1', body, ports)).toBe('wep_stocked_3');
  });

  it('labels points the way the page names them', () => {
    expect(pointLabel('wep_stocked_2')).toBe('Weapon');
    expect(pointLabel('wep_sidearm')).toBe('Sidearm');
    expect(pointLabel('gadget_attach_1')).toBe('Gadget');
    expect(pointLabel('utility_attach_2')).toBe('Utility');
    expect(pointLabel('wep_stocked_2/1')).toBe('Weapon');
  });
});

describe('stowRows', () => {
  const worn = [
    row(WORN, 'torso', 'adp', 1),
    row(WORN, 'undersuit', 'stone'),
    row(WORN, 'torso/0', 'p6', 2, 972),
    row(WORN, 'torso/0/1', 'sight'),
    row(WORN, 'torso/1', 'p8', 3, 979),
  ];
  it('a picked gun drags its rails; unpicked pieces stay worn', () => {
    const { rows, unmapped } = stowRows(worn, new Set(['torso/0', 'undersuit']), items, ports);
    expect(rows).toEqual([
      { worn_key: 'undersuit', kit_key: 'undersuit' },
      { worn_key: 'torso/0', kit_key: 'wep_stocked_2' },
      { worn_key: 'torso/0/1', kit_key: 'wep_stocked_2/1' },
    ]);
    expect(unmapped).toEqual([]);
  });
  it("a picked root does not drag its mounts' gear — gear is point-based", () => {
    const { rows } = stowRows(worn, new Set(['torso']), items, ports);
    expect(rows).toEqual([{ worn_key: 'torso', kit_key: 'torso' }]);
  });
  it('a mount whose port is unknown comes back unmapped, not silently dropped', () => {
    const { rows, unmapped } = stowRows(worn, new Set(['torso/1']), items, new Map());
    expect(rows).toEqual([]);
    expect(unmapped).toEqual(['torso/1']);
  });
});

describe('equipPlan', () => {
  // the user's case: one crafted P6, an FPS set and an industrial set
  const wornFps = [
    row(WORN, 'torso', 'adp', 1),
    row(WORN, 'torso/0', 'p6', 2, 972),
    row(WORN, 'torso/1', 'p8', 3, 979),
  ];
  const claimedFps = new Map([[1, 1], [2, 1], [3, 1]]);
  const stock = [holding(1, 'adp', WORN), holding(2, 'p6', WORN, 972), holding(3, 'p8', WORN, 979)];

  it('the P6 stays in hand across the FPS → industrial swap; the P8 makes way for the tractor', () => {
    const industrial = [
      row(KIT, 'wep_stocked_2', 'p6', null, 972, true), // away — it is worn
      row(KIT, 'wep_stocked_3', 'tractor', 5),
    ];
    const p = plan({
      kitRows: industrial, wornRows: wornFps, claimed: claimedFps,
      holdings: [...stock, holding(5, 'tractor', LOC)],
    });
    expect(p.kept).toEqual(['wep_stocked_2']);
    expect(p.missing).toEqual([]);
    expect(p.steps).toEqual([
      { op: 'strip', key: 'torso/1' },
      { op: 'dress', worn_key: 'torso/1', kit_key: 'wep_stocked_3', holding_id: 5 },
    ]);
  });

  it('a torso swap re-homes the guns onto the incoming torso by point, across reversed ordinals', () => {
    const p = plan({
      kitRows: [row(KIT, 'torso', 'cor', 7)], wornRows: wornFps, claimed: claimedFps,
      holdings: [...stock, holding(7, 'cor', LOC)],
    });
    expect(p.missing).toEqual([]);
    expect(p.shed).toEqual([]);
    expect(p.steps).toEqual([
      { op: 'rehome', moves: [{ from: 'torso/0', to: 'torso/1' }, { from: 'torso/1', to: 'torso/0' }] },
      { op: 'strip', key: 'torso' },
      { op: 'dress', worn_key: 'torso', kit_key: 'torso', holding_id: 7 },
    ]);
  });

  it('gear with no point on the new body is shed loose and said so', () => {
    const worn = [row(WORN, 'backpack', 'bigpack', 1), row(WORN, 'backpack/0', 'p6', 2, 972)];
    const p = plan({
      kitRows: [row(KIT, 'backpack', 'smallpack')], wornRows: worn, claimed: new Map([[1, 1], [2, 1]]),
      holdings: [holding(1, 'bigpack', WORN), holding(2, 'p6', WORN, 972)],
    });
    expect(p.shed).toEqual([{ worn_key: 'backpack/0', item_uuid: 'p6', quality: 972 }]);
    expect(p.steps).toEqual([
      { op: 'strip', key: 'backpack/0' },
      { op: 'strip', key: 'backpack' },
      { op: 'dress', worn_key: 'backpack', kit_key: 'backpack', holding_id: null },
    ]);
  });

  it('a kit line whose point the body does not offer is reported, nothing is faked', () => {
    const p = plan({ kitRows: [row(KIT, 'wep_sidearm', 'medgun')], wornRows: [row(WORN, 'torso', 'adp', 1)] });
    expect(p.steps).toEqual([]);
    expect(p.missing).toEqual([{ kit_key: 'wep_sidearm', item_uuid: 'medgun', quality: null, reason: 'no point' }]);
  });

  it('a unit that is not at the location is reported and the occupant stays', () => {
    const p = plan({
      kitRows: [row(KIT, 'wep_stocked_3', 'p8', null, 979, true)],
      wornRows: [row(WORN, 'torso', 'adp', 1), row(WORN, 'torso/1', 'tractor', 4)],
      holdings: [holding(1, 'adp', WORN), holding(4, 'tractor', WORN), holding(9, 'p8', 'elsewhere', 979)],
      claimed: new Map([[1, 1], [4, 1]]),
    });
    expect(p.steps).toEqual([]);
    expect(p.missing).toEqual([{ kit_key: 'wep_stocked_3', item_uuid: 'p8', quality: 979, reason: 'not here' }]);
  });

  it('a claimed unit at the location is not drawn; a merged holding backs as many lines as it has free units', () => {
    const claimed = plan({
      kitRows: [row(KIT, 'wep_stocked_2', 'p8', 9, 979)],
      wornRows: [row(WORN, 'torso', 'adp', 1)],
      holdings: [holding(1, 'adp', WORN), holding(9, 'p8', LOC, 979, 1)],
      claimed: new Map([[1, 1], [9, 1]]),
    });
    expect(claimed.missing.map((m) => m.reason)).toEqual(['not here']);

    const merged = plan({
      kitRows: [row(KIT, 'wep_stocked_2', 'p8', 9, 979), row(KIT, 'wep_stocked_3', 'p8', 9, 979)],
      wornRows: [row(WORN, 'torso', 'adp', 1)],
      holdings: [holding(1, 'adp', WORN), holding(9, 'p8', LOC, 979, 2)],
      claimed: new Map([[1, 1]]),
    });
    expect(merged.steps).toEqual([
      { op: 'dress', worn_key: 'torso/0', kit_key: 'wep_stocked_2', holding_id: 9 },
      { op: 'dress', worn_key: 'torso/1', kit_key: 'wep_stocked_3', holding_id: 9 },
    ]);
  });

  it('a loose line dresses loose; a root already worn as listed is kept; rails ride their gun', () => {
    const p = plan({
      kitRows: [
        row(KIT, 'torso', 'adp'),
        row(KIT, 'undersuit', 'stone'),
        row(KIT, 'wep_stocked_2', 'p6', 5, 972),
        row(KIT, 'wep_stocked_2/1', 'sight'),
      ],
      wornRows: [row(WORN, 'torso', 'adp', 1)],
      holdings: [holding(1, 'adp', WORN), holding(5, 'p6', LOC, 972)],
      claimed: new Map([[1, 1]]),
    });
    expect(p.kept).toEqual(['torso']);
    expect(p.steps).toEqual([
      { op: 'dress', worn_key: 'undersuit', kit_key: 'undersuit', holding_id: null },
      { op: 'dress', worn_key: 'torso/0', kit_key: 'wep_stocked_2', holding_id: 5 },
      { op: 'dress', worn_key: 'torso/0/1', kit_key: 'wep_stocked_2/1', holding_id: null },
    ]);
  });

  it('an undersuit swap keeps the sidearm it carried: the point re-homes, the gun on the torso is untouched', () => {
    const worn = [
      row(WORN, 'torso', 'adp', 1),
      row(WORN, 'undersuit', 'stone', 6),
      row(WORN, 'undersuit/2', 'medgun', 8),
      row(WORN, 'torso/0', 'p6', 2, 972),
    ];
    // the "other" undersuit: same points, other ordinals
    const other = item({ uuid: 'other', name: 'Other Suit', type: 'Char_Armor_Undersuit' });
    const ports2 = new Map(ports);
    ports2.set('other', [port('other', 0, 'wep_sidearm', 'WeaponPersonal', 'Small'), port('other', 1, 'wep_stocked_3', 'WeaponPersonal', 'Medium', 2, 5)]);
    const items2 = new Map(items);
    items2.set('other', other);
    const p = plan({
      kitRows: [row(KIT, 'undersuit', 'other', 11)], wornRows: worn,
      holdings: [holding(1, 'adp', WORN), holding(6, 'stone', WORN), holding(8, 'medgun', WORN), holding(2, 'p6', WORN, 972), holding(11, 'other', LOC)],
      claimed: new Map([[1, 1], [6, 1], [8, 1], [2, 1]]),
      itemsByUuid: items2, itemPortsByItem: ports2,
    });
    expect(p.steps).toEqual([
      { op: 'rehome', moves: [{ from: 'undersuit/2', to: 'undersuit/0' }] },
      { op: 'strip', key: 'undersuit' },
      { op: 'dress', worn_key: 'undersuit', kit_key: 'undersuit', holding_id: 11 },
    ]);
  });
});

describe('kit contents and membership', () => {
  it('lines group and label like the worn panel; stash lines say whether the unit is here', () => {
    const rows = [
      row(KIT, 'wep_stocked_3', 'p8', null, 979, true),
      row(KIT, 'torso', 'adp', 1),
      row(KIT, 'wep_stocked_2', 'p6', 2, 972),
      row(KIT, 'wep_stocked_2/1', 'sight'),
      row(KIT, 'utility_attach_1', 'medgun'),
    ];
    const lines = kitContents(rows, LOC, items, new Map([[1, holding(1, 'adp', LOC)], [2, holding(2, 'p6', 'elsewhere', 972)]]));
    expect(lines.map((l) => [l.group, l.label, l.name, l.source, l.where])).toEqual([
      ['Armor', 'Torso', 'ADP Core', 'stash', 'here'],
      ['Weapons', 'Weapon 1', 'P6-LR', 'stash', 'away'],
      ['Weapons', 'Weapon 2', 'P8-SC', 'stash', 'away'],
      ['Utility', 'Utility 1', 'ParaMed', 'loose', null],
    ]);
    expect(lines[1]!.rails.map((r) => r.name)).toEqual(['Thunderstrike']);
  });

  it('membership names every located kit listing a unit; worn links are not membership', () => {
    const kits = [
      { id: WORN, name: '', location_uuid: null },
      { id: 'fps', name: 'FPS kit', location_uuid: LOC },
      { id: 'ind', name: '', location_uuid: LOC },
    ];
    const by = kitMembership(kits, [
      row(WORN, 'torso', 'adp', 1),
      row('fps', 'wep_stocked_2', 'p6', 2, 972),
      row('ind', 'wep_stocked_2', 'p6', 2, 972),
      row('ind', 'wep_stocked_3', 'tractor', 5),
    ]);
    expect(by.get(1)).toBeUndefined();
    expect(by.get(2)).toEqual(['FPS kit', '(unnamed kit)']);
    expect(by.get(5)).toEqual(['(unnamed kit)']);
  });
});
