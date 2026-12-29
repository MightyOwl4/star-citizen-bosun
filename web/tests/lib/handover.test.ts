import { describe, expect, it } from 'vitest';
import type { FleetLoadoutRow } from '@/lib/api/fleet';
import { buildHandover, type HandoverInput } from '@/lib/handover';
import { loadoutView } from '@/lib/loadout';
import type { BlueprintRow, ItemPortRow, ItemRow, SlotRow, VehiclePortRow } from '@/types/crafting';

const item = (uuid: string, type: string, size: number, cls: string | null = uuid.toUpperCase()): ItemRow => ({
  uuid, name: `the ${uuid}`, class: cls, type, sub_type: null, grade: null, rarity: null, commodity_uuid: null,
  size, classifier: null, type_label: null, sub_type_label: null, image_url: null, image_width: null, image_height: null,
});
const port = (
  ordinal: number, name: string, port_type: string | null, stock: string | null,
  more: Partial<VehiclePortRow> = {},
): VehiclePortRow => ({
  vehicle_uuid: 'v', ordinal, parent_ordinal: null, depth: 0, name, port_type, sub_type: null,
  size_min: 2, size_max: 2, editable: true, equipped_item_uuid: stock, equipped_item_name: stock && `the ${stock}`, ...more,
});
const row = (slot_key: string, item_uuid: string | null, holding_id: number | null = null, quality: number | null = null): FleetLoadoutRow => ({
  ship_id: 's', slot_key, item_uuid, holding_id, quality, updated_at: '',
});

const ITEMS = [
  item('cool_stock', 'Cooler', 2),
  item('cool_crafted', 'Cooler', 2),
  item('cool_big', 'Cooler', 3),
  item('power_stock', 'PowerPlant', 2),
  item('shield_shop', 'Shield', 2),
  item('qd_stock', 'QuantumDrive', 2),
  item('qd_new', 'QuantumDrive', 2),
  item('jump_stock', 'JumpDrive', 2),
  item('gun_stock', 'WeaponGun', 2),
  item('gun_new', 'WeaponGun', 2),
  item('laser_stock', 'WeaponMining', 2),
  item('module_a', 'MiningModifier', 1),
  item('radar_nameless', 'Radar', 2, null),
];
const itemsByUuid = new Map(ITEMS.map((i) => [i.uuid, i]));

const PORTS: VehiclePortRow[] = [
  port(0, 'hardpoint_power_plant', 'PowerPlant', 'power_stock'),
  port(1, 'hardpoint_cooler', 'Cooler', 'cool_stock'),
  port(2, 'hardpoint_shield', 'Shield', null),
  port(3, 'hardpoint_quantum_drive', 'QuantumDrive', 'qd_stock'),
  port(4, 'hardpoint_Jump_Drive', 'JumpDrive', 'jump_stock', { parent_ordinal: 3, depth: 1 }),
  port(5, 'hardpoint_gun_left', 'Turret', null, { editable: false }),
  port(6, 'hardpoint_class_2', 'WeaponGun', 'gun_stock', { parent_ordinal: 5, depth: 1 }),
  port(7, 'hardpoint_mining', 'WeaponMining', 'laser_stock'),
  port(8, 'hardpoint_radar', 'Radar', 'radar_nameless'),
];
const ITEM_PORTS = new Map<string, ItemPortRow[]>([
  ['laser_stock', [{ item_uuid: 'laser_stock', ordinal: 0, name: 'BONE_ItemPort_Consumable_1', port_type: 'MiningModifier', sub_type: null, size_min: 1, size_max: 1, editable: true }]],
]);

const BLUEPRINTS = [{ uuid: 'bp_cool', output_item_uuid: 'cool_crafted' }] as BlueprintRow[];
const SLOTS: SlotRow[] = [
  { blueprint_uuid: 'bp_cool', ordinal: 0, name: 'Shell' },
  { blueprint_uuid: 'bp_cool', ordinal: 1, name: 'Coolant' },
];

const input = (
  loadout: FleetLoadoutRow[],
  mix: [string, [number, number][]][] = [],
  more: Partial<HandoverInput> = {},
): HandoverInput => ({
  ship: { id: 'ship-1', name: '  ' },
  vehicle: { name: 'M80', class_name: 'ORIG_m80' },
  views: loadoutView(PORTS, loadout, itemsByUuid, ITEM_PORTS),
  ports: PORTS,
  mixBySlotKey: new Map(mix.map(([k, m]) => [k, new Map(m)])),
  blueprints: BLUEPRINTS,
  blueprintSlots: SLOTS,
  ...more,
});
const at = (out: ReturnType<typeof buildHandover>, leaf: string) =>
  out.handover!.ports.find((p) => p.path[p.path.length - 1] === leaf);

