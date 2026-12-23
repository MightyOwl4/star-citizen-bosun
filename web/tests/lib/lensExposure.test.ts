import { describe, expect, it } from 'vitest';
import {
  categoryMap,
  freeStock,
  lensExposure,
  materialsLensStock,
  type FreeStockRow,
  type LensRuleSpec,
} from '@/lib/lensExposure';
import type { MaterialRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const IRON = 'iron-uuid';
const ALU = 'alu-uuid';
const GEM_ITEM = 'gem-item-uuid';
const GEM_COMMODITY = 'gem-commodity-uuid';
const NO_BRIDGE = new Map<string, string>();
const BRIDGE = new Map([[GEM_ITEM, GEM_COMMODITY]]);

let nextId = 1;
const row = (
  subjectUuid: string,
  quality: number | null,
  quantity: number,
  unit: 'scu' | 'count' = 'scu',
): FreeStockRow => ({ holdingId: nextId++, subjectUuid, quality, quantity, unit });

// single-subject helper, pre-039 shape — every assertion under it is
// the byte-identity corpus: 039's additions must leave all of them
// green without edits
const rule = (
  kind: LensRuleSpec['kind'],
  subjectUuid: string | null = null,
  qualityMin: number | null = null,
  qualityMax: number | null = null,
  maxQuantity: number | null = null,
  final = false,
): LensRuleSpec => ({
  kind,
  subjectUuids: subjectUuid === null ? null : [subjectUuid],
  subjectCategory: null,
  qualityMin,
  qualityMax,
  maxQuantity,
  final,
});

// the field scenario (2026-10-23 brainstorm): 0.3 of q1000 Iron and
// 1.7 of q970 Iron, plus some Aluminum
const shelf = () => [
  row(IRON, 1000, 0.3),
  row(IRON, 970, 1.7),
  row(ALU, 600, 10),
];

describe('lensExposure — the chain accumulates (00064)', () => {
  it('a lens with no rules exposes nothing (privacy by default)', () => {
    expect(lensExposure([], shelf(), NO_BRIDGE).exposed).toEqual([]);
  });

  it('expose-everything exposes the whole shelf', () => {
    const { exposed } = lensExposure([rule('include')], shelf(), NO_BRIDGE);
    expect(exposed).toHaveLength(3);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(12);
  });

  it('the org lens: keep 0.5 of the q970, expose all, hide the q1000', () => {
    const rules = [
      rule('reserve', IRON, 970, 970, 0.5),
      rule('include'),
      rule('exclude', IRON, 1000, null),
    ];
    const { exposed, withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 1.2, unit: 'scu' },
    ]);
    expect(withheld).toEqual([
      { subjectUuid: IRON, quality: 970, quantity: 0.5, unit: 'scu' },
    ]);
  });

  it('a later hide pulls back what an earlier expose let out', () => {
    const rules = [rule('include'), rule('exclude', IRON, 900, null)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
  });

  it('a later expose reopens what an earlier hide pulled back', () => {
    // hide first touches nothing (nothing is exposed yet); the broad
    // expose then lets everything out — the chain runs to the end
    const rules = [rule('exclude', IRON), rule('include')];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(12);
  });

  it('an expose budget drains best quality first; the remainder stays private', () => {
    const { exposed } = lensExposure([rule('include', IRON, null, null, 1)], shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.7, unit: 'scu' },
    ]);
  });

  it('two capped exposes accumulate — the second takes where the first stopped', () => {
    const rules = [rule('include', IRON, null, null, 1), rule('include', IRON, null, null, 1)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 1.7, unit: 'scu' },
    ]);
  });

  it('quality windows are inclusive at both edges', () => {
    const { exposed } = lensExposure([rule('include', IRON, 970, 1000)], shelf(), NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(2);
  });
});

