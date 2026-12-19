/**
 * 050: the Stash shelf as a lens sees it — what is free (never a
 * mounted or worn unit), how categories are spelled and matched, and
 * the rows lit by an exposure.
 */
import { describe, expect, it } from 'vitest';
import { lensExposure, type LensRuleSpec } from '@/lib/lensExposure';
import type { StashRow } from '@/lib/stash';
import {
  itemCategoryKey,
  itemCategoryLabel,
  itemCategoryMap,
  itemCategoryOptions,
  KIT_CATEGORY,
  kittedByHolding,
  parseSharedStats,
  sameSharedStats,
  sharedStatsOf,
  stashLensLines,
  stashLensStock,
  stashTypeOf,
  statsText,
} from '@/lib/stashLens';
import type { BlueprintRow, ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const item = (uuid: string, over: Partial<ItemRow> = {}): ItemRow => ({
  uuid, name: uuid, class: null, type: null, sub_type: null, grade: null, rarity: null,
  commodity_uuid: null, size: null, classifier: null, type_label: null, sub_type_label: null,
  image_url: null, image_width: null, image_height: null, ...over,
});
const holding = (id: number, itemUuid: string | null, quality: number | null, quantity: number, over: Partial<HoldingRow> = {}): HoldingRow => ({
  id, user_id: 'u', material_uuid: itemUuid === null ? 'mat' : null, item_uuid: itemUuid,
  location_uuid: 'loc', quality, quantity, unit: itemUuid === null ? 'scu' : 'count',
  recorded_build: '4.10', updated_at: '', ...over,
} as HoldingRow);

const HELMET = item('helmet', { type_label: 'Armor', sub_type_label: 'Helmet' });
const CORE = item('core', { type_label: 'Armor', sub_type_label: 'Torso' });
const PISTOL = item('pistol', { type_label: 'Personal Weapon', sub_type_label: 'Pistol' });
const GEM = item('gem', { commodity_uuid: 'gem-commodity', type_label: 'Gem' });
const BARE = item('bare');
const ITEMS = [HELMET, CORE, PISTOL, GEM, BARE];
const NO_BRIDGE = new Map<string, string>();

const expose = (over: Partial<LensRuleSpec> = {}): LensRuleSpec => ({
  kind: 'include', subjectUuids: null, subjectCategory: null,
  qualityMin: null, qualityMax: null, maxQuantity: null, ...over,
});

describe('stashLensStock', () => {
  it('takes item holdings in pieces; materials and gem twins stay out', () => {
    const stock = stashLensStock(
      [holding(1, 'helmet', 883, 3), holding(2, null, 900, 4), holding(3, 'gem', 800, 5)],
      new Map(),
      ITEMS,
    );
    expect(stock).toEqual([{ holdingId: 1, subjectUuid: 'helmet', quality: 883, quantity: 3, unit: 'count' }]);
  });

  it('a mounted or worn unit is not free; a fully linked holding drops out', () => {
    const stock = stashLensStock(
      [holding(1, 'pistol', 963, 3), holding(2, 'core', 883, 1)],
      new Map([[1, 1], [2, 1]]),
      ITEMS,
    );
    expect(stock.map((s) => [s.holdingId, s.quantity])).toEqual([[1, 2]]);
  });
});

describe('item categories', () => {
  const bp = { output_item_uuid: 'bare', fab_type: 'Tool', fab_subtype: null } as unknown as BlueprintRow;

  it('the type comes from the item, else from its blueprint, as on the Stash page', () => {
    expect(stashTypeOf(HELMET, null)).toEqual({ type: 'Armor', subtype: 'Helmet' });
    expect(stashTypeOf(BARE, bp)).toEqual({ type: 'Tool', subtype: '—' });
    expect(stashTypeOf(undefined, null)).toEqual({ type: '—', subtype: '—' });
  });

  it('keys and labels', () => {
    expect(itemCategoryKey('Armor')).toBe('item:Armor');
    expect(itemCategoryKey('Armor', 'Helmet')).toBe('item:Armor/Helmet');
    expect(itemCategoryLabel('item:Armor')).toBe('all Armor');
    expect(itemCategoryLabel('item:Armor/Helmet')).toBe('Armor › Helmet');
  });

  it('the map spells every classified item; the unknown stay out', () => {
    const map = itemCategoryMap(ITEMS, [bp]);
    expect(map.get('helmet')).toBe('item:Armor/Helmet');
    expect(map.get('bare')).toBe('item:Tool');
    expect(map.has('nope')).toBe(false);
  });

  it('options are the types and subtypes actually held', () => {
    const rows = [
      { type: 'Armor', subtype: 'Helmet' },
      { type: 'Armor', subtype: 'Torso' },
      { type: '—', subtype: '—' },
    ];
    expect(itemCategoryOptions(rows).map((o) => o.key)).toEqual([
      'item:Armor', 'item:Armor/Helmet', 'item:Armor/Torso',
    ]);
  });

  it('a type rule takes every subtype under it; a subtype rule only its own', () => {
    const stock = stashLensStock(
      [holding(1, 'helmet', 883, 2), holding(2, 'core', 883, 1), holding(3, 'pistol', 963, 1)],
      new Map(),
      ITEMS,
    );
    const cats = itemCategoryMap(ITEMS, []);
    const armor = lensExposure([expose({ subjectCategory: 'item:Armor' })], stock, NO_BRIDGE, cats);
    expect(armor.exposed.map((l) => l.subjectUuid).sort()).toEqual(['core', 'helmet']);
    const helmets = lensExposure([expose({ subjectCategory: 'item:Armor/Helmet' })], stock, NO_BRIDGE, cats);
    expect(helmets.exposed.map((l) => l.subjectUuid)).toEqual(['helmet']);
    // a type whose name merely starts the same is another type
    const arm = lensExposure([expose({ subjectCategory: 'item:Arm' })], stock, NO_BRIDGE, cats);
    expect(arm.exposed).toEqual([]);
  });

  it('keep one of each, expose the rest — pieces all the way', () => {
    const stock = stashLensStock([holding(1, 'helmet', 883, 3), holding(2, 'pistol', 963, 1)], new Map(), ITEMS);
    const out = lensExposure(
      [
        { ...expose(), kind: 'reserve', maxQuantity: 1, quantityScope: 'each' },
        expose(),
      ],
      stock,
      NO_BRIDGE,
      itemCategoryMap(ITEMS, []),
    );
    expect(out.exposed).toEqual([{ subjectUuid: 'helmet', quality: 883, quantity: 2, unit: 'count' }]);
  });
});

describe('stored kits', () => {
  // helmet: 3 held, 1 worn, 1 listed by a stored kit → 1 loose + 1 kit
  const stock = () =>
    stashLensStock(
      [holding(1, 'helmet', 883, 3), holding(2, 'pistol', 963, 1)],
      new Map([[1, 1]]),
      ITEMS,
      new Map([[1, 1], [2, 5]]),
    );
  const cats = itemCategoryMap(ITEMS, []);
  const rule = (over: Partial<LensRuleSpec>): LensRuleSpec => ({
    kind: 'include', subjectUuids: null, subjectCategory: null, qualityMin: null, qualityMax: null,
    maxQuantity: null, ...over,
  });
  const out = (rules: LensRuleSpec[]) =>
    lensExposure(rules, stock(), NO_BRIDGE, cats).exposed.map((l) => [l.subjectUuid, l.quantity]);

  it('splits a holding into loose and kit pieces, never past what is free', () => {
    expect(stock().map((s) => [s.holdingId, s.quantity, s.tag ?? null])).toEqual([
      [1, 1, null],
      [1, 1, KIT_CATEGORY],
      [2, 1, KIT_CATEGORY],
    ]);
  });

  it('kit pieces stay exposable until a rule names them', () => {
    expect(out([rule({})])).toEqual([['helmet', 2], ['pistol', 1]]);
    expect(out([rule({}), rule({ kind: 'exclude', subjectCategory: KIT_CATEGORY })])).toEqual([['helmet', 1]]);
    expect(out([rule({ subjectCategory: KIT_CATEGORY })])).toEqual([['helmet', 1], ['pistol', 1]]);
  });

  it('a budget spends loose pieces first, and a break on kits leaves loose stock in the chain', () => {
    const traceOf = (rules: LensRuleSpec[]) =>
      lensExposure(rules, stock(), NO_BRIDGE, cats)
        .trace.filter((t) => t.row.subjectUuid === 'helmet')
        .map((t) => [t.row.tag ?? null, t.steps.some((s) => s.action === 'exposed' && s.quantity > 0)]);
    expect(traceOf([rule({ subjectUuids: ['helmet'], maxQuantity: 1 })])).toEqual([[null, true], [KIT_CATEGORY, false]]);
    expect(
      traceOf([rule({ kind: 'exclude', subjectCategory: KIT_CATEGORY, final: true }), rule({})]),
    ).toEqual([[null, true], [KIT_CATEGORY, false]]);
  });

  it('counts a kit line by its link, an away line by the identical piece at the kit place, a loose line never', () => {
    const kits = [{ id: 'stored', location_uuid: 'loc' }, { id: 'worn', location_uuid: null }];
    const slot = (kit_id: string, item_uuid: string, holding_id: number | null, quality: number | null, from_stash: boolean) =>
      ({ kit_id, item_uuid, holding_id, quality, from_stash });
    const held = [
      holding(1, 'helmet', 883, 2),
      holding(2, 'pistol', 963, 1),
      holding(3, 'core', 700, 1, { location_uuid: 'elsewhere' }),
      holding(4, 'core', 500, 1),
    ];
    const by = kittedByHolding(
      kits,
      [
        slot('stored', 'helmet', 1, 883, true), // linked
        slot('stored', 'pistol', null, 963, true), // away, an identical piece is here
        slot('stored', 'core', null, 700, true), // away, the piece is somewhere else
        slot('stored', 'core', null, 500, false), // loose pick: nothing tracked
        slot('worn', 'helmet', 1, 883, true), // worn is a claim, not a kit listing
      ],
      held,
    );
    expect([...by]).toEqual([[1, 1], [2, 1]]);
  });

  it('labels and offers the subject only where kits are known', () => {
    expect(itemCategoryLabel(KIT_CATEGORY)).toBe('Stored kits');
    const rows = [{ type: 'Armor', subtype: 'Helmet' }];
    expect(itemCategoryOptions(rows, true)[0].key).toBe(KIT_CATEGORY);
    expect(itemCategoryOptions(rows).some((o) => o.key === KIT_CATEGORY)).toBe(false);
  });

  it('the lines count kit pieces among the free ones', () => {
    const rows = [{ key: 'h', itemUuid: 'helmet', quality: 883, count: 3 } as StashRow];
    expect(stashLensLines(rows, stock(), []).map((l) => [l.held, l.inUse, l.inKits])).toEqual([[2, 1, 1]]);
  });
});

describe('stashLensLines', () => {
  const stashRow = (itemUuid: string, quality: number, count: number): StashRow =>
    ({ key: `${itemUuid}|${quality}`, itemUuid, quality, count, name: itemUuid, type: 'Armor', subtype: 'Helmet',
       ingredients: [], primeStat: null, entries: [], patches: [] } as unknown as StashRow);

  it('per row: free, exposed and in use', () => {
    const rows = [stashRow('helmet', 883, 3), stashRow('pistol', 963, 1)];
    const stock = stashLensStock(
      [holding(1, 'helmet', 883, 3), holding(2, 'pistol', 963, 1)],
      new Map([[1, 1], [2, 1]]),
      ITEMS,
    );
    const exposure = lensExposure([expose({ maxQuantity: 1 })], stock, NO_BRIDGE);
    expect(stashLensLines(rows, stock, exposure.exposed).map((l) => [l.row.itemUuid, l.held, l.exposed, l.inUse])).toEqual([
      ['helmet', 2, 1, 1],
      ['pistol', 0, 0, 1],
    ]);
  });
});

describe('what others see of a crafted piece', () => {
  it('stats as text, never the slot quality', () => {
    const stats = sharedStatsOf({
      primeStat: { name: 'Damage reduction', pct: '+45%' },
      ingredients: [
        { slotOrdinal: 0, propName: 'Damage reduction', tier: 'primary', quality: 907, valuePct: '+30%' },
        { slotOrdinal: 1, propName: null, tier: 'other', quality: 500, valuePct: null },
      ],
    } as never);
    expect(stats).toEqual({
      prime: { name: 'Damage reduction', pct: '+45%' },
      lines: [{ name: 'Damage reduction', pct: '+30%' }],
    });
    expect(JSON.stringify(stats)).not.toContain('907');
    expect(statsText(stats)).toBe('+45% Damage reduction');
  });

  it('nothing known is null, and reads as nothing', () => {
    expect(sharedStatsOf({ primeStat: null, ingredients: [] })).toBeNull();
    expect(statsText(null)).toBe('');
  });
});

describe('parseSharedStats — stats another client wrote', () => {
  const line = { name: 'Damage', pct: '+18.8%' };

  it('what this app writes comes back as it was', () => {
    const plain = { prime: line, lines: [{ name: 'Fire rate', pct: '+5.66%' }] };
    expect(parseSharedStats(plain)).toEqual(plain);
    const set = {
      prime: null,
      lines: [],
      set: { name: 'Night kit', pieces: [{ item_uuid: 'a', quality: 900, stats: plain }, { item_uuid: 'b', quality: null }] },
    };
    expect(parseSharedStats(set)).toEqual(set);
    expect(sameSharedStats(parseSharedStats(set), set)).toBe(true);
    expect(parseSharedStats(null)).toBeNull();
  });

  it('a shape it could not have written is no stats at all, and never throws downstream', () => {
    const bad: unknown[] = [
      {}, // the audit's case A reads as "no lines"
      { set: { name: 'x' } }, // case B: a set with no pieces
      { prime: { name: {}, pct: '1' }, lines: [] },
      { prime: null, lines: 'many' },
      { prime: null, lines: [{ name: 'a' }] },
      { prime: null, lines: [], set: { name: 1, pieces: [] } },
      { prime: null, lines: [], set: { name: 'x', pieces: [{ quality: 1 }] } },
      { prime: null, lines: [], set: { name: 'x', pieces: [{ item_uuid: 'a', quality: 'high' }] } },
      [], 'text', 7,
    ];
    for (const b of bad) {
      const parsed = parseSharedStats(b);
      // whatever comes out is safe to render and to compare
      expect(() => statsText(parsed)).not.toThrow();
      expect(() => sameSharedStats(parsed, parsed)).not.toThrow();
      expect(typeof statsText(parsed)).toBe('string');
    }
    expect(parseSharedStats({})).toEqual({ prime: null, lines: [] });
    expect(parseSharedStats({ set: { name: 'x' } })).toBeNull();
  });

  it('a set inside a piece is refused, and unknown keys do not survive', () => {
    const nested = { prime: null, lines: [], set: { name: 'x', pieces: [] } };
    expect(parseSharedStats({ prime: null, lines: [], set: { name: 'o', pieces: [{ item_uuid: 'a', quality: 1, stats: nested }] } })).toEqual({
      prime: null,
      lines: [],
      set: { name: 'o', pieces: [{ item_uuid: 'a', quality: 1 }] },
    });
    expect(parseSharedStats({ prime: line, lines: [], extra: '<b>', __proto__: { x: 1 } })).toEqual({ prime: line, lines: [] });
  });
});
