import type { HoldingRow } from '@/types/materials';
import { pledgeClaims, sumClaims, type OpenPledge } from '@/lib/orgPledges';

const IRON = '11111111-1111-4111-8111-111111111111';
const GEM_ITEM = '33333333-3333-4333-8333-333333333333';
const noBridge = new Map<string, string>();

const holding = (id: number, partial: Partial<HoldingRow>): HoldingRow =>
  ({
    id,
    user_id: 'u',
    material_uuid: IRON,
    item_uuid: null,
    location_uuid: 'loc',
    quality: 681,
    quantity: 5,
    unit: 'scu',
    recorded_build: '4.10',
    created_at: '',
    updated_at: '',
    ...partial,
  }) as HoldingRow;

const pledge = (id: number, partial: Partial<OpenPledge> = {}): OpenPledge => ({
  id,
  subject_uuid: IRON,
  quality: 681,
  quantity: 2,
  unit: 'scu',
  ...partial,
});

describe('pledgeClaims', () => {
  it('claims exact subject + quality + unit only', () => {
    const claims = pledgeClaims(
      [pledge(1)],
      [
        holding(1, { quality: 330 }), // wrong quality — untouched
        holding(2, {}), // matches
      ],
      new Map(),
      noBridge,
    );
    expect(claims).toEqual(new Map([[2, 2]]));
  });

  it('respects wishlist reservations and spills to the next holding', () => {
    const claims = pledgeClaims(
      [pledge(1, { quantity: 3 })],
      [holding(1, { quantity: 2 }), holding(2, { quantity: 5 })],
      new Map([[1, 1.5]]), // wishlist locked 1.5 of the first row
      noBridge,
    );
    // 0.5 free on row 1, the remaining 2.5 from row 2
    expect(claims).toEqual(new Map([[1, 0.5], [2, 2.5]]));
  });

  it('a short-backed pledge claims what exists and no more', () => {
    const claims = pledgeClaims([pledge(1, { quantity: 9 })], [holding(1, { quantity: 2 })], new Map(), noBridge);
    expect(claims).toEqual(new Map([[1, 2]]));
  });

  it('3-decimal pledges survive exactly (0.682)', () => {
    const claims = pledgeClaims(
      [pledge(1, { quantity: '0.682' })],
      [holding(1, {})],
      new Map(),
      noBridge,
    );
    expect(claims).toEqual(new Map([[1, 0.682]]));
  });

  it("counting semantics ride the catalog: a 'count' gem pledge claims material rows the schema stamps 'scu'", () => {
    const bridge = new Map([[GEM_ITEM, IRON]]);
    const claims = pledgeClaims(
      // the org need names the gem ITEM and counts pieces…
      [pledge(1, { subject_uuid: GEM_ITEM, unit: 'count', quantity: 3 })],
      // …the hangar holds the gem MATERIAL, unit-stamped 'scu' by 00006
      [holding(1, { quantity: 5 })],
      new Map(),
      bridge,
    );
    expect(claims).toEqual(new Map([[1, 3]]));
  });

  it('the commodity bridge matches a gem-item holding to a material pledge', () => {
    const bridge = new Map([[GEM_ITEM, IRON]]);
    const claims = pledgeClaims(
      [pledge(1, { quantity: 1 })],
      [holding(1, { material_uuid: null, item_uuid: GEM_ITEM })],
      new Map(),
      bridge,
    );
    expect(claims).toEqual(new Map([[1, 1]]));
  });
});

describe('sumClaims', () => {
  it('sums per holding without dust', () => {
    expect(
      sumClaims(new Map([[1, 0.1], [2, 1]]), new Map([[1, 0.2]])),
    ).toEqual(new Map([[1, 0.3], [2, 1]]));
  });
});