describe('lensExposure — break (final rules)', () => {
  it('a final expose shields its stock from everything below', () => {
    const rules = [rule('include', IRON, null, null, null, true), rule('exclude')];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    // iron was decided at the break; the blanket hide only reaches ALU
    expect(exposed).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 1.7, unit: 'scu' },
    ]);
  });

  it('a final hide keeps later broad exposes away from its stock', () => {
    const rules = [rule('exclude', IRON, 1000, null, null, true), rule('include')];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 1.7, unit: 'scu' },
    ]);
  });

  it('break gates a LATER keep too — queue-jumping stops at the break', () => {
    // the field bug (2026-10-24): expose-and-stop, with a keep below —
    // the keep must not hollow the exposure out from under the break
    const rules = [rule('include', IRON, null, null, null, true), rule('reserve', IRON)];
    const { exposed, withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(withheld).toEqual([]);
    expect(exposed).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 1.7, unit: 'scu' },
    ]);
  });

  it('a keep ABOVE the break still runs first', () => {
    const rules = [
      rule('reserve', IRON, null, null, 0.5),
      rule('include', IRON, null, null, null, true),
      rule('exclude'),
    ];
    const { exposed, withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(withheld.reduce((a, l) => a + l.quantity, 0)).toBe(0.5);
    // best 0.5 kept (all of q1000, 0.2 of q970); the rest exposed
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 970, quantity: 1.5, unit: 'scu' }]);
  });
});

describe('lensExposure — keeps and caps (the two reservation tools)', () => {
  it('an uncapped keep withholds everything it matches', () => {
    const rules = [rule('reserve', IRON), rule('include')];
    const { exposed, withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
    expect(withheld.reduce((a, l) => a + l.quantity, 0)).toBe(2);
  });

  it('a keep with a floor withholds best quality first', () => {
    const rules = [rule('reserve', IRON, 950, null, 1), rule('include')];
    const { withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(withheld).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.7, unit: 'scu' },
    ]);
  });

  it('keeps run before the chain regardless of document order', () => {
    const rules = [rule('include'), rule('reserve', IRON, null, null, 2)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
  });

  it('a cap ceilings the lens output, best quality kept, excess back private', () => {
    const rules = [rule('include'), rule('cap', IRON, null, null, 1)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' },
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.7, unit: 'scu' },
    ]);
  });

  it('an uncapped cap rule is a no-op', () => {
    const rules = [rule('include'), rule('cap', IRON)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(12);
  });

  it('the q907 deadbolt case: keep 1, share up to 2, the rest stays mine', () => {
    const stock = [row(IRON, 907, 10)];
    const rules = [
      rule('reserve', IRON, 900, null, 1),
      rule('include', IRON, 900, null),
      rule('cap', IRON, 900, null, 2),
    ];
    const { exposed, withheld, trace } = lensExposure(rules, stock, NO_BRIDGE);
    expect(withheld).toEqual([{ subjectUuid: IRON, quality: 907, quantity: 1, unit: 'scu' }]);
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 907, quantity: 2, unit: 'scu' }]);
    // the decision chain tells the whole story, private tail included
    expect(trace).toHaveLength(1);
    expect(trace[0].steps).toEqual([
      { ruleIndex: 0, kind: 'reserve', action: 'withheld', quantity: 1 },
      { ruleIndex: 1, kind: 'include', action: 'exposed', quantity: 9 },
      { ruleIndex: 2, kind: 'cap', action: 'trimmed', quantity: 7 },
      { ruleIndex: null, kind: 'rest', action: 'private', quantity: 7 },
    ]);
  });
});

