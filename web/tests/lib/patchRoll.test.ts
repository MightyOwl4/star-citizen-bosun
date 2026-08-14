import { describe, expect, it } from 'vitest';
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
    });
    // both material rows die, wherever they sit
    expect(reality.deletedMaterials).toBe(2);
    expect(reality.deletedGems).toBe(0);
    // gem + crafted item both move home
    expect(reality.moved).toBe(2);

    const pessimist = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: true,
      deleteGems: true,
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
    });
    expect(keep.deletedMaterials).toBe(1); // mat-1 only
    expect(keep.deletedGems).toBe(0);
    expect(keep.moved).toBe(1); // the Feynmaline goes home instead

    const wipe = planPatchRoll(holdings, GEMS, HOME, {
      deleteMaterials: false,
      deleteGems: true,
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
    });
    expect(plan).toMatchObject({ merged: 0, moved: 2 });
  });

  it('empty stock rolls to an empty plan', () => {
    expect(
      planPatchRoll([], GEMS, HOME, { deleteMaterials: true, deleteGems: true }),
    ).toEqual({ deletedMaterials: 0, deletedGems: 0, merged: 0, moved: 0, staying: 0 });
  });
});
