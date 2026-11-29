/**
 * The Locker model (035): six body roots always render, the mount
 * whitelist keeps consumable-class slots out, rails nest two deep
 * under a stowed gun, and the torso's class gates the backpack slot.
 */
import { describe, expect, it } from 'vitest';
import {
  BODY_SLOTS,
  backpackGate,
  gearPortRule,
  lockerView,
  portHolderUuids,
  type LockerSlotRow,
} from '@/lib/locker';
import { slotAccepts } from '@/lib/loadout';
import type { ItemPortRow, ItemRow } from '@/types/crafting';

const item = (over: Partial<ItemRow> & { uuid: string; name: string }): ItemRow =>
  ({ type: 'Char_Armor_Torso', sub_type: null, grade: null, size: null, classifier: null, commodity_uuid: null, image_url: null, ...over }) as ItemRow;

const port = (
  item_uuid: string,
  ordinal: number,
  port_type: string,
  sub_type: string | null = null,
  size_min: number | null = 1,
  size_max: number | null = 1,
  name = `bone_${ordinal}`,
): ItemPortRow => ({
  item_uuid, ordinal, name, port_type, sub_type, size_min, size_max, editable: true,
});

const TORSO = item({ uuid: 'adp', name: 'ADP Core', sub_type: 'Heavy' });
const LEGS = item({ uuid: 'adp-legs', name: 'ADP Legs', type: 'Char_Armor_Legs' });
const RIFLE = item({ uuid: 'karna', name: 'Karna', type: 'WeaponPersonal', sub_type: 'Medium', size: 3 });
const KNIFE = item({ uuid: 'fang', name: 'Demon Fang', type: 'WeaponPersonal', sub_type: 'Knife', size: 1 });
const SIGHT = item({ uuid: 'gm-x', name: 'Gamma Plus', type: 'WeaponAttachment', sub_type: 'IronSight', size: 2 });
const items = new Map([TORSO, LEGS, RIFLE, KNIFE, SIGHT].map((i) => [i.uuid, i]));

// the ADP-style torso: 2 gun slots, magazines/grenades (ignored),
// gadget, and the heavy-class backpack port (gate, not a slot)
const torsoPorts: ItemPortRow[] = [
  port('adp', 0, 'WeaponPersonal', 'Medium', 2, 4),
  port('adp', 1, 'WeaponPersonal', 'Medium', 2, 5),
  port('adp', 2, 'WeaponAttachment', 'Magazine'),
  port('adp', 3, 'WeaponPersonal', 'Grenade'),
  port('adp', 4, 'Gadget', null, 1, 2),
  port('adp', 5, 'Char_Armor_Backpack', null, 1, 3),
];
const riflePorts: ItemPortRow[] = [
  port('karna', 0, 'WeaponAttachment', 'Magazine'),
  port('karna', 1, 'WeaponAttachment', 'IronSight', 1, 3),
  port('karna', 2, 'WeaponAttachment', 'BottomAttachment', 1, 2),
];
const itemPorts = new Map<string, ItemPortRow[]>([
  ['adp', torsoPorts],
  ['karna', riflePorts],
]);

const row = (slot_key: string, item_uuid: string, holding_id: number | null = null): LockerSlotRow =>
  ({ kit_id: 'worn', slot_key, item_uuid, holding_id, quality: null, from_stash: holding_id !== null, updated_at: '' });

