import { describe, expect, it } from 'vitest';

import type { SetStanding, StashSet } from '../../src/lib/stashSets';
import { wantedLineKey } from '../../src/lib/uex';
import {
  craftableOf,
  qualityWindow,
  shortfallText,
  uexWishReport,
  type UexWish,
} from '../../src/lib/uexWishes';
import { allocateWishlist, type AllocEntry, type AllocSlot, type StockRow } from '../../src/lib/wishlistAllocation';

const IRON = 'mat-iron';
const TIN = 'mat-tin';
const POD = 'item-pod';

let stockId = 1;
const row = (subjectUuid: string, quality: number, quantity: number): StockRow => ({
  id: stockId++, subjectUuid, quality, quantity,
});
const slot = (over: Partial<AllocSlot>): AllocSlot => ({
  ordinal: 0, subjectUuid: IRON, name: 'Iron', qtyPerUnit: 1, unit: 'scu',
  min: 874, max: 874, stops: [747, 874, 1000], offset: 0, ...over,
});
const entry = (over: Partial<AllocEntry>): AllocEntry => ({
  id: 1, tier: 1, position: 0, count: 4, slots: [slot({})], ...over,
});

/** wishes in, allocated together like the page does */
function wishesOf(
  defs: Array<{ entry: AllocEntry; item: string; over?: Partial<UexWish> }>,
  stock: StockRow[],
): UexWish[] {
  const allocs = new Map(allocateWishlist(defs.map((d) => d.entry), stock).map((a) => [a.entryId, a]));
  return defs.map((d) => ({
    entryId: d.entry.id,
    itemUuid: d.item,
    itemName: d.item,
    setGroup: null,
    setName: '',
    uex: true,
    minStock: null,
    owned: true,
    window: qualityWindow(d.entry.slots),
    open: { entry: d.entry, alloc: allocs.get(d.entry.id)! },
    ...d.over,
  }));
}

const NO_STASH = { stock: [], standings: [] };

describe('craftableOf — whole items the reservation covers', () => {
  it('counts whole items by the scarcest slot, never past the wish', () => {
    const e = entry({ slots: [slot({ qtyPerUnit: 0.7 }), slot({ ordinal: 1, subjectUuid: TIN, qtyPerUnit: 2, unit: 'count', min: 500, max: 500 })] });
    // iron covers 3 (2.2 / 0.7), tin covers 2 (5 / 2): two items
    const [a] = allocateWishlist([e], [row(IRON, 874, 2.2), row(TIN, 500, 5)]);
    expect(craftableOf(e, a)).toEqual({ units: 2, quality: 687 }); // (874 + 500) / 2
    // plenty of both: the wish's remaining count is the cap
    const [b] = allocateWishlist([e], [row(IRON, 874, 50), row(TIN, 500, 50)]);
    expect(craftableOf(e, b).units).toBe(4);
    expect(craftableOf(e, b, 1).units).toBe(1);
  });

  it('nothing covered is nothing craftable, with no quality to name', () => {
    const e = entry({});
    const [a] = allocateWishlist([e], [row(IRON, 874, 0.9)]);
    expect(craftableOf(e, a)).toEqual({ units: 0, quality: null });
  });

  it('a range blends best-first over what the items take', () => {
    const e = entry({ count: 2, slots: [slot({ min: 874, max: 1000 })] });
    // 1 @ q1000 + 3 @ q874 held; two items take 1 + 1 → q937
    const [a] = allocateWishlist([e], [row(IRON, 1000, 1), row(IRON, 874, 3)]);
    expect(craftableOf(e, a)).toEqual({ units: 2, quality: 937 });
  });
});