describe('lensExposure — independence and determinism', () => {
  it('two lenses expose the same stock independently — no interaction', () => {
    const stock = shelf();
    const a = lensExposure([rule('include'), rule('exclude', IRON)], stock, NO_BRIDGE);
    const b = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(a.exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
    // lens B still sees every unit lens A hid
    expect(b.exposed.reduce((s, l) => s + l.quantity, 0)).toBe(12);
  });

  it('the same input twice gives identical output', () => {
    const rules = [rule('reserve', IRON, 950, null, 0.5), rule('include', null, null, null, 5)];
    // one shelf, run twice — the trace carries holding ids, so a fresh
    // shelf would differ by id alone (and the engine never mutates it)
    const stock = shelf();
    const one = lensExposure(rules, stock, NO_BRIDGE);
    const two = lensExposure(rules, stock, NO_BRIDGE);
    expect(two).toEqual(one);
  });
});

describe('lensExposure — subjects and qualities', () => {
  it('a rule naming the commodity matches gem-item stock (and back)', () => {
    const stock = [row(GEM_ITEM, 900, 4, 'count')];
    const byCommodity = lensExposure([rule('include', GEM_COMMODITY)], stock, BRIDGE);
    expect(byCommodity.exposed).toEqual([
      { subjectUuid: GEM_ITEM, quality: 900, quantity: 4, unit: 'count' },
    ]);
    const commodityStock = [row(GEM_COMMODITY, 900, 4, 'count')];
    const byItem = lensExposure([rule('include', GEM_ITEM)], commodityStock, BRIDGE);
    expect(byItem.exposed).toHaveLength(1);
  });

  it('windowed rules skip unspecified quality; open rules take it', () => {
    const stock = [row(IRON, null, 3)];
    expect(lensExposure([rule('include', IRON, 0, null)], stock, NO_BRIDGE).exposed).toEqual([]);
    expect(lensExposure([rule('include', IRON)], stock, NO_BRIDGE).exposed).toEqual([
      { subjectUuid: IRON, quality: null, quantity: 3, unit: 'scu' },
    ]);
  });

  it('exposure aggregates locations away', () => {
    const stock = [row(IRON, 970, 1), row(IRON, 970, 2)];
    const { exposed } = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 970, quantity: 3, unit: 'scu' }]);
  });
});

describe('materialsLensStock — the materials-shelf gate (00063)', () => {
  const IRON_RAW = 'iron-raw-uuid';
  const RANTA = 'ranta-uuid';
  const CRAFTED = 'rifle-item-uuid';
  const mat = (uuid: string, over: Partial<MaterialRow> = {}): MaterialRow => ({
    uuid,
    name: uuid,
    kind: 'refined',
    unit: 'scu',
    tier: null,
    category: 'Metal',
    refines_to_uuid: null,
    has_ship_mineables: false,
    has_ground_vehicle_mineables: false,
    has_harvestables: false,
    has_fps_mineables: false,
    density_g_per_cc: null,
    instability: null,
    resistance: null,
    volatility: null,
    volatility_health_decay: null,
    signature: null,
    image_url: null,
    ...over,
  });
  // Iron is a shop-refined mineral (a raw ore refines into it); the
  // gem commodity is a harvestable; Ranta Dung is plain cargo
  const mats = [
    mat(IRON),
    mat(IRON_RAW, { kind: 'raw_resource', category: 'Ore', refines_to_uuid: IRON }),
    mat(GEM_COMMODITY, { kind: 'gem', category: 'Mineral' }),
    mat(RANTA, { category: 'Organic' }),
  ];

  it('keeps crafting materials and bridged gem items, drops the rest', () => {
    const stock = [
      row(IRON, 970, 1.7),
      row(GEM_ITEM, 965, 4, 'count'),
      row(RANTA, 0, 1), // a commodity — the Commodities shelf's business
      row(CRAFTED, 963, 3, 'count'), // a crafted item — no lens kind yet
    ];
    const kept = materialsLensStock(stock, mats, BRIDGE);
    expect(kept.map((s) => s.subjectUuid)).toEqual([IRON, GEM_ITEM]);
  });

  it('drops q0 shop stock of shop-refined metals (the Commodities row, 023b)', () => {
    const stock = [row(IRON, 0, 300), row(IRON, 970, 1.7), row(GEM_COMMODITY, 0, 1)];
    const kept = materialsLensStock(stock, mats, BRIDGE);
    // gem q0 survives — only SHOP-REFINED metals wear a q0 shop row
    expect(kept.map((s) => `${s.subjectUuid}:${s.quality}`)).toEqual([
      `${IRON}:970`,
      `${GEM_COMMODITY}:0`,
    ]);
  });
});

