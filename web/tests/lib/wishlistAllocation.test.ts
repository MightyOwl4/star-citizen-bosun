import { describe, expect, it } from 'vitest';

import {
  allocateWishlist,
  bestFulfillableQuality,
  clickStops,
  craftAtLocation,
  dynamicStep,
  makeStockPool,
  maxCraftable,
  planCraftBatch,
  slotSteps,
  uniqueItemByCommodity,
  type AllocEntry,
  type AllocSlot,
  type StockRow,
} from '../../src/lib/wishlistAllocation';

const IRON = 'mat-iron';
const HADANITE = 'mat-hadanite';
const TIN = 'mat-tin';

let stockId = 1;
const row = (subjectUuid: string, quality: number | null, quantity: number): StockRow => ({
  id: stockId++,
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

const entry = (over: Partial<AllocEntry>): AllocEntry => ({
  id: 1,
  tier: 0,
  position: 0,
  count: 1,
  slots: [slot({})],
  ...over,
});

describe('slotSteps — the chevron ladder', () => {
  it('walks stops ascending: covered, partial-with-remainder, empty', () => {
    // iron 907–1000 needing 1.01: 1 SCU q907 + 0.01 q1000 in stock
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 1.01 });
    const stock = [row(IRON, 907, 1), row(IRON, 1000, 0.01)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    const steps = slotSteps(def, a.slots[0]);
    expect(steps.map((s) => s.quality)).toEqual([907, 1000]);
    // at q907 everything reserved counts — the stop is covered
    expect(steps[0]).toMatchObject({ usable: 1.01, missing: 0 });
    // at q1000 only the 0.01 counts; the rest must be bought AT q1000
    expect(steps[1]).toMatchObject({ usable: 0.01, missing: 1 });
  });

  it('precise slots have a single trivial step', () => {
    const def = slot({});
    const stock = [row(IRON, 907, 2)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(slotSteps(def, a.slots[0])).toEqual([
      { quality: 907, usable: 1, missing: 0, anchored: true, reservedAt: 1 },
    ]);
  });

  it('percents decompose the mix: reservedAt slices per bracket (the Feyn case)', () => {
    // ×58 needed at 874–1000; 20 q1000 + 21 q965 + 40 q880 held →
    // reserve 20@1000 + 21@965 + 17@880 (off-stop, inside the range)
    const def = slot({ subjectUuid: 'item-feyn', name: 'Feynmaline', unit: 'count', qtyPerUnit: 58, min: 874, max: 1000, stops: [874, 965, 1000] });
    const stock = [row('item-feyn', 880, 40), row('item-feyn', 965, 21), row('item-feyn', 1000, 20)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(a.slots[0].missing).toBe(0);
    expect(slotSteps(def, a.slots[0])).toEqual([
      // the q880 sits in 874's bracket without anchoring the stop
      { quality: 874, usable: 58, missing: 0, anchored: false, reservedAt: 17 },
      { quality: 965, usable: 41, missing: 17, anchored: true, reservedAt: 21 },
      { quality: 1000, usable: 20, missing: 38, anchored: true, reservedAt: 20 },
    ]);
    expect(dynamicStep(def, a.slots[0])).toEqual({
      quality: 952, // (20000 + 20265 + 17·880) / 58 = 952.2
      mix: [{ quality: 1000, qty: 20 }, { quality: 965, qty: 21 }, { quality: 880, qty: 17 }],
      coverage: 1,
    });
  });

  it('a ✓ needs stock exactly AT the stop; jumped-over stops are unanchored', () => {
    const def = slot({ min: 747, max: 907, stops: [747, 874, 907] });
    // all stock q890 (off-ladder): 747 and 874 are covered by the jump,
    // anchored nowhere
    const [a] = allocateWishlist([entry({ slots: [def] })], [row(IRON, 890, 1)]);
    expect(slotSteps(def, a.slots[0]).map((s) => [s.quality, s.missing <= 0, s.anchored]))
      .toEqual([[747, true, false], [874, true, false], [907, false, false]]);
    // stock exactly at q874 anchors its own stop only
    const [b] = allocateWishlist([entry({ slots: [def] })], [row(IRON, 874, 1)]);
    expect(slotSteps(def, b.slots[0]).map((s) => [s.quality, s.missing <= 0, s.anchored]))
      .toEqual([[747, true, false], [874, true, true], [907, false, false]]);
  });
});

describe('dynamicStep — the fabricator-mix Σ chevron', () => {
  it('a full mixed reservation blends best-first (the q977 FR-76 craft)', () => {
    // ×58 needed; 20 q1000 + 41 q965 held → reserve 20@1000 + 38@965
    const def = slot({ subjectUuid: 'item-feyn', name: 'Feynmaline', unit: 'count', qtyPerUnit: 58, min: 965, max: 1000, stops: [965, 1000] });
    const stock = [row('item-feyn', 965, 41), row('item-feyn', 1000, 20)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(dynamicStep(def, a.slots[0])).toEqual({
      quality: 977, // (20·1000 + 38·965) / 58 = 977.07
      mix: [{ quality: 1000, qty: 20 }, { quality: 965, qty: 38 }],
      coverage: 1,
    });
  });

  it('a partial mix reports the blend of the pile and its coverage', () => {
    // 1 SCU needed, 0.5 q896 + 0.25 q975 held → Σq922 at 75%
    const def = slot({ min: 896, max: 975, stops: [896, 916, 975] });
    const stock = [row(IRON, 896, 0.5), row(IRON, 975, 0.25)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(dynamicStep(def, a.slots[0])).toEqual({
      quality: 922, // (0.25·975 + 0.5·896) / 0.75 = 922.33
      mix: [{ quality: 975, qty: 0.25 }, { quality: 896, qty: 0.5 }],
      coverage: 0.75,
    });
  });

  it('a single-quality pile ON a stop is that stop’s business — no Σ', () => {
    const def = slot({ min: 874, max: 907, stops: [874, 907] });
    const [a] = allocateWishlist([entry({ slots: [def] })], [row(IRON, 874, 2)]);
    expect(dynamicStep(def, a.slots[0])).toBeNull();
  });

  it('a single-quality pile OFF the ladder still earns its Σ', () => {
    const def = slot({ min: 874, max: 907, stops: [874, 907] });
    const [a] = allocateWishlist([entry({ slots: [def] })], [row(IRON, 890, 1)]);
    expect(dynamicStep(def, a.slots[0])).toEqual({
      quality: 890,
      mix: [{ quality: 890, qty: 1 }],
      coverage: 1,
    });
  });

  it('a full reservation reads coverage 1 despite float crumbs', () => {
    // 0.58 + 0.1 = 0.6799999… in floats; the field bug showed an amber
    // Σ wearing "100%" (Stileron 0.68 SCU, 2026-08-07)
    const def = slot({ min: 874, max: 1000, qtyPerUnit: 0.68, stops: [874, 972, 1000] });
    const stock = [row(IRON, 947, 0.58), row(IRON, 874, 0.1)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    const d = dynamicStep(def, a.slots[0])!;
    expect(d.coverage).toBe(1);
    expect(d.quality).toBe(936); // (0.58·947 + 0.1·874) / 0.68
  });

  it('nothing reserved → nothing to average', () => {
    const def = slot({ min: 874, max: 907, stops: [874, 907] });
    const [a] = allocateWishlist([entry({ slots: [def] })], []);
    expect(dynamicStep(def, a.slots[0])).toBeNull();
  });
});

describe('allocateWishlist — precise claims', () => {
  it('consumes the exact quality only', () => {
    const stock = [row(IRON, 907, 0.5), row(IRON, 1000, 5)];
    const [a] = allocateWishlist([entry({})], stock);
    expect(a.slots[0].reservedTotal).toBe(0.5);
    expect(a.slots[0].missing).toBe(0.5);
    // the q1000 stash is never silently substituted
    expect(a.slots[0].reserved.map((r) => r.quality)).toEqual([907]);
    expect(a.slots[0].blendedQuality).toBe(907);
    expect(a.clicks).toBeNull();
  });

  it('null-quality stock counts at the target, after specified stock', () => {
    const stock = [row(IRON, null, 1), row(IRON, 907, 0.6)];
    const [a] = allocateWishlist([entry({})], stock);
    expect(a.slots[0].missing).toBe(0);
    expect(a.slots[0].reserved[0].quality).toBe(907); // specified first
    expect(a.slots[0].reserved[1]).toMatchObject({ quality: 907, qty: 0.4 });
  });
});

describe('allocateWishlist — range claims', () => {
  it('fills best-first and blends the real mix (the 907–1000 iron example)', () => {
    const stock = [row(IRON, 907, 1), row(IRON, 1000, 0.01)];
    const [a] = allocateWishlist(
      [entry({ slots: [slot({ min: 907, max: 1000 })] })],
      stock,
    );
    const s = a.slots[0];
    // q1000 reserved first, q907 fills the rest
    expect(s.reserved[0]).toMatchObject({ quality: 1000, qty: 0.01 });
    expect(s.reserved[1]).toMatchObject({ quality: 907, qty: 0.99 });
    expect(s.missing).toBe(0);
    // (0.01·1000 + 0.99·907) / 1 = 907.93, and the fabricator rounds
    // a slot's average DOWN
    expect(s.blendedQuality).toBe(907);
  });

  it('the range min is a real filter: below-range stock is never counted', () => {
    // user call 2026-12-24 (prod: q718 Taranite "stocked" a 925–1000
    // wish) — null-quality loot still never pushes toward a range
    const stock = [row(IRON, 747, 10), row(IRON, null, 10), row(IRON, 907, 0.4)];
    const [a] = allocateWishlist(
      [entry({ slots: [slot({ min: 907, max: 1000 })] })],
      stock,
    );
    const s = a.slots[0];
    expect(s.reserved).toEqual([
      { holdingId: expect.any(Number), quality: 907, qty: 0.4 },
    ]);
    expect(s.missing).toBe(0.6);
    // with only below-range stock the wish holds nothing at all
    const def = slot({ min: 925, max: 1000, stops: [853, 925, 1000] });
    const low = [row(IRON, 718, 5)];
    const [b] = allocateWishlist([entry({ slots: [def] })], low);
    expect(b.slots[0].reserved).toEqual([]);
    expect(b.slots[0].missing).toBe(1);
    expect(dynamicStep(def, b.slots[0])).toBeNull();
    expect(maxCraftable(entry({ slots: [def] }), low)).toBe(0);
    // an explicit craft pick (036) is still the operator's to make
    expect(maxCraftable(entry({ slots: [def] }), low, new Map([[0, 718]]))).toBe(1);
  });

  it('never reaches above the range max: a q970 Iron is not a 710–874 wish to lock', () => {
    // prod, 2026-11-21: a Helix wish ranged Iron 710–874 locked the one
    // q970 Iron (a flex) and showed a q970 chevron outside its ladder
    const def = slot({ min: 710, max: 874, qtyPerUnit: 0.64, stops: [710, 874, 970, 1000] });
    const flex = row(IRON, 970, 1);
    const stock = [flex, row(IRON, 874, 0.3), row(IRON, 710, 5)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    const s = a.slots[0];
    expect(s.reserved).toEqual([
      { holdingId: expect.any(Number), quality: 874, qty: 0.3 },
      { holdingId: expect.any(Number), quality: 710, qty: 0.34 },
    ]);
    expect(s.reserved.some((r) => r.holdingId === flex.id)).toBe(false);
    expect(s.missing).toBe(0);
    // with only the flex in stock the wish goes wanting rather than taking it
    const [b] = allocateWishlist([entry({ slots: [def] })], [row(IRON, 970, 1)]);
    expect(b.slots[0].reserved).toEqual([]);
    expect(b.slots[0].missing).toBe(0.64);
  });

  it('below-range stock tops a slot up only when the mix averages inside the range', () => {
    // 50 q1000 + 8 q561 toward ×58 blends to Σq939 (user call
    // 2026-12-24): fine for 906–1000, off for 965–1000
    const feyn = (min: number) =>
      slot({ subjectUuid: 'item-feyn', name: 'Feynmaline', unit: 'count', qtyPerUnit: 58, min, max: 1000, stops: [min, 1000] });
    const stock = () => [row('item-feyn', 1000, 50), row('item-feyn', 561, 8)];
    const wide = feyn(906);
    const [a] = allocateWishlist([entry({ slots: [wide] })], stock());
    expect(a.slots[0].missing).toBe(0);
    expect(dynamicStep(wide, a.slots[0])).toEqual({
      quality: 939, // (50·1000 + 8·561) / 58 = 939.4
      mix: [{ quality: 1000, qty: 50 }, { quality: 561, qty: 8 }],
      coverage: 1,
    });
    const [b] = allocateWishlist([entry({ slots: [feyn(965)] })], stock());
    expect(b.slots[0].reserved).toEqual([
      { holdingId: expect.any(Number), quality: 1000, qty: 50 },
    ]);
    expect(b.slots[0].missing).toBe(8);
  });

  it('the top-up is all or nothing, and what it leaves stays in the pool', () => {
    // too little below-range stock to complete the slot: none is held
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 1 });
    const low = row(IRON, 880, 0.05);
    const pool = makeStockPool([row(IRON, 1000, 0.9), low]);
    const [a] = allocateWishlist([entry({ slots: [def] })], pool);
    expect(a.slots[0].reserved).toEqual([
      { holdingId: expect.any(Number), quality: 1000, qty: 0.9 },
    ]);
    expect(a.slots[0].missing).toBe(0.1);
    expect(pool.remaining.get(low.id)).toBe(0.05);
    // the best below-range stock goes first: q880 before q300
    const stock = [row(IRON, 1000, 0.9), row(IRON, 300, 1), row(IRON, 880, 0.05)];
    const [b] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(b.slots[0].reserved.map((r) => [r.quality, r.qty])).toEqual([
      [1000, 0.9], [880, 0.05], [300, 0.05],
    ]);
    expect(b.slots[0].blendedQuality).toBe(959);
  });
});

describe('allocateWishlist — competition', () => {
  it('tier then position order a shared pool; no double-spend', () => {
    const stock = [row(IRON, 907, 1)];
    const first = entry({ id: 1, tier: 0, position: 0 });
    const second = entry({ id: 2, tier: 1, position: 0 });
    const [a1, a2] = allocateWishlist([first, second], stock);
    expect(a1.slots[0].missing).toBe(0);
    expect(a2.slots[0].reservedTotal).toBe(0);
    expect(a2.slots[0].missing).toBe(1);
  });

  it('the tier is supreme: offsets never reach across tiers', () => {
    // the desired-tier Coda carried a +3 Hephaestanite offset and STOLE
    // the pool from the must-have A03 (seen live 2026-08-04) — never
    // again: a lower tier cannot out-claim a higher one, offset or not
    const stock = [row(HADANITE, 964, 20)];
    const mustHave = entry({
      id: 1,
      tier: 0,
      slots: [slot({ ordinal: 0, subjectUuid: HADANITE, name: 'Hadanite', qtyPerUnit: 20, min: 964, max: 964 })],
    });
    const desired = entry({
      id: 2,
      tier: 1,
      slots: [slot({ ordinal: 0, subjectUuid: HADANITE, name: 'Hadanite', qtyPerUnit: 20, min: 964, max: 964, offset: 5 })],
    });
    const [p1, p2] = allocateWishlist([mustHave, desired], stock);
    expect(p1.slots[0].missing).toBe(0);
    expect(p2.slots[0].missing).toBe(20);
  });

  it('a per-material offset reorders claims WITHIN a tier only', () => {
    // two must-have entries; the later one holds the Hadanite offset —
    // it takes the Hadanite, while Tin still follows position order
    const stock = [row(HADANITE, 964, 20), row(TIN, 500, 5)];
    const first = entry({
      id: 1,
      tier: 0,
      position: 0,
      slots: [
        slot({ ordinal: 0, subjectUuid: HADANITE, name: 'Hadanite', qtyPerUnit: 20, min: 964, max: 964 }),
        slot({ ordinal: 1, subjectUuid: TIN, name: 'Tin', qtyPerUnit: 5, min: 500, max: 500 }),
      ],
    });
    const second = entry({
      id: 2,
      tier: 0,
      position: 1,
      slots: [
        slot({ ordinal: 0, subjectUuid: HADANITE, name: 'Hadanite', qtyPerUnit: 20, min: 964, max: 964, offset: 1 }),
        slot({ ordinal: 1, subjectUuid: TIN, name: 'Tin', qtyPerUnit: 5, min: 500, max: 500 }),
      ],
    });
    const [p1, p2] = allocateWishlist([first, second], stock);
    // Hadanite: the offset wins inside the tier
    expect(p2.slots[0].missing).toBe(0);
    expect(p1.slots[0].missing).toBe(20);
    // Tin: normal position order — the first entry keeps its rights
    expect(p1.slots[1].missing).toBe(0);
    expect(p2.slots[1].missing).toBe(5);
  });

  it('twin slots of ONE entry rank independently (FR-76 Stileron × 2)', () => {
    // one entry, two slots drinking the same pool; only slot 1 covers.
    // Default ordinal order feeds slot 0 — the offset must flip that.
    const twin = (offsets: [number, number]) =>
      entry({
        slots: [
          slot({ ordinal: 0, qtyPerUnit: 1, min: 907, max: 907, offset: offsets[0] }),
          slot({ ordinal: 1, qtyPerUnit: 1, min: 907, max: 907, offset: offsets[1] }),
        ],
      });
    const [plain] = allocateWishlist([twin([0, 0])], [row(IRON, 907, 1)]);
    expect(plain.slots.map((s) => s.missing)).toEqual([0, 1]);
    const [flipped] = allocateWishlist([twin([0, 2])], [row(IRON, 907, 1)]);
    expect(flipped.slots.map((s) => s.missing)).toEqual([1, 0]);
  });
});

describe('per-click projections', () => {
  it('clickStops keeps in-range stops and synthesizes free-range endpoints', () => {
    expect(clickStops(slot({ min: 907, max: 1000 }))).toEqual([907, 1000]);
    // a non-stop MIN earns no rung — nothing exists between tier
    // constants (the Helix q481 case); the MAX is the goal and does
    expect(clickStops(slot({ min: 800, max: 1000 }))).toEqual([907, 1000]);
    expect(clickStops(slot({ min: 800, max: 975 }))).toEqual([907, 975]);
    expect(clickStops(slot({ min: 300, max: 400, stops: [] }))).toEqual([300, 400]);
    expect(clickStops(slot({}))).toEqual([907]); // precise
    // the q500 dismantle stop (018) obeys the slot's min_quality floor
    expect(
      clickStops(slot({ min: 550, max: 1000, stops: [346, 500, 747, 907, 1000] })),
    ).toEqual([747, 907, 1000]);
  });

  it('one row per click: usable = quality ≥ target, missing priced at the click', () => {
    const stock = [row(IRON, 907, 1), row(IRON, 1000, 0.01)];
    const [a] = allocateWishlist(
      [entry({ slots: [slot({ min: 907, max: 1000 })] })],
      stock,
    );
    expect(a.clicks).toHaveLength(2);
    const [c907, c1000] = a.clicks!;
    // hitting 907: everything reserved is usable, nothing missing
    expect(c907.slots[0]).toMatchObject({ quality: 907, usable: 1, missing: 0 });
    expect(c907.productQuality).toBe(907); // 907.93, rounded down
    // stretching to 1000: only the q1000 sliver counts, the rest is a purchase
    expect(c1000.slots[0]).toMatchObject({ quality: 1000, usable: 0.01, missing: 0.99 });
    expect(c1000.slots[0].blendedQuality).toBe(1000);
  });

  it('slots with fewer stops clamp to their max on later clicks', () => {
    const stock: StockRow[] = [];
    const e = entry({
      slots: [
        slot({ ordinal: 0, min: 747, max: 1000 }), // stops 747, 907, 1000
        slot({ ordinal: 1, subjectUuid: TIN, name: 'Tin', min: 400, max: 500, stops: [400, 500] }),
      ],
    });
    const [a] = allocateWishlist([e], stock);
    expect(a.clicks).toHaveLength(3);
    const targets = a.clicks!.map((c) => c.slots.map((s) => s.quality));
    expect(targets).toEqual([
      [747, 400],
      [907, 500],
      [1000, 500], // tin clamps to its max
    ]);
  });
});

describe('uniqueItemByCommodity — the gem bridge', () => {
  it('inverts 1:1 item→commodity links and drops ambiguous ones', () => {
    const map = uniqueItemByCommodity([
      { uuid: 'item-hadanite', commodity_uuid: 'mat-hadanite-mineral' },
      { uuid: 'item-suit-a', commodity_uuid: 'mat-eva-fuel' },
      { uuid: 'item-suit-b', commodity_uuid: 'mat-eva-fuel' },
      { uuid: 'item-rifle', commodity_uuid: null },
    ]);
    expect(map.get('mat-hadanite-mineral')).toBe('item-hadanite');
    // many suits share one commodity — no winner is picked
    expect(map.has('mat-eva-fuel')).toBe(false);
    expect(map.size).toBe(1);
  });

  it('re-keyed gem stock satisfies an item-kind slot (the q959 Hadanite case)', () => {
    // holdings arrive under the MINERAL uuid; the slot claims the ITEM
    const bridge = uniqueItemByCommodity([
      { uuid: 'item-hadanite', commodity_uuid: 'mat-hadanite-mineral' },
    ]);
    const stock = [row('mat-hadanite-mineral', 959, 5)].map((r) => ({
      ...r,
      subjectUuid: bridge.get(r.subjectUuid) ?? r.subjectUuid,
    }));
    const [a] = allocateWishlist(
      [entry({
        slots: [slot({
          subjectUuid: 'item-hadanite', name: 'Hadanite', unit: 'count',
          min: 959, max: 1000, stops: [959, 1000],
        })],
      })],
      stock,
    );
    expect(a.slots[0].missing).toBe(0);
    expect(a.slots[0].reserved).toEqual([
      { holdingId: expect.any(Number), quality: 959, qty: 1 },
    ]);
  });
});

describe('planCraftBatch — the fabricator batch model', () => {
  it('fills best-first across the batch and blends — crumbs top up the mix', () => {
    // the A03 kiosk, field data 2026-08-11: a 0.04 SCU q957 crumb over
    // q925 stock, 0.06/unit — a ×2 batch takes 0.04 + 0.08 and the
    // kiosk showed 936 Avg. Q then ((0.04·957 + 0.08·925) / 0.12 =
    // 935.67). Since 5.0 the fabricator rounds the average DOWN
    // (Spicule, 2027-01-02: 898.9 read 898 and 964.5 read 964, and
    // the stats followed the whole number), so this mix reads 935
    const taranite = slot({
      subjectUuid: TIN, min: 925, max: 1000, qtyPerUnit: 0.06, stops: [853, 925, 957, 1000],
    });
    const gem = slot({
      ordinal: 1, subjectUuid: HADANITE, unit: 'count', qtyPerUnit: 1, min: 910, max: 1000, stops: [910, 959, 1000],
    });
    const e = entry({ count: 3, slots: [taranite, gem] });
    const stock = [row(TIN, 957, 0.04), row(TIN, 925, 0.14), row(HADANITE, 959, 3)];
    const units = planCraftBatch(e, stock, 2);
    expect(units).toHaveLength(2);
    expect(units.every((u) => u.slots[0].quality === 935)).toBe(true);
    expect(units.every((u) => u.slots[1].quality === 959)).toBe(true);
  });

  it('the blend depends on the batch size — replanned, never sliced', () => {
    const taranite = slot({
      subjectUuid: TIN, min: 925, max: 1000, qtyPerUnit: 0.06, stops: [853, 925, 957, 1000],
    });
    const e = entry({ count: 3, slots: [taranite] });
    const stock = [row(TIN, 957, 0.04), row(TIN, 925, 0.14)];
    // ×1 takes the whole crumb, ×3 dilutes it across the pile
    expect(planCraftBatch(e, stock, 1)[0].slots[0].quality).toBe(946);
    expect(planCraftBatch(e, stock, 3)[0].slots[0].quality).toBe(932);
  });

  it('every product of the batch is identical — averaging is batch-wide', () => {
    const iron = slot({ min: 907, max: 1000, qtyPerUnit: 1 });
    const tin = slot({ ordinal: 1, subjectUuid: TIN, min: 700, max: 1000, qtyPerUnit: 1, stops: [700, 800, 1000] });
    const e = entry({ count: 2, slots: [iron, tin] });
    const units = planCraftBatch(
      e,
      [row(IRON, 1000, 1), row(IRON, 907, 1), row(TIN, 800, 2)],
      2,
    );
    // iron blends (1000+907)/2 = 953.5 → q953 (rounded down), tin sits
    // at q800; both products record the same (953+800)/2 → q877 — no
    // better-first unit
    expect(units.map((u) => u.productQuality)).toEqual([877, 877]);
    expect(units.every((u) => u.slots[0].quality === 953)).toBe(true);
  });

  it('unit takes chunk the batch fill sequentially across rows', () => {
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 0.06 });
    const e = entry({ count: 2, slots: [def] });
    const a7 = row(IRON, 907, 0.07);
    const a5 = row(IRON, 907, 0.05);
    const units = planCraftBatch(e, [a7, a5], 2);
    expect(units).toHaveLength(2);
    expect(units[0].slots[0].takes).toEqual([{ holdingId: a7.id, take: 0.06 }]);
    expect(units[1].slots[0].takes).toEqual([
      { holdingId: a7.id, take: 0.01 },
      { holdingId: a5.id, take: 0.05 },
    ]);
  });

  it('a mixed pile covering a unit only as a blend still crafts (the Helix rule)', () => {
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 0.1 });
    const e = entry({ count: 1, slots: [def] });
    const units = planCraftBatch(e, [row(IRON, 1000, 0.05), row(IRON, 907, 0.05)], 1);
    expect(units).toHaveLength(1);
    // (0.05·1000 + 0.05·907) / 0.1 = 953.5 — floats land it a hair
    // under, so the half rounds down; both rows drained
    expect(units[0].slots[0].quality).toBe(953);
    expect(units[0].slots[0].takes).toHaveLength(2);
  });

  it('maxCraftable blends crumbs into extra units and caps at the wish', () => {
    // 0.12 @ q907 cuts 2 exact units; the 0.03+0.03 crumbs at 1000/874
    // blend the third — the fab's Max quality autofill does (this
    // field-falsified the old "crumbs stay behind" rule, 2026-08-11)
    const def = slot({ min: 874, max: 1000, qtyPerUnit: 0.06, stops: [874, 907, 1000] });
    const stock = [row(IRON, 907, 0.12), row(IRON, 1000, 0.03), row(IRON, 874, 0.03)];
    const e = entry({ count: 3, slots: [def] });
    expect(maxCraftable(e, stock)).toBe(3);
    const units = planCraftBatch(e, stock, 3);
    // (0.03·1000 + 0.12·907 + 0.03·874) / 0.18 → q917 across the batch
    expect(units.every((u) => u.slots[0].quality === 917)).toBe(true);
    // the wish caps the batch even when the stock could craft more
    expect(maxCraftable(entry({ count: 1, slots: [def] }), stock)).toBe(1);
  });

  it('the fab queue caps the batch at 6 — 2 in progress + 4 queued', () => {
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 1 });
    const e = entry({ count: 10, slots: [def] });
    const stock = [row(IRON, 907, 10)];
    expect(maxCraftable(e, stock)).toBe(6);
    expect(planCraftBatch(e, stock, 7)).toEqual([]);
    expect(planCraftBatch(e, stock, 6)).toHaveLength(6);
  });

  it('craftAtLocation reallocates against ONE location — not the global reservation', () => {
    // the global allocation would reserve the q1000 across hangars; a
    // craft only sees what is physically at the chosen location
    const def = slot({ min: 907, max: 1000, qtyPerUnit: 1 });
    const e = entry({ count: 3, slots: [def] });
    const here = [row(IRON, 1000, 1), row(IRON, 970, 1)]; // loc-a stock
    const there = [row(IRON, 907, 1)]; // loc-b stock, invisible here
    expect(craftAtLocation(e, here)).toHaveLength(2);
    expect(craftAtLocation(e, there)).toHaveLength(1);
    expect(craftAtLocation(e, [])).toHaveLength(0);
  });
});

