import { describe, expect, it } from 'vitest';

import {
  allocateWishlist,
  type AllocEntry,
  type AllocSlot,
  type StockRow,
} from '../../src/lib/wishlistAllocation';
import { reservedByHolding } from '../../src/lib/wishlistResolve';

const IRON = 'mat-iron';
const TIN = 'mat-tin';

let id = 1;
const row = (subjectUuid: string, quality: number, quantity: number): StockRow => ({
  id: id++,
  subjectUuid,
  quality,
  quantity,
});

const slot = (over: Partial<AllocSlot>): AllocSlot => ({
  ordinal: 0,
  subjectUuid: IRON,
  name: 'Iron',
  qtyPerUnit: 1,
  unit: 'scu',
  min: 907,
  max: 907,
  stops: [747, 907, 1000],
  offset: 0,
  ...over,
});

describe('reservedByHolding', () => {
  it('sums reservations per holding row across entries and slots', () => {
    const iron = row(IRON, 907, 3);
    const tin = row(TIN, 800, 1);
    const entries: AllocEntry[] = [
      { id: 1, tier: 0, position: 0, count: 1, slots: [slot({})] },
      {
        id: 2, tier: 1, position: 0, count: 1,
        slots: [
          slot({ subjectUuid: TIN, name: 'Tin', min: 800, max: 800, stops: [800] }),
          slot({ ordinal: 1 }),
        ],
      },
    ];
    const reserved = reservedByHolding(allocateWishlist(entries, [iron, tin]));
    // iron: 1 SCU for entry 1 + 1 SCU for entry 2's second slot
    expect(reserved.get(iron.id)).toBe(2);
    expect(reserved.get(tin.id)).toBe(1);
  });
});
