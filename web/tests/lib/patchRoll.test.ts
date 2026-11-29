import { describe, expect, it } from 'vitest';

const NO_SHIPS = { partsStayAboard: true, aboardIds: new Set<string>() };
import { planPatchRoll } from '@/lib/patchRoll';
import type { HoldingRow } from '@/types/materials';

const HOME = 'loc-home';
const AWAY_A = 'loc-a';
const AWAY_B = 'loc-b';

let nextId = 1;
function holding(partial: Partial<HoldingRow>): HoldingRow {
  return {
    id: nextId++,
    user_id: 'u',
    material_uuid: null,
    item_uuid: null,
    location_uuid: AWAY_A,
    quality: 500,
    quantity: 1,
    unit: 'count',
    recorded_build: '4.9.0-LIVE.1',
    updated_at: '',
    ...partial,
  } as HoldingRow;
}

// both gem shapes: the gem ITEM uuid and its commodity (material) uuid
const GEMS = new Set(['gem-item', 'gem-commodity']);

describe('planPatchRoll — the wizard preview mirrors roll_patch()', () => {
  it('a worn unit rides the body like a part rides its hull (its location is the worn kit)', () => {
    // 2026-10-14: the roll sent a worn Defiance Arms to Lorville while
    // the Locker kept its link — the worn kit is a kept place now
    const WORN = 'kit-worn';
    const holdings = [
      holding({ item_uuid: 'arms', location_uuid: WORN }),
      holding({ item_uuid: 'helmet', location_uuid: AWAY_A }),
    ];
    const stay = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: false, deleteGems: false, partsStayAboard: true, aboardIds: new Set([WORN]),
    });
    expect(stay).toMatchObject({ aboardKept: 1, moved: 1 });
    const strip = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: false, deleteGems: false, partsStayAboard: false, aboardIds: new Set([WORN]),
    });
    expect(strip).toMatchObject({ aboardKept: 0, moved: 2 });
  });

  it('splits the wipe by group: materials flag, gems flag', () => {
    const holdings = [
      holding({ material_uuid: 'mat-1', unit: 'scu' }),
      holding({ material_uuid: 'mat-2', unit: 'scu', location_uuid: HOME }),
      holding({ item_uuid: 'gem-item' }),
      holding({ item_uuid: 'crafted-item' }),
    ];
    const reality = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: false,
      ...NO_SHIPS,
    });
    // both material rows die, wherever they sit
    expect(reality.deletedMaterials).toBe(2);
    expect(reality.deletedGems).toBe(0);
    // gem + crafted item both move home
    expect(reality.moved).toBe(2);

    const pessimist = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: true,
      ...NO_SHIPS,
    });
    expect(pessimist.deletedGems).toBe(1);
    expect(pessimist.moved).toBe(1);
  });

  it('gems stored as MATERIAL rows survive the materials wipe (2026-08-14 field bug)', () => {
    // the 40× q880 Feynmaline shape: material_uuid = gem commodity
    const holdings = [
      holding({ material_uuid: 'gem-commodity', unit: 'scu', quality: 880, quantity: 40 }),
      holding({ material_uuid: 'mat-1', unit: 'scu' }),
    ];
    const keep = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: false,
      ...NO_SHIPS,
    });
    expect(keep.deletedMaterials).toBe(1); // mat-1 only
    expect(keep.deletedGems).toBe(0);
    expect(keep.moved).toBe(1); // the Feynmaline goes home instead

    const wipe = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: false,
      deleteGems: true,
      ...NO_SHIPS,
    });
    expect(wipe.deletedGems).toBe(1);
    expect(wipe.deletedMaterials).toBe(0);
    expect(wipe.moved).toBe(1); // mat-1 moves — gems flag never touches it
  });

  it('keeping materials moves them home like anything else', () => {
    const holdings = [holding({ material_uuid: 'mat-1', unit: 'scu' })];
    const plan = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: false,
      deleteGems: false,
      ...NO_SHIPS,
    });
    expect(plan.deletedMaterials).toBe(0);
    expect(plan.moved).toBe(1);
  });

  it('an existing home row absorbs same-key away rows (merged)', () => {
    const holdings = [
      holding({ item_uuid: 'it', quality: 964, location_uuid: HOME }),
      holding({ item_uuid: 'it', quality: 964, location_uuid: AWAY_A }),
      holding({ item_uuid: 'it', quality: 964, location_uuid: AWAY_B }),
    ];
    const plan = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: false,
      ...NO_SHIPS,
    });
    expect(plan).toMatchObject({ merged: 2, moved: 0, staying: 1 });
  });

  it('same key at two away locations, no home row: one promoted, one merged', () => {
    const holdings = [
      holding({ item_uuid: 'it', quality: 964, location_uuid: AWAY_A }),
      holding({ item_uuid: 'it', quality: 964, location_uuid: AWAY_B }),
    ];
    const plan = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: false,
      ...NO_SHIPS,
    });
    expect(plan).toMatchObject({ merged: 1, moved: 1 });
  });

  it('different qualities are different keys — never merged', () => {
    const holdings = [
      holding({ item_uuid: 'it', quality: 964, location_uuid: AWAY_A }),
      holding({ item_uuid: 'it', quality: 936, location_uuid: AWAY_B }),
    ];
    const plan = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: false,
      ...NO_SHIPS,
    });
    expect(plan).toMatchObject({ merged: 0, moved: 2 });
  });

  it('empty stock rolls to an empty plan', () => {
    expect(
      planPatchRoll([], GEMS, HOME, { deleteMaterials: true, deleteGems: true, ...NO_SHIPS }),
    ).toEqual({ deletedMaterials: 0, deletedGems: 0, merged: 0, moved: 0, staying: 0, aboardKept: 0 });
  });
});

describe('planPatchRoll — parts aboard ships (00053)', () => {
  const SHIP = 'ship-1';
  const holdings = () => [
    holding({ item_uuid: 'shield', location_uuid: SHIP, quality: 907 }),
    holding({ item_uuid: 'shield', location_uuid: AWAY_B, quality: 907 }),
    holding({ item_uuid: 'laser', location_uuid: HOME }),
  ];
  const ships = new Set([SHIP]);

  it('stay aboard (4.10 reality): the aboard unit is neither moved nor merged', () => {
    const plan = planPatchRoll(holdings(), GEMS, HOME, {
      deleteMaterials: true, deleteGems: false, partsStayAboard: true, aboardIds: ships,
    });
    expect(plan).toMatchObject({ aboardKept: 1, moved: 1, merged: 0, staying: 1 });
  });

  it('landed at home: the aboard unit travels like any away row', () => {
    const plan = planPatchRoll(holdings(), GEMS, HOME, {
      deleteMaterials: true, deleteGems: false, partsStayAboard: false, aboardIds: ships,
    });
    // two away rows of the same key: one promoted, one merged
    expect(plan).toMatchObject({ aboardKept: 0, moved: 1, merged: 1, staying: 1 });
  });
});
