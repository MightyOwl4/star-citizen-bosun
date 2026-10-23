import { describe, expect, it } from 'vitest';
import {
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

const rule = (
  kind: LensRuleSpec['kind'],
  subjectUuid: string | null = null,
  qualityMin: number | null = null,
  qualityMax: number | null = null,
  maxQuantity: number | null = null,
): LensRuleSpec => ({ kind, subjectUuid, qualityMin, qualityMax, maxQuantity });

// the field scenario (2026-10-23 brainstorm): 0.3 of q1000 Iron and
// 1.7 of q970 Iron, plus some Aluminum
const shelf = () => [
  row(IRON, 1000, 0.3),
  row(IRON, 970, 1.7),
  row(ALU, 600, 10),
];

describe('lensExposure — include / exclude', () => {
  it('a lens with no rules exposes nothing (privacy by default)', () => {
    expect(lensExposure([], shelf(), NO_BRIDGE).exposed).toEqual([]);
  });

  it('include-everything exposes the whole shelf', () => {
    const { exposed } = lensExposure([rule('include')], shelf(), NO_BRIDGE);
    expect(exposed).toHaveLength(3);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(12);
  });

  it('the org lens: exclude q1000, keep 0.5 of the q970, expose the rest', () => {
    const rules = [
      rule('reserve', IRON, 970, 970, 0.5),
      rule('exclude', IRON, 1000, null),
      rule('include'),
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

  it('exclude carves a hole out of a broader include (first match decides)', () => {
    const rules = [rule('exclude', IRON, 900, null), rule('include')];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
  });

  it('an include cap drains best quality first; the remainder stays private', () => {
    const { exposed } = lensExposure([rule('include', IRON, null, null, 1)], shelf(), NO_BRIDGE);
    expect(exposed).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.7, unit: 'scu' },
    ]);
  });

  it('quality windows are inclusive at both edges', () => {
    const { exposed } = lensExposure([rule('include', IRON, 970, 1000)], shelf(), NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(2);
  });
});

describe('lensExposure — reserves', () => {
  it('an uncapped reserve withholds everything it matches', () => {
    const rules = [rule('reserve', IRON), rule('include')];
    const { exposed, withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
    expect(withheld.reduce((a, l) => a + l.quantity, 0)).toBe(2);
  });

  it('a reserve with a floor withholds best quality first', () => {
    // keep the best SCU of 950+: the q1000 goes first, then q970
    const rules = [rule('reserve', IRON, 950, null, 1), rule('include')];
    const { withheld } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(withheld).toEqual([
      { subjectUuid: IRON, quality: 1000, quantity: 0.3, unit: 'scu' },
      { subjectUuid: IRON, quality: 970, quantity: 0.7, unit: 'scu' },
    ]);
  });

  it('reserves run before includes regardless of document order', () => {
    const rules = [rule('include'), rule('reserve', IRON, null, null, 2)];
    const { exposed } = lensExposure(rules, shelf(), NO_BRIDGE);
    expect(exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
  });
});

describe('lensExposure — independence and determinism', () => {
  it('two lenses expose the same stock independently — no interaction', () => {
    const stock = shelf();
    const a = lensExposure([rule('exclude', IRON), rule('include')], stock, NO_BRIDGE);
    const b = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(a.exposed).toEqual([{ subjectUuid: ALU, quality: 600, quantity: 10, unit: 'scu' }]);
    // lens B still sees every unit lens A hid
    expect(b.exposed.reduce((s, l) => s + l.quantity, 0)).toBe(12);
  });

  it('the same input twice gives identical output', () => {
    const rules = [rule('reserve', IRON, 950, null, 0.5), rule('include', null, null, null, 5)];
    const one = lensExposure(rules, shelf(), NO_BRIDGE);
    const two = lensExposure(rules, shelf(), NO_BRIDGE);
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

  it('a fully exposed shelf round-trips: reserve nothing, include all', () => {
    const stock = freeStock([holding(1, 2), holding(2, 1, 1000)], new Map());
    const { exposed } = lensExposure([rule('include')], stock, NO_BRIDGE);
    expect(exposed.reduce((a, l) => a + l.quantity, 0)).toBe(3);
  });
});
