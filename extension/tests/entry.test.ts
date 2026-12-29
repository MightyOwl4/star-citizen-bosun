import { describe, expect, it } from 'vitest';
import { blankPerfs, buildEntry, entryName, place, type PageRead } from '../src/integrations/spviewer/entry';
import type { Handover, HandoverPort } from '../src/protocol';

// cut from what SPViewer's page said on 2026-12-29 (Cutlass Black, MOLE)
const PAGE: PageRead = {
  vehicleClassName: 'ARGO_MOLE',
  patch: '5.0.0.13468618',
  categories: {
    weapongun: {
      '0-hardpoint_gun_left': 'Mount_Gimbal_S2',
      '0-hardpoint_gun_lefthardpoint_class_2': 'KLWE_LaserRepeater_S2',
      '1-hardpoint_gun_right': 'Mount_Gimbal_S2',
      '1-hardpoint_gun_righthardpoint_class_2': 'KLWE_LaserRepeater_S2',
    },
    mining: {
      '0-hardpoint_mining_cab_front': 'ARGO_MOLE_Turret_Front',
      '0-hardpoint_mining_cab_fronthardpoint_weapon_mining': 'Mining_Laser_GRIN_Arbor_S2',
      '0-hardpoint_mining_cab_fronthardpoint_weapon_miningBONE_ItemPort_Consumable_1': null,
    },
    cooler: { '0-hardpoint_cooler_right': 'COOL_A', '1-hardpoint_cooler_left': 'COOL_A' },
    quantumdrive: {
      '0-hardpoint_quantum_drive': 'QDRV_JUST_S02_Huracan_SCItem',
      '0-hardpoint_quantum_drivehardpoint_Jump_Drive': 'JDRV_TARS_S02_Excelsior_SCItem',
    },
    missile: { '0-hardpoint_Right_Pylon_03': 'MRCK_X' },
    somethingnew: { '0-hardpoint_new': 'X' },
  },
  items: {
    cooler: ['COOL_A', 'COOL_JSPN_S02_FrostStarEX_SCItem'],
    quantumdrive: ['QDRV_JUST_S02_Huracan_SCItem', 'QDRV_WETK_S02_XL1_SCItem', 'JDRV_TARS_S02_Excelsior_SCItem'],
  },
};

const port = (path: string[], itemClass: string | null, more: Partial<HandoverPort> = {}): HandoverPort => ({
  path,
  itemClass,
  stock: false,
  ...more,
});
const handover = (ports: HandoverPort[]): Handover => ({
  ship: { id: 's1', name: 'Digger', hullClass: 'argo_mole', hullName: 'MOLE' },
  ports,
});

describe('place', () => {
  it('finds a port by its names run together, whatever the case', () => {
    expect(place(['hardpoint_Cooler_Left'], PAGE)).toEqual({ category: 'cooler', key: '1-hardpoint_cooler_left' });
    expect(place(['hardpoint_gun_right', 'hardpoint_class_2'], PAGE)).toEqual({
      category: 'weapongun',
      key: '1-hardpoint_gun_righthardpoint_class_2',
    });
  });

  it('puts a port the stock ship lacks under its parent, with the parent’s number', () => {
    expect(
      place(['hardpoint_mining_cab_front', 'hardpoint_weapon_mining', 'BONE_ItemPort_Consumable_2'], PAGE),
    ).toEqual({
      category: 'mining',
      key: '0-hardpoint_mining_cab_fronthardpoint_weapon_miningBONE_ItemPort_Consumable_2',
    });
  });

  it('finds a jump drive that Bosun lists at the top under SPViewer’s quantum drive', () => {
    expect(place(['hardpoint_Jump_Drive'], PAGE)).toEqual({
      category: 'quantumdrive',
      key: '0-hardpoint_quantum_drivehardpoint_Jump_Drive',
    });
  });

  it('does not guess between several ports that end alike, nor in a category it cannot write', () => {
    expect(place(['hardpoint_class_2'], PAGE)).toBeNull();
    expect(place(['hardpoint_new'], PAGE)).toBeNull();
    expect(place(['hardpoint_nowhere'], PAGE)).toBeNull();
  });
});

