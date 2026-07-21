import { describe, expect, it } from 'vitest';

import { planCraftConsumption } from '../../src/lib/craftConsumption';
import type { CraftIngredient } from '../../src/lib/craftConsumption';
import type { HoldingRow } from '../../src/types/materials';

const LOC = 'loc-a';
const OTHER_LOC = 'loc-b';
const MAT = 'mat-1';
const MAT2 = 'mat-2';

let nextId = 1;
function holding(over: Partial<HoldingRow>): HoldingRow {
  return {
    id: nextId++,
    user_id: 'u',
    material_uuid: MAT,
    item_uuid: null,
    location_uuid: LOC,
    quality: 700,
    quantity: 10,
    unit: 'scu',
    recorded_build: '',
    updated_at: '',
    ...over,
  };
}

function ing(over: Partial<CraftIngredient>): CraftIngredient {
  return {
    material_uuid: MAT,
    item_uuid: null,
    name: 'Stileron',
    qtyPerUnit: 4,
    quality: 700,
    ...over,
  };
}

describe('planCraftConsumption', () => {
  it('decrements exact-quality stock at the location, no shortfall', () => {
    const h = holding({});
    const plan = planCraftConsumption([h], [ing({})], LOC, 2);
    expect(plan.decrements).toEqual([{ holdingId: h.id, take: 8 }]);
    expect(plan.shortfalls).toEqual([]);
  });

  it('prefers exact-quality rows, spills into unspecified-quality rows', () => {
    const exact = holding({ quantity: 3 });
    const unspec = holding({ quality: null, quantity: 10 });
    const plan = planCraftConsumption([unspec, exact], [ing({})], LOC, 2);
    expect(plan.decrements).toEqual([
      { holdingId: exact.id, take: 3 },
      { holdingId: unspec.id, take: 5 },
    ]);
    expect(plan.shortfalls).toEqual([]);
  });

  it('never touches other-quality or other-location stock', () => {
    const wrongQ = holding({ quality: 950, quantity: 100 });
    const wrongLoc = holding({ location_uuid: OTHER_LOC, quantity: 100 });
    const plan = planCraftConsumption([wrongQ, wrongLoc], [ing({})], LOC, 1);
    expect(plan.decrements).toEqual([]);
    expect(plan.shortfalls).toEqual([{ name: 'Stileron', required: 4, tracked: 0 }]);
  });

  it('tolerates shortfall: consumes what is tracked, reports the gap', () => {
    const h = holding({ quantity: 5 });
    const plan = planCraftConsumption([h], [ing({})], LOC, 3);
    expect(plan.decrements).toEqual([{ holdingId: h.id, take: 5 }]);
    expect(plan.shortfalls).toEqual([{ name: 'Stileron', required: 12, tracked: 5 }]);
  });

  it('two slots sharing one row cannot double-spend it', () => {
    const h = holding({ quantity: 6 });
    const plan = planCraftConsumption(
      [h],
      [ing({ qtyPerUnit: 4 }), ing({ qtyPerUnit: 4, name: 'Stileron (slot 2)' })],
      LOC,
      1,
    );
    expect(plan.decrements).toEqual([{ holdingId: h.id, take: 6 }]);
    expect(plan.shortfalls).toEqual([
      { name: 'Stileron (slot 2)', required: 4, tracked: 2 },
    ]);
  });

  it('consumes item-kind ingredients from item holdings the same way', () => {
    const gem = holding({ material_uuid: null, item_uuid: 'item-9', quality: 965, unit: 'count' });
    const plan = planCraftConsumption(
      [gem],
      [ing({ material_uuid: null, item_uuid: 'item-9', name: 'Feynmalime', quality: 965, qtyPerUnit: 1 })],
      LOC,
      2,
    );
    expect(plan.decrements).toEqual([{ holdingId: gem.id, take: 2 }]);
    expect(plan.shortfalls).toEqual([]);
  });

  it('multiple distinct ingredients plan independently', () => {
    const a = holding({});
    const b = holding({ material_uuid: MAT2, quantity: 1 });
    const plan = planCraftConsumption(
      [a, b],
      [ing({}), ing({ material_uuid: MAT2, name: 'Deltrium', qtyPerUnit: 2 })],
      LOC,
      1,
    );
    expect(plan.decrements).toEqual([
      { holdingId: a.id, take: 4 },
      { holdingId: b.id, take: 1 },
    ]);
    expect(plan.shortfalls).toEqual([{ name: 'Deltrium', required: 2, tracked: 1 }]);
  });
});