describe('uexWishReport — single wishes', () => {
  it('craftable items stand on the line of the craft quality', () => {
    const w = wishesOf([{ entry: entry({}), item: POD }], [row(IRON, 874, 2.5)]);
    const r = uexWishReport(w, NO_STASH);
    expect(r.extra.get(wantedLineKey(POD, 874, 'count'))).toBe(2);
    expect(r.lines).toEqual([{ subjectUuid: POD, quality: 874, unit: 'count', units: 2 }]);
    expect(r.byEntry.get(1)).toMatchObject({ craftable: 2, quality: 874, stock: 0, short: 0 });
  });

  it('the switch off, or a blueprint not owned, adds nothing', () => {
    const stock = () => [row(IRON, 874, 5)];
    const off = uexWishReport(wishesOf([{ entry: entry({}), item: POD, over: { uex: false } }], stock()), NO_STASH);
    expect(off.extra.size).toBe(0);
    expect(off.byEntry.size).toBe(0);
    const notOwned = uexWishReport(wishesOf([{ entry: entry({}), item: POD, over: { owned: false } }], stock()), NO_STASH);
    expect(notOwned.extra.size).toBe(0);
    expect(notOwned.byEntry.get(1)!.craftable).toBe(0);
  });

  it('two wishes never count one pile twice — the allocation decides', () => {
    const first = entry({ id: 1, position: 0, count: 2 });
    const second = entry({ id: 2, position: 1, count: 2 });
    const w = wishesOf([{ entry: first, item: POD }, { entry: second, item: POD }], [row(IRON, 874, 3)]);
    const r = uexWishReport(w, NO_STASH);
    expect(r.byEntry.get(1)!.craftable).toBe(2);
    expect(r.byEntry.get(2)!.craftable).toBe(1);
    // both stand on the same line: the listing gets the sum
    expect(r.extra.get(wantedLineKey(POD, 874, 'count'))).toBe(3);
    expect(r.lines).toHaveLength(1);
  });

  it('the minimum counts finished Stash units at the quality the wish crafts', () => {
    const w = wishesOf([{ entry: entry({}), item: POD, over: { minStock: 3 } }], [row(IRON, 874, 9)]);
    const stash = {
      stock: [
        { subjectUuid: POD, quality: 874, quantity: 1 },
        { subjectUuid: POD, quality: 500, quantity: 7 }, // loot of another quality: not this wish's stock
        { subjectUuid: 'item-other', quality: 874, quantity: 9 },
      ],
      standings: [],
    };
    const r = uexWishReport(w, stash);
    expect(r.byEntry.get(1)).toMatchObject({ stock: 1, minStock: 3, short: 2 });
    expect(r.shortfalls).toEqual([{ key: 'e1', name: POD, set: false, need: 2 }]);
    // enough in stock: no notice
    stash.stock[0].quantity = 3;
    expect(uexWishReport(w, stash).shortfalls).toEqual([]);
  });

  it('a range preset counts any quality it can produce; nothing craftable, nothing to remind of', () => {
    const ranged = entry({ slots: [slot({ min: 874, max: 1000 })] });
    const [w] = wishesOf([{ entry: ranged, item: POD, over: { minStock: 2 } }], []);
    const fulfilled: UexWish = { ...w, open: null };
    const r = uexWishReport([fulfilled], {
      stock: [
        { subjectUuid: POD, quality: 940, quantity: 1 },
        { subjectUuid: POD, quality: 800, quantity: 5 },
      ],
      standings: [],
    });
    expect(r.byEntry.get(1)).toMatchObject({ craftable: 0, stock: 1, short: 0 });
    expect(r.shortfalls).toEqual([]);
  });

  it('the reminder asks for no more than can be crafted', () => {
    // 3 under the minimum, materials for one
    const w = wishesOf([{ entry: entry({}), item: POD, over: { minStock: 3 } }], [row(IRON, 874, 1.5)]);
    const r = uexWishReport(w, NO_STASH);
    expect(r.byEntry.get(1)).toMatchObject({ craftable: 1, stock: 0, short: 1 });
    expect(r.shortfalls).toEqual([{ key: 'e1', name: POD, set: false, need: 1 }]);
  });
});

describe('uexWishReport — sets', () => {
  const HELM = 'item-helm';
  const CORE = 'item-core';
  const suit: StashSet = { id: 'set-1', name: 'Defiance suit', pieces: [{ itemUuid: HELM, quality: 874 }, { itemUuid: CORE, quality: 874 }] };
  const standing = (complete: number): SetStanding => ({ set: suit, quality: 874, complete, places: [] });
  const pieces = (stock: StockRow[], over: Partial<UexWish> = {}) =>
    wishesOf(
      [
        { entry: entry({ id: 1, count: 3 }), item: HELM, over: { setGroup: 'g', setName: 'Heavy armor', ...over } },
        { entry: entry({ id: 2, position: 1, count: 3, slots: [slot({ subjectUuid: TIN, qtyPerUnit: 2 })] }), item: CORE, over: { setGroup: 'g', setName: 'Heavy armor', ...over } },
      ],
      stock,
    );

  it('craftable is complete sets, added to the Stash set that lists the pieces', () => {
    // helmets: 3 craftable; cores: 2 (4.5 / 2) → two sets
    const r = uexWishReport(pieces([row(IRON, 874, 3), row(TIN, 874, 4.5)]), { stock: [], standings: [standing(0)] });
    expect(r.bySet.get('g')).toMatchObject({ craftable: 2, quality: 874, stashSet: 'Defiance suit' });
    expect(r.extra.get(wantedLineKey('set-1', 874, 'count'))).toBe(2);
    // the pieces' own lines get nothing from a set wish
    expect(r.extra.has(wantedLineKey(HELM, 874, 'count'))).toBe(false);
    expect(r.lines).toEqual([{ subjectUuid: 'set-1', quality: 874, unit: 'count', units: 2, set: true }]);
    expect(r.byEntry.get(1)).toBe(r.bySet.get('g'));
  });

  it('no Stash set for the pieces yet: counted, fed nowhere', () => {
    const r = uexWishReport(pieces([row(IRON, 874, 3), row(TIN, 874, 6)]), NO_STASH);
    expect(r.bySet.get('g')).toMatchObject({ craftable: 3, stashSet: null });
    expect(r.extra.size).toBe(0);
  });

  it('the minimum counts complete Stash sets, one notice line per set', () => {
    const r = uexWishReport(pieces([row(IRON, 874, 3), row(TIN, 874, 6)], { minStock: 2 }), { stock: [], standings: [standing(1)] });
    expect(r.bySet.get('g')).toMatchObject({ stock: 1, short: 1 });
    expect(r.shortfalls).toEqual([{ key: 'sg', name: 'Heavy armor', set: true, need: 1 }]);
    expect(shortfallText([...r.shortfalls, { key: 'e9', name: 'Argo Ore Pod', set: false, need: 2 }])).toBe(
      '1 × Heavy armor (set), 2 × Argo Ore Pod',
    );
  });
});