describe('freeStock — the wishlist always claims first', () => {
  const holding = (id: number, quantity: number, quality: number | null = 970): HoldingRow => ({
    id,
    user_id: 'u',
    material_uuid: IRON,
    item_uuid: null,
    location_uuid: 'loc',
    quality,
    quantity,
    unit: 'scu',
    recorded_build: '4.10.2',
    updated_at: '',
  });

  it('subtracts reservations per holding and drops exhausted rows', () => {
    const out = freeStock(
      [holding(1, 2), holding(2, 1)],
      new Map([
        [1, 0.5],
        [2, 1],
      ]),
    );
    expect(out).toEqual([
      { holdingId: 1, subjectUuid: IRON, quality: 970, quantity: 1.5, unit: 'scu' },
    ]);
  });

  it('a fully exposed shelf round-trips: keep nothing, expose all', () => {
    const stock = freeStock([holding(1, 2), holding(2, 1, 1000)], new Map());
    const { exposed } = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(3);
  });
});

// ————————————————————————————————————————————————————————————————
// 039 — lens rule grammar: all-but, each, categories, multi-subject

const GOLD = 'gold-uuid';
const CATS = new Map([
  [IRON, 'mineral'],
  [ALU, 'mineral'],
  [GOLD, 'mineral'],
  [GEM_COMMODITY, 'hand'],
]);

const rule39 = (over: Partial<LensRuleSpec> & Pick<LensRuleSpec, 'kind'>): LensRuleSpec => ({
  subjectUuids: null,
  subjectCategory: null,
  qualityMin: null,
  qualityMax: null,
  maxQuantity: null,
  ...over,
});