describe('buildEntry', () => {
  it('writes every port of a touched category and leaves the other categories out', () => {
    const { loadoutData, carried, notCarried } = buildEntry(
      handover([port(['hardpoint_cooler_left'], 'COOL_JSPN_S02_FrostStarEX_SCItem', { craft: { Shell: 700, Coolant: 850, 'Pump Impeller': 600 } })]),
      PAGE,
      null,
    );
    expect(carried).toBe(1);
    expect(notCarried).toEqual([]);
    expect(loadoutData).toEqual({
      selectedCoolers: {
        '0-hardpoint_cooler_right': { className: 'COOL_A' },
        '1-hardpoint_cooler_left': {
          className: 'COOL_JSPN_S02_FrostStarEX_SCItem',
          'craftProperties_1-hardpoint_cooler_left': {
            Shell: 700,
            Coolant: 850,
            'Pump Impeller': 600,
            // the mean of the slots: what SPViewer shows on the part's badge
            globalQuality: (700 + 850 + 600) / 3,
          },
        },
      },
    });
  });

  it('gives slots that agree their own figure as the badge', () => {
    const { loadoutData } = buildEntry(
      handover([port(['hardpoint_cooler_left'], 'COOL_A', { craft: { Shell: 900, Coolant: 900 } })]),
      PAGE,
      null,
    );
    const coolers = loadoutData.selectedCoolers as Record<string, Record<string, unknown>>;
    expect(coolers['1-hardpoint_cooler_left']['craftProperties_1-hardpoint_cooler_left']).toEqual({
      Shell: 900,
      Coolant: 900,
      globalQuality: 900,
    });
  });

  it('hands an uncrafted part over by its class name alone, and an emptied port as empty', () => {
    const { loadoutData } = buildEntry(
      handover([
        port(['hardpoint_quantum_drive'], 'QDRV_WETK_S02_XL1_SCItem'),
        port(['hardpoint_quantum_drive', 'hardpoint_Jump_Drive'], null),
      ]),
      PAGE,
      null,
    );
    expect(loadoutData.selectedQuantumDrive).toEqual({
      '0-hardpoint_quantum_drive': { className: 'QDRV_WETK_S02_XL1_SCItem' },
      '0-hardpoint_quantum_drivehardpoint_Jump_Drive': null,
    });
  });

  it('keeps what the player changed in SPViewer on everything Bosun does not hand over', () => {
    const existing = {
      powerManagerState: { a: 1 },
      selectedMissilesRacks: { '0-hardpoint_Right_Pylon_03': { className: 'MRCK_PLAYERS_OWN' } },
      selectedCoolers: {
        '0-hardpoint_cooler_right': { className: 'COOL_PLAYERS_OWN', 'craftProperties_0-hardpoint_cooler_right': { Shell: 1 } },
        '1-hardpoint_cooler_left': { className: 'COOL_OLD', 'craftProperties_1-hardpoint_cooler_left': { Shell: 2 } },
      },
    };
    const { loadoutData } = buildEntry(handover([port(['hardpoint_cooler_left'], 'COOL_A')]), PAGE, existing);
    expect(loadoutData.powerManagerState).toEqual({ a: 1 });
    expect(loadoutData.selectedMissilesRacks).toEqual(existing.selectedMissilesRacks);
    expect(loadoutData.selectedCoolers).toEqual({
      '0-hardpoint_cooler_right': existing.selectedCoolers['0-hardpoint_cooler_right'],
      // replaced whole: the old part's craft level does not linger
      '1-hardpoint_cooler_left': { className: 'COOL_A' },
    });
    // the entry handed in is not changed
    expect(existing.selectedCoolers['1-hardpoint_cooler_left'].className).toBe('COOL_OLD');
  });

  it('names a changed part SPViewer does not know, and a changed port it does not have', () => {
    const { loadoutData, carried, notCarried } = buildEntry(
      handover([
        port(['hardpoint_cooler_left'], 'COOL_UNHEARD_OF'),
        port(['hardpoint_tractor'], 'TRACTOR_X'),
      ]),
      PAGE,
      null,
    );
    expect(carried).toBe(0);
    expect(loadoutData).toEqual({});
    expect(notCarried).toEqual([
      { port: 'hardpoint_cooler_left', item: 'COOL_UNHEARD_OF', reason: 'item' },
      { port: 'hardpoint_tractor', item: 'TRACTOR_X', reason: 'port' },
    ]);
  });

  it('says nothing about a stock part on a port only Bosun knows', () => {
    const { notCarried } = buildEntry(handover([port(['hardpoint_only_bosun'], 'X', { stock: true })]), PAGE, null);
    expect(notCarried).toEqual([]);
  });

  it('does not check a part against a list SPViewer did not give', () => {
    const { carried } = buildEntry(
      handover([port(['hardpoint_gun_left', 'hardpoint_class_2'], 'ANY_GUN')]),
      PAGE,
      null,
    );
    expect(carried).toBe(1);
  });
});

describe('entryName', () => {
  it('is the ship’s name after "Bosun —"', () => {
    expect(entryName('M80', [])).toBe('Bosun — M80');
  });
  it('numbers a second and a third ship that would share it', () => {
    expect(entryName('M80', ['Bosun — M80'])).toBe('Bosun — M80 - 2');
    expect(entryName('M80', ['bosun — m80', 'Bosun — M80 - 2', 'My own'])).toBe('Bosun — M80 - 3');
  });
});

describe('blankPerfs', () => {
  it('has every field SPViewer’s list reads', () => {
    const p = blankPerfs() as Record<string, Record<string, unknown>>;
    expect(Object.keys(p)).toEqual(['weapons', 'shield', 'cooler', 'powerplant', 'quantumdrive', 'weight']);
    expect(Object.keys(p.weapons)).toEqual(['sustainedDPSDuration', 'pilot', 'crew', 'emp', 'missiles']);
  });
});