describe('gearPortRule', () => {
  it('keeps weapons, knife, gadgets and rails; drops the consumable class', () => {
    expect(gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Medium' })?.label).toBe('stowed weapon');
    expect(gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Small' })?.label).toBe('sidearm');
    expect(gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Knife' })?.subTypes).toEqual(['Knife', 'Gadget']);
    expect(gearPortRule({ port_type: 'Gadget', sub_type: null })?.itemType).toBe('Gadget');
    expect(gearPortRule({ port_type: 'WeaponAttachment', sub_type: 'IronSight' })?.label).toBe('optics');
    expect(gearPortRule({ port_type: 'WeaponAttachment', sub_type: 'BottomAttachment' })?.subTypes).toContain('Utility');
    for (const ignored of [
      { port_type: 'WeaponAttachment', sub_type: 'Magazine' },
      { port_type: 'WeaponPersonal', sub_type: 'Grenade' },
      { port_type: 'FPS_Consumable', sub_type: null },
      { port_type: 'FPS_Radar', sub_type: null },
      { port_type: 'Display', sub_type: null },
      { port_type: 'Char_Flair', sub_type: null },
      { port_type: 'Char_Clothing_Hat', sub_type: null },
      { port_type: 'AttachedPart', sub_type: null },
      { port_type: 'Char_Armor_Helmet', sub_type: null }, // hardsuit ports: v2
      { port_type: 'Char_Armor_Backpack', sub_type: null }, // the gate, not a slot
    ]) {
      expect(gearPortRule(ignored)).toBeNull();
    }
  });

  it('gun slots refuse knives (sub gate), knife slots refuse guns', () => {
    const gunRule = gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Medium' })!;
    const gunSlot = { itemType: gunRule.itemType, sizeMin: 2, sizeMax: 4, subTypes: gunRule.subTypes };
    expect(slotAccepts(gunSlot, RIFLE)).toBe(true);
    expect(slotAccepts(gunSlot, KNIFE)).toBe(false);
    const knifeRule = gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Knife' })!;
    const knifeSlot = { itemType: knifeRule.itemType, sizeMin: 1, sizeMax: 1, subTypes: knifeRule.subTypes };
    expect(slotAccepts(knifeSlot, KNIFE)).toBe(true);
    expect(slotAccepts(knifeSlot, RIFLE)).toBe(false);
    // field-verified: the knife slot is the second UTILITY slot — a
    // rangefinder or another multitool rides it as readily as the blade
    const RANGEFINDER = item({ uuid: 'xdl', name: 'XDL Rangefinder', type: 'WeaponPersonal', sub_type: 'Gadget', size: 1 });
    expect(slotAccepts(knifeSlot, RANGEFINDER)).toBe(true);
  });

  it('handheld tools ride weapon slots; the utility loop takes tools, not mining gadgets', () => {
    // WeaponPersonal/Gadget items: MaxLift (s2), multitool/medgun (s1)
    const MAXLIFT = item({ uuid: 'maxlift', name: 'MaxLift', type: 'WeaponPersonal', sub_type: 'Gadget', size: 2 });
    const MEDGUN = item({ uuid: 'medgun', name: 'ParaMed', type: 'WeaponPersonal', sub_type: 'Gadget', size: 1 });
    const OREBOT = item({ uuid: 'orebot', name: 'OreBot', type: 'Gadget', sub_type: null, size: 1 });
    const gunRule = gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Medium' })!;
    const gunSlot = { itemType: gunRule.itemType, sizeMin: 2, sizeMax: 4, subTypes: gunRule.subTypes };
    expect(slotAccepts(gunSlot, MAXLIFT)).toBe(true); // stows on the back
    expect(slotAccepts(gunSlot, MEDGUN)).toBe(false); // size 1 under the 2–4 gate
    const sidearmRule = gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Small' })!;
    const holster = { itemType: sidearmRule.itemType, sizeMin: 1, sizeMax: 1, subTypes: sidearmRule.subTypes };
    expect(slotAccepts(holster, MEDGUN)).toBe(true); // the medgun-as-sidearm read
    const utilRule = gearPortRule({ port_type: 'WeaponPersonal', sub_type: 'Gadget' })!;
    expect(utilRule).toMatchObject({ itemType: 'WeaponPersonal', subTypes: ['Gadget'], label: 'utility' });
    const loop = { itemType: utilRule.itemType, sizeMin: 1, sizeMax: 1, subTypes: utilRule.subTypes };
    expect(slotAccepts(loop, MEDGUN)).toBe(true);
    expect(slotAccepts(loop, OREBOT)).toBe(false); // mining gadgets go on Gadget loops
    const gadgetLoop = gearPortRule({ port_type: 'Gadget', sub_type: null })!;
    expect(slotAccepts({ itemType: gadgetLoop.itemType, sizeMin: 1, sizeMax: 2, subTypes: gadgetLoop.subTypes }, OREBOT)).toBe(true);
  });

  it("the multitool's head slot renders; its canisters never do", () => {
    // module_attach takes the OreBit/LifeGuard/SRT heads — without one
    // the tool is inert; magazine_attach and canister_attach stay out
    const head = gearPortRule({ port_type: 'WeaponAttachment', sub_type: 'Utility' })!;
    expect(head).toMatchObject({ itemType: 'WeaponAttachment', subTypes: ['Utility'], label: 'attachment' });
    const OREBIT = item({ uuid: 'orebit', name: 'OreBit Mining Attachment', type: 'WeaponAttachment', sub_type: 'Utility', size: 1 });
    expect(slotAccepts({ itemType: head.itemType, sizeMin: 1, sizeMax: 1, subTypes: head.subTypes }, OREBIT)).toBe(true);
    expect(gearPortRule({ port_type: 'WeaponAttachment', sub_type: 'Personal' })).toBeNull();
  });
});

describe('lockerView', () => {
  it('all six body roots render even when nothing is worn', () => {
    const views = lockerView([], items, itemPorts);
    expect(views.map((v) => v.slot.key)).toEqual(BODY_SLOTS.map((d) => d.key));
    expect(views.every((v) => v.equipped === null)).toBe(true);
  });

  it('a worn torso opens its manageable mounts only; a stowed gun opens rails', () => {
    const views = lockerView(
      [row('torso', 'adp', 11), row('torso/0', 'karna', 12), row('torso/0/1', 'gm-x')],
      items,
      itemPorts,
    );
    expect(views.map((v) => v.slot.key)).toEqual([
      'helmet', 'undersuit',
      'torso', 'torso/0', 'torso/0/1', 'torso/0/2', 'torso/1', 'torso/4',
      'arms', 'legs', 'backpack',
    ]);
    const gun = views.find((v) => v.slot.key === 'torso/0')!;
    expect(gun.slot.depth).toBe(1);
    expect(gun.equipped).toMatchObject({ name: 'Karna', source: 'stash', holdingId: 12 });
    const optics = views.find((v) => v.slot.key === 'torso/0/1')!;
    expect(optics.slot.depth).toBe(2);
    expect(optics.slot.name).toBe('optics');
    expect(optics.equipped).toMatchObject({ name: 'Gamma Plus', source: 'loose', holdingId: null });
    // the magazine rail and grenade slots never became rows
    expect(views.find((v) => v.slot.key === 'torso/0/0')).toBeUndefined();
    expect(views.find((v) => v.slot.key === 'torso/3')).toBeUndefined();
  });

  it('the torso class gates the backpack slot; no torso = ungated', () => {
    const gated = lockerView([row('torso', 'adp')], items, itemPorts);
    const backpack = gated.find((v) => v.slot.key === 'backpack')!;
    expect(backpack.slot.sizeMax).toBe(3);
    const bare = lockerView([], items, itemPorts);
    expect(bare.find((v) => v.slot.key === 'backpack')!.slot.sizeMax).toBeNull();
    expect(backpackGate(torsoPorts)).toEqual({ sizeMin: 1, sizeMax: 3 });
    expect(backpackGate(undefined)).toEqual({ sizeMin: null, sizeMax: null });
  });

  it('shared points: an occupied point silences its twins; empties go to the outermost piece', () => {
    // torso and backpack both OFFER wep_stocked_2/3 and gadget_attach_1
    // — the character has one of each point (the phantom-4-weapons bug)
    const BP = item({ uuid: 'zeus-bp', name: 'Zeus Pack', type: 'Char_Armor_Backpack', size: 3 });
    const shared = new Map<string, ItemPortRow[]>([
      ['adp', [
        port('adp', 0, 'WeaponPersonal', 'Medium', 2, 4, 'wep_stocked_2'),
        port('adp', 1, 'WeaponPersonal', 'Medium', 2, 5, 'wep_stocked_3'),
        port('adp', 4, 'Gadget', null, 1, 2, 'gadget_attach_1'),
      ]],
      ['zeus-bp', [
        port('zeus-bp', 0, 'WeaponPersonal', 'Medium', 2, 4, 'wep_stocked_2'),
        port('zeus-bp', 1, 'WeaponPersonal', 'Medium', 2, 5, 'wep_stocked_3'),
        port('zeus-bp', 2, 'Gadget', null, 1, 2, 'gadget_attach_1'),
      ]],
      ['karna', riflePorts],
    ]);
    const allItems = new Map(items);
    allItems.set(BP.uuid, BP);
    const views = lockerView(
      [row('torso', 'adp', 11), row('torso/0', 'karna', 12), row('backpack', 'zeus-bp')],
      allItems,
      shared,
    );
    const keys = views.map((v) => v.slot.key);
    // the gun on the torso keeps its point (+ rails); the torso's other
    // offers are silenced — the backpack provides the empty twins
    expect(keys).toEqual([
      'helmet', 'undersuit',
      'torso', 'torso/0', 'torso/0/1', 'torso/0/2',
      'arms', 'legs',
      'backpack', 'backpack/1', 'backpack/2',
    ]);
    // total big-weapon slots on screen: the stowed gun + ONE empty — never four
    const weaponSlots = views.filter((v) => v.slot.itemType === 'WeaponPersonal');
    expect(weaponSlots).toHaveLength(2);
  });

  it('portHolderUuids covers pieces and stowed guns alike', () => {
    expect(
      portHolderUuids([row('torso', 'adp'), row('torso/0', 'karna'), row('legs', 'adp-legs')]).sort(),
    ).toEqual(['adp', 'adp-legs', 'karna']);
  });
});