describe('lensExposure 039 — all-but expose', () => {
  it('exposes everything matched except N, the best N staying home', () => {
    const stock = [row(IRON, 1000, 0.3), row(IRON, 970, 1.7)];
    const { exposed, withheld } = lensExposure(
      [rule39({ kind: 'include', subjectUuids: [IRON], allBut: true, maxQuantity: 0.5 })],
      stock,
      NO_BRIDGE,
    );
    // best 0.5 withheld: all of q1000 (0.3) + 0.2 of q970
    expect(withheld).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.2, unit: 'scu' },
    ]);
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 970, quantity: 1.5, unit: 'scu' }]);
  });

  it('the withheld N is protected from every later rule', () => {
    const stock = [row(IRON, 970, 2)];
    const { exposed } = lensExposure(
      [
        rule39({ kind: 'include', subjectUuids: [IRON], allBut: true, maxQuantity: 0.5 }),
        rule39({ kind: 'include' }), // "expose everything" below must NOT grab the 0.5
      ],
      stock,
      NO_BRIDGE,
    );
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 970, quantity: 1.5, unit: 'scu' }]);
  });

  it('all-but × each: one counter per material', () => {
    const stock = [row(IRON, 900, 2), row(ALU, 800, 3)];
    const { exposed, withheld } = lensExposure(
      [rule39({ kind: 'include', allBut: true, maxQuantity: 0.5, quantityScope: 'each' })],
      stock,
      NO_BRIDGE,
    );
    expect(withheld).toEqual([
      { subjectUuid: ALU, quality: 800, quantity: 0.5, unit: 'scu' },
      { subjectUuid: IRON, quality: 900, quantity: 0.5, unit: 'scu' },
    ]);
    expect(exposed).toEqual([
      { subjectUuid: ALU, quality: 800, quantity: 2.5, unit: 'scu' },
      { subjectUuid: IRON, quality: 900, quantity: 1.5, unit: 'scu' },
    ]);
  });

  it('windowed all-but leaves out-of-window stock private', () => {
    const stock = [row(IRON, 970, 2), row(IRON, 500, 4)];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', subjectUuids: [IRON], qualityMin: 900, allBut: true, maxQuantity: 0.5 })],
      stock,
      NO_BRIDGE,
    );
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 970, quantity: 1.5, unit: 'scu' }]);
  });

  it("all-but never pools across lanes — 'total' scope still locks per material", () => {
    // "all but 0.5" over a generic match keeps the best 0.5 of EACH
    // material home — a pooled 0.5 would scatter the withheld slice
    // over every matched lane (the 0.10.0-rc bug: a category all-but 1
    // shaved 0.03 off Iron, 0.04 off Ouratite, … summing to 1)
    const stock = [row(IRON, 900, 2), row(ALU, 800, 3)];
    const { exposed, withheld } = lensExposure(
      [rule39({ kind: 'include', allBut: true, maxQuantity: 0.5 })],
      stock,
      NO_BRIDGE,
    );
    expect(withheld).toEqual([
      { subjectUuid: ALU, quality: 800, quantity: 0.5, unit: 'scu' },
      { subjectUuid: IRON, quality: 900, quantity: 0.5, unit: 'scu' },
    ]);
    expect(exposed).toEqual([
      { subjectUuid: ALU, quality: 800, quantity: 2.5, unit: 'scu' },
      { subjectUuid: IRON, quality: 900, quantity: 1.5, unit: 'scu' },
    ]);
  });

  it('all-but with an EMPTY quantity is a plain expose', () => {
    // "all but nothing": no quantity means nothing to lock, so the
    // match exposes everything (an empty box blocking the shelf while
    // 0 leaked it was the counterintuitive bug)
    const stock = [row(IRON, 900, 2), row(GEM_COMMODITY, 900, 5, 'count')];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', allBut: true })],
      stock,
      NO_BRIDGE,
    );
    expect(exposed).toEqual([
      { subjectUuid: GEM_COMMODITY, quality: 900, quantity: 5, unit: 'count' },
      { subjectUuid: IRON, quality: 900, quantity: 2, unit: 'scu' },
    ]);
  });

  it('all-but over mixed units is legal — the per-material lock keeps units apart', () => {
    const stock = [row(IRON, 900, 2), row(GEM_COMMODITY, 900, 5, 'count')];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', allBut: true, maxQuantity: 1 })],
      stock,
      NO_BRIDGE,
    );
    expect(exposed).toEqual([
      { subjectUuid: GEM_COMMODITY, quality: 900, quantity: 4, unit: 'count' },
      { subjectUuid: IRON, quality: 900, quantity: 1, unit: 'scu' },
    ]);
  });
});

describe('lensExposure 039 — each-scope reserve', () => {
  it('keeps the quantity per material, not one pool across the shelf', () => {
    const stock = [row(IRON, 900, 2), row(ALU, 800, 3), row(GOLD, 700, 0.2)];
    const { withheld } = lensExposure(
      [rule39({ kind: 'reserve', maxQuantity: 0.5, quantityScope: 'each' }), rule39({ kind: 'include' })],
      stock,
      NO_BRIDGE,
    );
    // 0.5 each; gold has only 0.2 — keep all of it, no borrowing
    expect(withheld).toEqual([
      { subjectUuid: ALU, quality: 800, quantity: 0.5, unit: 'scu' },
      { subjectUuid: GOLD, quality: 700, quantity: 0.2, unit: 'scu' },
      { subjectUuid: IRON, quality: 900, quantity: 0.5, unit: 'scu' },
    ]);
  });

  it('total scope still drains one pool (unchanged 021 behavior)', () => {
    const stock = [row(ALU, 800, 3), row(IRON, 900, 2)];
    const { withheld } = lensExposure(
      [rule39({ kind: 'reserve', maxQuantity: 0.5 })],
      stock,
      NO_BRIDGE,
    );
    expect(withheld).toEqual([{ subjectUuid: ALU, quality: 800, quantity: 0.5, unit: 'scu' }]);
  });

  it('the razor: 0.5 over 900-999 against 0.3@970 + 0.3@907', () => {
    const stock = [row(IRON, 970, 0.3), row(IRON, 907, 0.3)];
    const { withheld, exposed } = lensExposure(
      [
        rule39({ kind: 'reserve', qualityMin: 900, qualityMax: 999, maxQuantity: 0.5 }),
        rule39({ kind: 'include' }),
      ],
      stock,
      NO_BRIDGE,
    );
    expect(withheld).toEqual([
      { subjectUuid: IRON, quality: 970, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 907, quantity: 0.2, unit: 'scu' },
    ]);
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 907, quantity: 0.1, unit: 'scu' }]);
  });
});

