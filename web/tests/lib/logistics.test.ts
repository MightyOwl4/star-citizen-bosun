import {
  cargoFromPicks,
  cargoFromYields,
  pickValid,
  planHoldingDecrements,
} from '@/lib/logistics';
import type { HoldingRow, RefineryYieldRow } from '@/types/materials';

const MAT = 'aaaaaaaa-0000-4000-8000-000000000001';
const ITEM = 'bbbbbbbb-0000-4000-8000-000000000001';

function holding(partial: Partial<HoldingRow>): HoldingRow {
  return {
    id: 1, user_id: 'u', material_uuid: MAT, item_uuid: null,
    location_uuid: 'loc', quality: 681, quantity: 5, unit: 'scu',
    recorded_build: '4.9.0', updated_at: '',
    ...partial,
  };
}

describe('pickValid', () => {
  it('accepts 0 < take ≤ held, rejects outside', () => {
    const h = holding({ quantity: 5 });
    expect(pickValid({ holding: h, take: 5 })).toBe(true);
    expect(pickValid({ holding: h, take: 0.01 })).toBe(true);
    expect(pickValid({ holding: h, take: 0 })).toBe(false);
    expect(pickValid({ holding: h, take: -1 })).toBe(false);
    expect(pickValid({ holding: h, take: 5.01 })).toBe(false);
    expect(pickValid({ holding: h, take: Number('abc') })).toBe(false);
  });
});

describe('cargoFromPicks', () => {
  it('copies the holding identity and takes the picked quantity', () => {
    const cargo = cargoFromPicks([
      { holding: holding({ quantity: 5 }), take: 1.239 },
      { holding: holding({ id: 2, material_uuid: null, item_uuid: ITEM, unit: 'count', quality: null }), take: 3 },
    ]);
    expect(cargo).toEqual([
      { material_uuid: MAT, item_uuid: null, quality: 681, quantity: 1.239, unit: 'scu', recorded_build: '4.9.0' },
      { material_uuid: null, item_uuid: ITEM, quality: null, quantity: 3, unit: 'count', recorded_build: '4.9.0' },
    ]);
  });
});

describe('planHoldingDecrements', () => {
  it('shrinks on partial take, deletes (null) on full take', () => {
    const plan = planHoldingDecrements([
      { holding: holding({ id: 1, quantity: 5 }), take: 2 },
      { holding: holding({ id: 2, quantity: 5 }), take: 5 },
      // float dust must not leave a phantom 0.00-quantity row behind
      { holding: holding({ id: 3, quantity: 0.3 }), take: 0.3 },
    ]);
    expect(plan).toEqual([
      { id: 1, quantity: 3 },
      { id: 2, quantity: null },
      { id: 3, quantity: null },
    ]);
  });
});

describe('cargoFromYields', () => {
  it('converts cSCU to SCU and stamps the build', () => {
    const yields: RefineryYieldRow[] = [
      { order_id: 1, material_uuid: MAT, quality: 681, yield_cscu: 76, done_cscu: 76, position: 0 },
      { order_id: 1, material_uuid: MAT, quality: 330, yield_cscu: 1124, done_cscu: null, position: 1 },
    ];
    expect(cargoFromYields(yields, '4.9.0')).toEqual([
      { material_uuid: MAT, item_uuid: null, quality: 681, quantity: 0.76, unit: 'scu', recorded_build: '4.9.0' },
      { material_uuid: MAT, item_uuid: null, quality: 330, quantity: 11.24, unit: 'scu', recorded_build: '4.9.0' },
    ]);
  });
});


it('display-rounded takes validate against raw stored floats', () => {
  const h = holding({ quantity: 3.6399999999999997 });
  expect(pickValid({ holding: h, take: 3.64 })).toBe(true);
  expect(pickValid({ holding: h, take: 3.65 })).toBe(false);
});


it('display-rounded takes validate against raw stored floats', () => {
  const h = holding({ quantity: 3.6399999999999997 });
  expect(pickValid({ holding: h, take: 3.64 })).toBe(true);
  expect(pickValid({ holding: h, take: 3.65 })).toBe(false);
});

describe('amending a transit (069)', () => {
  it('unload: everything goes as null, a whole line sends its exact amount and no boxes, part of a line may go by box', async () => {
    const { unloadPayload, unloadValid } = await import('@/lib/logistics');
    expect(unloadPayload(7, 'stop', null)).toEqual({ p_transit_id: 7, p_location: 'stop', p_lines: null });
    expect(
      unloadPayload(7, 'stop', [
        // display-rounded "all of it": no crumb stays aboard, and the boxes need no naming
        { cargoId: 1, aboard: 3.6399, take: 3.64, boxes: [{ capacity: 4, fill: 3.64, count: 1 }] },
        { cargoId: 2, aboard: 10, take: 4, boxes: [{ capacity: 4, fill: 4, count: 1 }] },
        { cargoId: 3, aboard: 5, take: 1.2345 },
      ]).p_lines,
    ).toEqual([
      { cargo_id: 1, quantity: 3.6399 },
      { cargo_id: 2, quantity: 4, boxes: [{ capacity: 4, fill: 4, count: 1 }] },
      { cargo_id: 3, quantity: 1.235 },
    ]);
    expect(unloadValid({ cargoId: 1, aboard: 2, take: 2.004 })).toBe(true);
    expect(unloadValid({ cargoId: 1, aboard: 2, take: 2.1 })).toBe(false);
    expect(unloadValid({ cargoId: 1, aboard: 2, take: 0 })).toBe(false);
  });

  it('load more: the picks of the new-transit dialog, for a transit that exists', async () => {
    const { loadPayload } = await import('@/lib/logistics');
    expect(
      loadPayload(7, [
        { holding: { id: 11 } as never, take: 1.25 },
        { holding: { id: 12 } as never, take: 2, boxes: [{ capacity: 2, fill: 2, count: 1 }] },
      ]),
    ).toEqual({
      p_transit_id: 7,
      p_cargo: [
        { holding_id: 11, quantity: 1.25 },
        { holding_id: 12, quantity: 2, boxes: [{ capacity: 2, fill: 2, count: 1 }] },
      ],
    });
  });
});