describe('buildHandover', () => {
  it('names the ship by its model when it has no title, and the hull by its class', () => {
    const out = buildHandover(input([]));
    expect(out.handover!.ship).toEqual({ id: 'ship-1', name: 'M80', hullClass: 'ORIG_m80', hullName: 'M80' });
    expect(buildHandover(input([], [], { ship: { id: 'x', name: 'Mule' } })).handover!.ship.name).toBe('Mule');
  });

  it('hands over every port the page shows, stock parts as stock, nested ports under their parent', () => {
    const out = buildHandover(input([]));
    expect(out.heldBack).toEqual([]);
    expect(out.handover!.ports).toEqual(
      expect.arrayContaining([
        { path: ['hardpoint_power_plant'], itemClass: 'POWER_STOCK', stock: true },
        { path: ['hardpoint_cooler'], itemClass: 'COOL_STOCK', stock: true },
        { path: ['hardpoint_quantum_drive', 'hardpoint_Jump_Drive'], itemClass: 'JUMP_STOCK', stock: true },
        { path: ['hardpoint_gun_left', 'hardpoint_class_2'], itemClass: 'GUN_STOCK', stock: true },
        // a bare port and a bare module slot: empty, and not a change
        { path: ['hardpoint_shield'], itemClass: null, stock: true },
        { path: ['hardpoint_mining', 'BONE_ItemPort_Consumable_1'], itemClass: null, stock: true },
      ]),
    );
    // a stock part the Catalog has no class name for is left to the other site
    expect(at(out, 'hardpoint_radar')).toBeUndefined();
  });

  it('hands a crafted part over with its craft level by slot name', () => {
    const out = buildHandover(input([row('1', 'cool_crafted', 7, 812)], [['1', [[0, 700], [1, 850]]]]));
    expect(at(out, 'hardpoint_cooler')).toEqual({
      path: ['hardpoint_cooler'], itemClass: 'COOL_CRAFTED', stock: false, craft: { Shell: 700, Coolant: 850 },
    });
  });

  it('hands over uncrafted: a stash part without slot qualities, a loose part, a shop part at 500', () => {
    const out = buildHandover(
      input([row('1', 'cool_crafted', 7, 812), row('3', 'qd_new', null, 640), row('2', 'shield_shop', 9, 500)]),
    );
    expect(at(out, 'hardpoint_cooler')).toEqual({ path: ['hardpoint_cooler'], itemClass: 'COOL_CRAFTED', stock: false });
    expect(at(out, 'hardpoint_quantum_drive')).toEqual({ path: ['hardpoint_quantum_drive'], itemClass: 'QD_NEW', stock: false });
    expect(at(out, 'hardpoint_shield')).toEqual({ path: ['hardpoint_shield'], itemClass: 'SHIELD_SHOP', stock: false });
  });

  it('ignores slot qualities on a part that is not from the stash', () => {
    const out = buildHandover(input([row('1', 'cool_crafted', null, 812)], [['1', [[0, 700]]]]));
    expect(at(out, 'hardpoint_cooler')!.craft).toBeUndefined();
  });

  it('hands a port emptied on purpose over as empty, and as a change', () => {
    const out = buildHandover(input([row('4', null)]));
    expect(at(out, 'hardpoint_Jump_Drive')).toEqual({
      path: ['hardpoint_quantum_drive', 'hardpoint_Jump_Drive'], itemClass: null, stock: false,
    });
  });

  it('hands over a gun under its mount and a module on its laser', () => {
    const out = buildHandover(input([row('6', 'gun_new', null, 500), row('7/0', 'module_a', null, null)]));
    expect(at(out, 'hardpoint_class_2')).toEqual({
      path: ['hardpoint_gun_left', 'hardpoint_class_2'], itemClass: 'GUN_NEW', stock: false,
    });
    expect(at(out, 'BONE_ItemPort_Consumable_1')).toEqual({
      path: ['hardpoint_mining', 'BONE_ItemPort_Consumable_1'], itemClass: 'MODULE_A', stock: false,
    });
  });

  it.each([
    ['a part the Catalog does not have', [row('1', 'gone', 7, 800)], [] as [string, [number, number][]][], 'unknown', '(unknown item)'],
    ['a part of the wrong size', [row('1', 'cool_big', 7, 800)], [], 'fit', 'the cool_big'],
    ['a part of the wrong type', [row('1', 'qd_new', 7, 800)], [], 'fit', 'the qd_new'],
    ['a slot the blueprint does not have', [row('1', 'cool_crafted', 7, 800)], [['1', [[0, 700], [5, 900]]]], 'slot', 'the cool_crafted'],
    ['a slot quality out of range', [row('1', 'cool_crafted', 7, 800)], [['1', [[0, 1001]]]], 'quality', 'the cool_crafted'],
    ['a quality out of range', [row('1', 'cool_crafted', 7, 1200)], [], 'quality', 'the cool_crafted'],
  ] as const)('holds back %s: the stock part goes over and the part is named', (_what, loadout, mix, reason, part) => {
    const mixes = mix.map(([k, m]): [string, [number, number][]] => [k, m.map(([o, q]): [number, number] => [o, q])]);
    const out = buildHandover(input([...loadout], mixes));
    expect(out.heldBack).toEqual([{ port: 'hardpoint_cooler', part, reason }]);
    expect(at(out, 'hardpoint_cooler')).toEqual({ path: ['hardpoint_cooler'], itemClass: 'COOL_STOCK', stock: true });
  });

  it('has nothing to hand over when the hull has no class name', () => {
    expect(buildHandover(input([], [], { vehicle: { name: 'M80', class_name: null } }))).toEqual({
      handover: null, heldBack: [],
    });
    expect(buildHandover(input([], [], { vehicle: null })).handover).toBeNull();
  });
});
