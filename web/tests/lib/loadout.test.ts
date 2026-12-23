import {
  aboardHoldings,
  catalogCandidates,
  childViews,
  isLoadoutPort,
  linksByHolding,
  loadoutView,
  slotAccepts,
  stashCandidates,
} from '@/lib/loadout';
import type { FleetLoadoutRow } from '@/lib/api/fleet';
import type { ItemPortRow, ItemRow, VehiclePortRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const SHIP = 'ship-1';
const port = (over: Partial<VehiclePortRow>): VehiclePortRow => ({
  vehicle_uuid: 'v', ordinal: 0, parent_ordinal: null, depth: 0, name: 'hardpoint_shield_generator',
  port_type: 'Shield', sub_type: 'UNDEFINED', size_min: 1, size_max: 1, editable: true,
  equipped_item_uuid: 'bulwark', equipped_item_name: 'Bulwark', ...over,
});
const item = (over: Partial<ItemRow> & { uuid: string; name: string }): ItemRow =>
  ({ type: 'Shield', sub_type: null, grade: 'B', size: 1, classifier: null, commodity_uuid: null, image_url: null, ...over }) as ItemRow;
const holding = (over: Partial<HoldingRow> & { id: number }): HoldingRow =>
  ({ user_id: 'u', material_uuid: null, item_uuid: 'fr66', location_uuid: 'loc-a', quality: 907, quantity: 1, unit: 'count', recorded_build: '4.9', updated_at: '', ...over }) as HoldingRow;
const row = (slot_key: string, item_uuid: string, holding_id: number | null = null, quality: number | null = null): FleetLoadoutRow =>
  ({ ship_id: SHIP, slot_key, item_uuid, holding_id, quality, updated_at: '' });

const BULWARK = item({ uuid: 'bulwark', name: 'Bulwark', grade: 'C' });
const FR66 = item({ uuid: 'fr66', name: 'FR-66', grade: 'A' });
const BIG = item({ uuid: 'big', name: 'Armada', size: 3 });
const COOLER = item({ uuid: 'snow', name: 'Snowfall', type: 'Cooler' });
const ARBOR = item({ uuid: 'arbor', name: 'Arbor MH2', type: 'WeaponMining', size: 2 });
const HELIX = item({ uuid: 'helix', name: 'Helix II', type: 'WeaponMining', size: 2 });
const FOCUS = item({ uuid: 'focus', name: 'Focus III Module', type: 'MiningModifier', size: 1 });
const items = new Map([BULWARK, FR66, BIG, COOLER, ARBOR, HELIX, FOCUS].map((i) => [i.uuid, i]));
const laserPorts: ItemPortRow[] = [
  { item_uuid: 'arbor', ordinal: 0, name: 'BONE_ItemPort_Consumable_1', port_type: 'MiningModifier', sub_type: 'Gun', size_min: 1, size_max: 1, editable: true },
  { item_uuid: 'arbor', ordinal: 1, name: 'BONE_ItemPort_Consumable_2', port_type: 'MiningModifier', sub_type: 'Gun', size_min: 1, size_max: 1, editable: true },
  { item_uuid: 'helix', ordinal: 0, name: 'BONE_ItemPort_Consumable_1', port_type: 'MiningModifier', sub_type: 'Gun', size_min: 1, size_max: 1, editable: true },
  { item_uuid: 'helix', ordinal: 1, name: 'BONE_ItemPort_Consumable_2', port_type: 'MiningModifier', sub_type: 'Gun', size_min: 1, size_max: 1, editable: true },
  { item_uuid: 'helix', ordinal: 2, name: 'BONE_ItemPort_Consumable_3', port_type: 'MiningModifier', sub_type: 'Gun', size_min: 1, size_max: 1, editable: true },
];
const itemPorts = new Map<string, ItemPortRow[]>();
for (const p of laserPorts) itemPorts.set(p.item_uuid, [...(itemPorts.get(p.item_uuid) ?? []), p]);

describe('ports → slots', () => {
  it('only editable LEAF ports are slots; mounts and fixed ports are containers', () => {
    expect(isLoadoutPort(port({}))).toBe(true);
    // a locked core component is still listed (read-only); a fixed gun port is not
    expect(isLoadoutPort(port({ editable: false }))).toBe(true);
    expect(isLoadoutPort(port({ port_type: 'WeaponGun', editable: false }))).toBe(false);
    expect(isLoadoutPort(port({ port_type: 'Turret', sub_type: 'GunTurret' }))).toBe(false);
    expect(isLoadoutPort(port({ port_type: 'WeaponGun', sub_type: 'Gun', depth: 2, parent_ordinal: 4 }))).toBe(true);
    expect(isLoadoutPort(port({ port_type: 'WeaponMining', sub_type: 'Gun', depth: 1, parent_ordinal: 9 }))).toBe(true);
  });
  it('accepts by type and size', () => {
    const s = { itemType: 'Shield', sizeMin: 1, sizeMax: 1 };
    expect(slotAccepts(s, FR66)).toBe(true);
    expect(slotAccepts(s, BIG)).toBe(false);
    expect(slotAccepts(s, COOLER)).toBe(false);
  });
  it('linksByHolding sums links across mixed fleet and locker rows (035)', () => {
    const by = linksByHolding([
      { holding_id: 7 }, // a fleet row
      { holding_id: 7 }, // a locker row backing the same merged stack
      { holding_id: null },
      { holding_id: 9 },
    ]);
    expect(by.get(7)).toBe(2);
    expect(by.get(9)).toBe(1);
    expect(by.has(0)).toBe(false);
  });
  it('a slot with subTypes narrows to matching item sub_types (035 gear rails)', () => {
    const sight = item({ uuid: 'gm-x', name: 'Gamma Max', type: 'WeaponAttachment', sub_type: 'IronSight', size: 2 });
    const barrel = item({ uuid: 'tac', name: 'Tacit Suppressor', type: 'WeaponAttachment', sub_type: 'Barrel', size: 2 });
    const rail = { itemType: 'WeaponAttachment', sizeMin: 1, sizeMax: 3, subTypes: ['IronSight'] };
    expect(slotAccepts(rail, sight)).toBe(true);
    expect(slotAccepts(rail, barrel)).toBe(false);
    // fleet slots never set subTypes — behavior unchanged
    expect(slotAccepts({ itemType: 'Shield', sizeMin: 1, sizeMax: 1 }, FR66)).toBe(true);
  });
});

describe('loadoutView', () => {
  const ports = [
    port({ ordinal: 3 }),
    port({ ordinal: 9, name: 'hardpoint_mining_cab', port_type: 'UtilityTurret', sub_type: 'MannedTurret', size_min: 4, size_max: 4, editable: false, equipped_item_uuid: null, equipped_item_name: 'Manned Turret' }),
    port({ ordinal: 10, parent_ordinal: 9, depth: 1, name: 'hardpoint_weapon_mining', port_type: 'WeaponMining', sub_type: 'Gun', size_min: 2, size_max: 2, equipped_item_uuid: 'arbor', equipped_item_name: 'Arbor MH2' }),
  ];

  it('groups core before industrial; the laser on the cab exposes its module slots', () => {
    const v = loadoutView(ports, [], items, itemPorts);
    expect(v.map((x) => [x.slot.key, x.slot.kind, x.slot.depth, x.equipped?.name, x.equipped?.source])).toEqual([
      ['3', 'shield', 0, 'Bulwark', 'stock'],
      ['10', 'laser', 0, 'Arbor MH2', 'stock'],
      ['10/0', 'module', 1, undefined, undefined],
      ['10/1', 'module', 1, undefined, undefined],
    ]);
  });

  it('a different laser brings its own slot count; modules and parts carry their source', () => {
    const loadout = [row('10', 'helix'), row('10/2', 'focus', 42, 950), row('3', 'fr66', 7, 907)];
    const v = loadoutView(ports, loadout, items, itemPorts);
    expect(v.map((x) => [x.slot.key, x.equipped?.name ?? null, x.equipped?.source ?? null, x.equipped?.holdingId ?? null])).toEqual([
      ['3', 'FR-66', 'stash', 7],
      ['10', 'Helix II', 'loose', null],
      ['10/0', null, null, null],
      ['10/1', null, null, null],
      ['10/2', 'Focus III Module', 'stash', 42],
    ]);
    expect(childViews(v, '10').map((c) => c.slot.key)).toEqual(['10/0', '10/1', '10/2']);
  });

  it('a row without an item is an EMPTY port (030): bare, not stock — and its modules are gone', () => {
    const empty: FleetLoadoutRow = { ship_id: SHIP, slot_key: '10', item_uuid: null, holding_id: null, quality: null, updated_at: '' };
    const v = loadoutView(ports, [empty], items, itemPorts);
    expect(v.map((x) => [x.slot.key, x.equipped?.source ?? null])).toEqual([
      ['3', 'stock'],
      ['10', null],
    ]);
  });
});

describe('candidates', () => {
  it('stash: fitting item holdings not already aboard; catalog: fitting items by name', () => {
    const holdings = [
      holding({ id: 1 }),
      holding({ id: 2, quality: 950 }),
      holding({ id: 3, location_uuid: SHIP }),
      holding({ id: 4, item_uuid: 'big' }),
      holding({ id: 5, item_uuid: null, material_uuid: 'iron' }),
      holding({ id: 6, quantity: 0 }),
    ];
    const [shield, laser] = loadoutView([port({ ordinal: 0 }), port({ ordinal: 1, port_type: 'WeaponMining', size_min: 2, size_max: 2 })], [], items);
    // the unlinked unit already aboard leads; a fully linked one is not offered
    expect(stashCandidates(shield.slot, holdings, items, SHIP).map((c) => [c.holding.id, c.aboard])).toEqual([[3, true], [2, false], [1, false]]);
    expect(stashCandidates(shield.slot, holdings, items, SHIP, new Map([[3, 1]])).map((c) => c.holding.id)).toEqual([2, 1]);
    // linked on ANOTHER ship (not aboard here) — never offered
    expect(stashCandidates(shield.slot, holdings, items, SHIP, new Map([[1, 1]])).map((c) => c.holding.id)).toEqual([3, 2]);
    expect(catalogCandidates(shield.slot, [...items.values()]).map((i) => i.name)).toEqual(['Bulwark', 'FR-66']);
    expect(catalogCandidates(laser.slot, [...items.values()]).map((i) => i.name)).toEqual(['Arbor MH2', 'Helix II']);
    expect(aboardHoldings(SHIP, holdings).map((h) => h.id)).toEqual([3]);
  });
});

describe('listed mounts', () => {
  it('a turret with two guns is listed above them; a single-gun gimbal is not', () => {
    const ports = [
      port({ ordinal: 0, name: 'hardpoint_remoteturret_left', port_type: 'Turret', sub_type: 'GunTurret', size_min: 5, size_max: 5, editable: false, equipped_item_uuid: null, equipped_item_name: 'Remote Turret' }),
      port({ ordinal: 1, parent_ordinal: 0, depth: 1, name: 'joint_turret_weapon_left', port_type: 'Turret', sub_type: 'GunTurret', size_min: 4, size_max: 4, editable: false, equipped_item_uuid: null, equipped_item_name: 'VariPuck S4' }),
      port({ ordinal: 2, parent_ordinal: 1, depth: 2, name: 'hardpoint_class_2', port_type: 'WeaponGun', sub_type: 'Gun', size_min: 4, size_max: 4, equipped_item_uuid: null, equipped_item_name: 'CF-447 Rhino' }),
      port({ ordinal: 3, parent_ordinal: 0, depth: 1, name: 'joint_turret_weapon_right', port_type: 'Turret', sub_type: 'GunTurret', size_min: 4, size_max: 4, editable: false, equipped_item_uuid: null, equipped_item_name: 'VariPuck S4' }),
      port({ ordinal: 4, parent_ordinal: 3, depth: 2, name: 'hardpoint_class_2', port_type: 'WeaponGun', sub_type: 'Gun', size_min: 4, size_max: 4, equipped_item_uuid: null, equipped_item_name: 'CF-447 Rhino' }),
      port({ ordinal: 5, name: 'hardpoint_weapon_nose', port_type: 'Turret', sub_type: 'GunTurret', size_min: 3, size_max: 3, editable: true, equipped_item_uuid: null, equipped_item_name: 'VariPuck S3' }),
      port({ ordinal: 6, parent_ordinal: 5, depth: 1, name: 'hardpoint_class_2', port_type: 'WeaponGun', sub_type: 'Gun', size_min: 3, size_max: 3, equipped_item_uuid: null, equipped_item_name: 'CF-337 Panther' }),
    ];
    const v = loadoutView(ports, [], items);
    // free-standing guns first, then the listed turret with its pair
    expect(v.map((x) => [x.slot.key, x.slot.container, x.slot.depth, x.slot.stockName ?? x.equipped?.name])).toEqual([
      ['6', false, 0, 'CF-337 Panther'],
      ['mount:0', true, 0, 'Remote Turret'],
      ['2', false, 1, 'CF-447 Rhino'],
      ['4', false, 1, 'CF-447 Rhino'],
    ]);
  });
});

it('locked ports hide when an editable sibling of the type exists (MOLE cab radars); list when none does (capital cores)', () => {
  const ports = [
    port({ ordinal: 1, name: 'hardpoint_radar', port_type: 'Radar', editable: true, equipped_item_uuid: null, equipped_item_name: 'Surveyor' }),
    port({ ordinal: 2, name: 'hardpoint_radar_cab_front', port_type: 'Radar', editable: false, equipped_item_uuid: null, equipped_item_name: 'Radar' }),
    port({ ordinal: 3, name: 'hardpoint_shield_generator', port_type: 'Shield', editable: false }),
  ];
  const views = loadoutView(ports, [], new Map(), new Map());
  // one radar (the editable one), and the locked shield still listed — no editable Shield on this hull
  expect(views.map((v) => [v.slot.key, v.slot.locked])).toEqual([
    ['1', false],
    ['3', true],
  ]);
});

describe('ore pods (067)', () => {
  const ARGO_POD = item({ uuid: 'argo-pod', name: 'Argo Ore Pod', type: 'Container', sub_type: 'Cargo', class: 'cargo_shipmining_pod_mole' });
  const MISC_POD = item({ uuid: 'misc-pod', name: 'MISC Ore Pod', type: 'Container', sub_type: 'Cargo', class: 'cargo_shipmining_pod_prospector' });
  const ENHANCED = item({ uuid: 'enh-pod', name: 'MISC Enhanced Ore Pod', type: 'Container', sub_type: 'Cargo', class: 'cargo_shipmining_pod_moleprospector_btgl' });
  const GOLEM_POD = item({ uuid: 'golem-pod', name: 'GOLEM MC-4 Ore Pod', type: 'Container', sub_type: 'Cargo', class: 'cargo_shipmining_pod_golem_btgl' });
  const podItems = new Map([ARGO_POD, MISC_POD, ENHANCED, GOLEM_POD, BULWARK].map((i) => [i.uuid, i]));
  const saddle = (ordinal: number, over: Partial<VehiclePortRow> = {}) =>
    port({
      ordinal, name: `hardpoint_mining_pod_${ordinal}`, port_type: 'Container', sub_type: 'Cargo',
      equipped_item_uuid: 'argo-pod', equipped_item_name: 'Argo Ore Pod', ...over,
    });

  it('a pod saddle is a slot; other cargo fittings and fixed pods are not', () => {
    expect(isLoadoutPort(saddle(1))).toBe(true);
    expect(isLoadoutPort(saddle(1, { editable: false }))).toBe(false);
    expect(isLoadoutPort(saddle(1, { equipped_item_uuid: null, equipped_item_name: '<= PLACEHOLDER =>' }))).toBe(false);
    expect(isLoadoutPort(saddle(1, { equipped_item_name: 'GEO Resource Pod' }))).toBe(false);
  });

  it('pods list with the utility gear, after the lasers, holding the stock pod', () => {
    const views = loadoutView(
      [saddle(5), saddle(6), port({ ordinal: 2, port_type: 'WeaponMining', name: 'laser', size_min: 2, size_max: 2, equipped_item_uuid: 'arbor', equipped_item_name: 'Arbor MH2' })],
      [row('6', 'enh-pod', 11, 812)],
      new Map([...podItems, ['arbor', ARBOR]]),
    );
    expect(views.map((v) => [v.slot.key, v.slot.kind, v.slot.group, v.equipped?.source])).toEqual([
      ['2', 'laser', 'utility', 'stock'],
      ['5', 'pod', 'utility', 'stock'],
      ['6', 'pod', 'utility', 'stash'],
    ]);
    expect(views[1].slot.podFamily).toBe('mole');
  });

  it('a saddle whose stock pod the catalog does not know earns no row', () => {
    const views = loadoutView(
      [saddle(1, { equipped_item_uuid: 'roc-pod', equipped_item_name: 'Greycat ROC Ore Pod' })],
      [],
      podItems,
    );
    expect(views).toEqual([]);
  });

  it('a pod fits the hulls its class names: the enhanced MISC pod on MOLE and Prospector, never a Golem pod', () => {
    const [mole] = loadoutView([saddle(1)], [], podItems);
    const [prospector] = loadoutView(
      [saddle(1, { equipped_item_uuid: 'misc-pod', equipped_item_name: 'MISC Ore Pod' })],
      [],
      podItems,
    );
    const fits = (v: typeof mole) => [ARGO_POD, MISC_POD, ENHANCED, GOLEM_POD, BULWARK].filter((i) => slotAccepts(v.slot, i)).map((i) => i.uuid);
    expect(fits(mole)).toEqual(['argo-pod', 'enh-pod']);
    expect(fits(prospector)).toEqual(['misc-pod', 'enh-pod']);
  });
});
