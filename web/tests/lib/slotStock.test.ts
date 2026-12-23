import { describe, expect, it } from 'vitest';
import { itemsCovered, stockByQuality, stockNote } from '@/lib/slotStock';

const IRON = 'iron';
const GEM_ITEM = 'gem-item';
const GEM_COMMODITY = 'gem-commodity';
const row = (id: number, partial: Record<string, unknown>) => ({
  id,
  material_uuid: IRON as string | null,
  item_uuid: null as string | null,
  quality: 874 as number | null,
  quantity: 1 as number | string,
  ...partial,
});

describe('stockByQuality', () => {
  it('adds up rows of the exact quality across places, and never a neighbouring quality', () => {
    const got = stockByQuality(
      [row(1, { quantity: 1.28 }), row(2, { quantity: '0.5' }), row(3, { quality: 873, quantity: 9 })],
      new Map(),
      new Set([IRON]),
    );
    expect(got.get(874)).toEqual({ held: 1.78, free: 1.78 });
    expect(got.get(873)).toEqual({ held: 9, free: 9 });
    expect(got.has(875)).toBe(false);
  });

  it('takes the claims out of free, never below zero, and leaves held alone', () => {
    const got = stockByQuality(
      [row(1, { quantity: 2 }), row(2, { quantity: 1 })],
      new Map([[1, 1.36], [2, 5]]),
      new Set([IRON]),
    );
    expect(got.get(874)).toEqual({ held: 3, free: 0.64 });
  });

  it('counts a gem in both of its shapes, and ignores other materials and rows without a quality', () => {
    const got = stockByQuality(
      [
        row(1, { material_uuid: null, item_uuid: GEM_ITEM, quality: 880, quantity: 3 }),
        row(2, { material_uuid: GEM_COMMODITY, quality: 880, quantity: 2 }),
        row(3, { material_uuid: 'copper', quality: 880, quantity: 7 }),
        row(4, { material_uuid: GEM_COMMODITY, quality: null, quantity: 4 }),
      ],
      new Map(),
      new Set([GEM_ITEM, GEM_COMMODITY]),
    );
    expect([...got.entries()]).toEqual([[880, { held: 5, free: 5 }]]);
  });

  it('answers nothing for a slot with no subject', () => {
    expect(stockByQuality([row(1, {})], new Map(), new Set()).size).toBe(0);
  });
});

describe('itemsCovered', () => {
  it('counts whole items and forgives a float that falls a hair short', () => {
    expect(itemsCovered(0.64, 0.64)).toBe(1);
    expect(itemsCovered(0.3, 0.1)).toBe(3);
    expect(itemsCovered(0.63, 0.64)).toBe(0);
    expect(itemsCovered(5, 0)).toBe(0);
  });
});

describe('stockNote', () => {
  it('says both figures and how many items each covers when part is reserved', () => {
    expect(stockNote({ held: 2.1, free: 0.64 }, 0.64, 'scu')).toBe(
      'Held: 2.1 SCU, enough for 3 items. Free: 0.64 SCU, enough for 1 item — 1.46 SCU is reserved by your wishlist or a pledge. Counts this slot only.',
    );
  });

  it('says so when all of it is free, and counts pieces as units', () => {
    expect(stockNote({ held: 6, free: 6 }, 4, 'count')).toBe(
      'Held: 6 units, enough for 1 item. All of it is free. Counts this slot only.',
    );
  });
});