describe('makeStockPool — a pool that outlives one pass', () => {
  it('a shared pool carries its drain into the next allocate call', () => {
    const stock = [row(IRON, 907, 1)];
    const pool = makeStockPool(stock);
    const [first] = allocateWishlist([entry({ id: 1 })], pool);
    expect(first.slots[0].missing).toBe(0);
    // the same claim against the SAME pool finds nothing left…
    const [second] = allocateWishlist([entry({ id: 2 })], pool);
    expect(second.slots[0].missing).toBe(1);
    // …while the classic array shape starts a fresh pool every call
    const [fresh] = allocateWishlist([entry({ id: 2 })], stock);
    expect(fresh.slots[0].missing).toBe(0);
  });
});

describe('craft picks (036) — the operator chooses a slot quality', () => {
  it('a picked slot consumes ONLY that quality; unpicked slots stay greedy', () => {
    const slots = [
      slot({ ordinal: 0, min: 747, max: 1000 }),
      slot({ ordinal: 1, subjectUuid: TIN, name: 'Tin', min: 747, max: 1000 }),
    ];
    const stock = [row(IRON, 960, 5), row(IRON, 912, 5), row(TIN, 960, 5), row(TIN, 912, 5)];
    const [u] = planCraftBatch(entry({ slots }), stock, 1, new Map([[0, 912]]));
    const iron = u.slots.find((s) => s.ordinal === 0)!;
    const tin = u.slots.find((s) => s.ordinal === 1)!;
    expect(iron.quality).toBe(912); // all-912, the q960 stack untouched
    expect(iron.takes).toHaveLength(1);
    expect(tin.quality).toBe(960); // greedy best-first as ever
  });

  it('shortfall at the picked quality drops maxCraftable — to zero when dry', () => {
    const e = entry({ count: 6, slots: [slot({ min: 747, max: 1000 })] });
    const stock = [row(IRON, 960, 10), row(IRON, 912, 2)];
    expect(maxCraftable(e, stock)).toBe(6);
    expect(maxCraftable(e, stock, new Map([[0, 912]]))).toBe(2);
    expect(maxCraftable(e, stock, new Map([[0, 860]]))).toBe(0);
    // the plan agrees with the counter: over-asking yields [] outright
    expect(planCraftBatch(e, stock, 3, new Map([[0, 912]]))).toEqual([]);
    const batch = planCraftBatch(e, stock, 2, new Map([[0, 912]]));
    expect(batch).toHaveLength(2);
    for (const u of batch) expect(u.slots[0].quality).toBe(912);
  });

  it('twin slots sharing a material: the pick claims its quality, the twin keeps the rest', () => {
    const slots = [
      slot({ ordinal: 0, min: 747, max: 1000 }),
      slot({ ordinal: 1, min: 747, max: 1000, name: 'Iron B' }),
    ];
    const stock = [row(IRON, 960, 1), row(IRON, 912, 1)];
    const [u] = planCraftBatch(entry({ slots }), stock, 1, new Map([[0, 912]]));
    expect(u.slots.find((s) => s.ordinal === 0)!.quality).toBe(912);
    expect(u.slots.find((s) => s.ordinal === 1)!.quality).toBe(960);
  });
});

describe('bestFulfillableQuality — the value after the property name', () => {
  const def = slot({ min: 747, max: 1000, stops: [747, 907, 1000], qtyPerUnit: 1 });

  it('a full mix answers with its blend', () => {
    const stock = [row(IRON, 960, 0.5), row(IRON, 912, 0.5)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(bestFulfillableQuality(def, a.slots[0])).toBe(936);
  });

  it('a single pile on a stop answers with the highest covered stop', () => {
    const stock = [row(IRON, 907, 2)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(bestFulfillableQuality(def, a.slots[0])).toBe(907);
  });

  it('short stock answers null — nothing is fulfillable yet', () => {
    const stock = [row(IRON, 960, 0.4)];
    const [a] = allocateWishlist([entry({ slots: [def] })], stock);
    expect(bestFulfillableQuality(def, a.slots[0])).toBeNull();
  });
});