describe('lensExposure 039 — subjects', () => {
  it('multi-uuid rules match the whole set', () => {
    const stock = [row(IRON, 900, 1), row(ALU, 800, 1), row(GOLD, 700, 1)];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', subjectUuids: [IRON, GOLD] })],
      stock,
      NO_BRIDGE,
    );
    expect(exposed.map((l) => l.subjectUuid).sort()).toEqual([GOLD, IRON]);
  });

  it('multi-uuid rules match gem holdings through the item-commodity bridge', () => {
    const stock = [row(GEM_ITEM, 900, 5, 'count')];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', subjectUuids: [GEM_COMMODITY] })],
      stock,
      BRIDGE,
    );
    expect(exposed).toEqual([{ subjectUuid: GEM_ITEM, quality: 900, quantity: 5, unit: 'count' }]);
  });

  it('category rules resolve through the catalog map at evaluation time', () => {
    const stock = [row(IRON, 900, 1), row(GEM_COMMODITY, 900, 5, 'count')];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', subjectCategory: 'mineral' })],
      stock,
      NO_BRIDGE,
      CATS,
    );
    expect(exposed).toEqual([{ subjectUuid: IRON, quality: 900, quantity: 1, unit: 'scu' }]);
  });

  it('a category rule matches nothing without the map (never everything)', () => {
    const stock = [row(IRON, 900, 1)];
    const { exposed } = lensExposure(
      [rule39({ kind: 'include', subjectCategory: 'mineral' })],
      stock,
      NO_BRIDGE,
    );
    expect(exposed).toEqual([]);
  });

  it('category reserve + each: the just-in-case shelf in one rule', () => {
    const stock = [row(IRON, 600, 2), row(ALU, 550, 3), row(GEM_COMMODITY, 600, 5, 'count')];
    const { withheld } = lensExposure(
      [
        rule39({
          kind: 'reserve',
          subjectCategory: 'mineral',
          qualityMin: 500,
          qualityMax: 700,
          maxQuantity: 0.5,
          quantityScope: 'each',
        }),
      ],
      stock,
      NO_BRIDGE,
      CATS,
    );
    expect(withheld).toEqual([
      { subjectUuid: ALU, quality: 550, quantity: 0.5, unit: 'scu' },
      { subjectUuid: IRON, quality: 600, quantity: 0.5, unit: 'scu' },
    ]);
  });
});

// ————————————————————————————————————————————————————————————————
// categoryMap — the family classifier behind category rules. Raw
// catalog tokens would misfile the shelves ('Ore' is unrefined ore,
// never traded stock; 'Mineral' holds Corundum AND the gems), so the
// map must be craftingFamilyFor's split, exactly as the shelf views.

describe('categoryMap — crafting families, not raw category tokens', () => {
  const m = (uuid: string, over: Partial<MaterialRow> = {}): MaterialRow => ({
    uuid,
    name: uuid,
    kind: 'refined',
    unit: 'scu',
    tier: null,
    category: 'Metal',
    refines_to_uuid: null,
    has_ship_mineables: false,
    has_ground_vehicle_mineables: false,
    has_harvestables: false,
    has_fps_mineables: false,
    density_g_per_cc: null,
    instability: null,
    resistance: null,
    volatility: null,
    volatility_health_decay: null,
    signature: null,
    image_url: null,
    ...over,
  });
  const map = categoryMap([
    // the metal pipeline: raw ore ('Ore') refining into a Metal
    m('alu-raw', { kind: 'raw_resource', category: 'Ore', refines_to_uuid: 'alu' }),
    m('alu'),
    // the LEAKAGE case: a refined mineral whose category is 'Mineral',
    // same token as the gems — must land on the minerals shelf
    m('corundum-raw', { kind: 'raw_resource', category: 'Raw_Minerals', refines_to_uuid: 'corundum' }),
    m('corundum', { category: 'Mineral' }),
    // a harvestable gem: 'Mineral' with no refine link either way
    m('aphorite', { kind: 'raw_resource', category: 'Mineral' }),
    // not crafting materials at all
    m('ranta', { category: 'Organic' }),
    m('inert', { name: 'Inert Materials (Mineral)', category: 'Mineral' }),
  ]);

  it('refined pipeline rows are mineral — Metal and Mineral tokens alike', () => {
    expect(map.get('alu')).toBe('mineral');
    expect(map.get('corundum')).toBe('mineral');
  });

  it('gems are hand; raw ores and non-crafting cargo are absent', () => {
    expect(map.get('aphorite')).toBe('hand');
    expect(map.has('alu-raw')).toBe(false);
    expect(map.has('corundum-raw')).toBe(false);
    expect(map.has('ranta')).toBe(false);
    expect(map.has('inert')).toBe(false);
  });
});

describe('lensExposure trace — a keep already met elsewhere', () => {
  it('the same quality at two places: the keep takes from one row and says "met" on the other', () => {
    const stock = [row(IRON, 942, 1.233), row(IRON, 942, 2.675), row(ALU, 942, 1)];
    const { trace, exposed } = lensExposure(
      [rule39({ kind: 'include' }), rule39({ kind: 'reserve', maxQuantity: 1, quantityScope: 'each' })],
      stock,
      NO_BRIDGE,
    );
    const keeps = trace
      .filter((t) => t.row.subjectUuid === IRON)
      .map((t) => t.steps.filter((s) => s.kind === 'reserve').map((s) => [s.action, s.quantity]));
    // one row gives the whole 1 SCU, the other matched and gave nothing
    expect(keeps.flat().sort()).toEqual([['met', 0], ['withheld', 1]].sort());
    // the exposure itself is what it was: 3.908 held, 1 kept
    expect(exposed.find((l) => l.subjectUuid === IRON)?.quantity).toBeCloseTo(2.908, 3);
    // aluminium has one row: kept from it, nothing "met"
    const alu = trace.find((t) => t.row.subjectUuid === ALU)!;
    expect(alu.steps.some((s) => s.action === 'met')).toBe(false);
  });
});

describe('poolTraces — one chain per line', () => {
  it('sums the rows of one quality over its places; another quality stays its own chain', async () => {
    const { poolTraces } = await import('@/lib/lensExposure');
    const stock = [row(IRON, 942, 1.233), row(IRON, 942, 2.675), row(IRON, 800, 4)];
    const { trace } = lensExposure(
      [rule39({ kind: 'include' }), rule39({ kind: 'reserve', maxQuantity: 1, quantityScope: 'each' })],
      stock,
      NO_BRIDGE,
    );
    const pooled = poolTraces(trace);
    expect(pooled.map((p) => [p.quality, p.quantity, p.holdingIds.length])).toEqual([
      [942, 3.908, 2],
      [800, 4, 1],
    ]);
    const top = pooled[0];
    // the keep took 1 SCU of the line; what went out is the rest of it
    expect(top.steps.filter((s) => s.ruleIndex !== null).map((s) => [s.ruleIndex, s.action, s.quantity]).sort()).toEqual([
      [0, 'exposed', 2.908],
      [1, 'withheld', 1],
    ]);
    // the lower quality matched the keep, which was already filled above it
    expect(pooled[1].steps.find((s) => s.ruleIndex === 1)).toMatchObject({ action: 'met', quantity: 0 });
  });
});
