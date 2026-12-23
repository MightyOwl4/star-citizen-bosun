/**
 * 051: Stash sets — a named list of lines, complete only where every
 * piece is free at one place; what a set craft leaves behind.
 */
import { describe, expect, it } from 'vitest';
import { lensExposure, type LensRuleSpec } from '@/lib/lensExposure';
import { KIT_CATEGORY, SET_CATEGORY, setStashRow, sharedStatsOf, sameSharedStats, stockOfUnits } from '@/lib/stashLens';
import type { StashRow } from '@/lib/stash';
import {
  adoptCraftedSet, inSetsByLine, setQuality, standSets, suggestSetName, uniqueSetName,
  type FreeUnits, type StashSet,
} from '@/lib/stashSets';

const unit = (holdingId: number, itemUuid: string, quality: number | null, locationUuid: string, loose: number, kit = 0): FreeUnits =>
  ({ holdingId, itemUuid, quality, locationUuid, loose, kit });
const SUIT: StashSet = {
  id: 'set-suit',
  name: 'Morozov suit',
  pieces: [{ itemUuid: 'helmet', quality: 883 }, { itemUuid: 'core', quality: 883 }, { itemUuid: 'arms', quality: 883 }],
};

describe('standSets', () => {
  it('a set is complete only where every piece sits together; the scarcest piece decides', () => {
    const units = [
      unit(1, 'helmet', 883, 'a18', 3),
      unit(2, 'core', 883, 'a18', 2),
      unit(3, 'arms', 883, 'a18', 5),
      // scattered: a helmet and arms at Lorville make no suit
      unit(4, 'helmet', 883, 'lorville', 1),
      unit(5, 'arms', 883, 'lorville', 1),
      // another quality is another line
      unit(6, 'core', 910, 'lorville', 4),
    ];
    const { standings, taken } = standSets([SUIT], units);
    expect(standings[0].complete).toBe(2);
    expect(standings[0].quality).toBe(883);
    expect(standings[0].places).toEqual([
      { locationUuid: 'a18', complete: 2, kit: 0, have: [3, 2, 5], anchorHoldingId: 1 },
      { locationUuid: 'lorville', complete: 0, kit: 0, have: [1, 0, 1], anchorHoldingId: 4 },
    ]);
    expect([...taken]).toEqual([[1, { loose: 2, kit: 0 }], [2, { loose: 2, kit: 0 }], [3, { loose: 2, kit: 0 }]]);
    expect([...inSetsByLine(units, taken)]).toEqual([['helmet|883', 2], ['core|883', 2], ['arms|883', 2]]);
  });

  it('loose units go into sets first; a set that needs a kit piece says so', () => {
    const units = [unit(1, 'helmet', 883, 'a18', 1, 1), unit(2, 'core', 883, 'a18', 2), unit(3, 'arms', 883, 'a18', 2)];
    const { standings, taken } = standSets([SUIT], units);
    expect(standings[0].places[0]).toMatchObject({ complete: 2, kit: 1 });
    expect(taken.get(1)).toEqual({ loose: 1, kit: 1 });
  });

  it('a list of one piece is no set', () => {
    const lonely = { id: 's', name: 'x', pieces: [{ itemUuid: 'helmet', quality: 883 }] };
    expect(standSets([lonely], [unit(1, 'helmet', 883, 'a18', 3)]).standings[0]).toMatchObject({ complete: 0, places: [] });
  });

  it('a mixed set has no quality of its own', () => {
    expect(setQuality({ ...SUIT, pieces: [...SUIT.pieces, { itemUuid: 'legs', quality: 910 }] })).toBeNull();
    expect(setQuality({ ...SUIT, pieces: SUIT.pieces.map((p) => ({ ...p, quality: null })) })).toBeNull();
  });
});

describe('sets on the lens shelf', () => {
  const units = [
    unit(1, 'helmet', 883, 'a18', 3),
    unit(2, 'core', 883, 'a18', 2, 1),
    unit(3, 'arms', 883, 'a18', 3),
  ];
  const stock = () => stockOfUnits(units, standSets([SUIT], units));
  const cats = new Map([['helmet', 'item:Armor/Helmet'], ['core', 'item:Armor/Torso'], ['arms', 'item:Armor/Arms'], [SUIT.id, SET_CATEGORY]]);
  const rule = (over: Partial<LensRuleSpec>): LensRuleSpec => ({
    kind: 'include', subjectUuids: null, subjectCategory: null, qualityMin: null, qualityMax: null,
    maxQuantity: null, ...over,
  });
  const out = (rules: LensRuleSpec[]) =>
    lensExposure(rules, stock(), new Map(), cats).exposed.map((l) => [l.subjectUuid, l.quality, l.quantity]);

  it('complete sets leave their piece rows and stand as rows of the set', () => {
    // 3 complete: two from loose units, the third needs the kit-listed core
    expect(stock().map((s) => [s.subjectUuid, s.quantity, s.tag ?? null, s.holdingId])).toEqual([
      [SUIT.id, 2, null, 1],
      [SUIT.id, 1, KIT_CATEGORY, 1],
    ]);
  });

  it('item and type rules see spares only; a set leaves by its own name, All sets, or everything', () => {
    const spare = [...units, unit(9, 'helmet', 883, 'a18', 0)];
    spare[0] = unit(1, 'helmet', 883, 'a18', 5);
    const s = stockOfUnits(spare, standSets([SUIT], spare));
    const run = (rules: LensRuleSpec[]) =>
      lensExposure(rules, s, new Map(), cats).exposed.map((l) => [l.subjectUuid, l.quantity]);
    expect(run([rule({ subjectCategory: 'item:Armor' })])).toEqual([['helmet', 2]]);
    expect(run([rule({ subjectUuids: [SUIT.id], maxQuantity: 2 })])).toEqual([[SUIT.id, 2]]);
    expect(run([rule({ subjectCategory: SET_CATEGORY })])).toEqual([[SUIT.id, 3]]);
    expect(run([rule({})])).toEqual([['helmet', 2], [SUIT.id, 3]]);
  });

  it('a set carries its shared quality into a window, and answers to Stored kits', () => {
    expect(out([rule({ subjectCategory: SET_CATEGORY, qualityMin: 900 })])).toEqual([]);
    expect(out([rule({ subjectCategory: SET_CATEGORY, qualityMin: 800 })])).toEqual([[SUIT.id, 883, 3]]);
    expect(out([rule({}), rule({ kind: 'exclude', subjectCategory: KIT_CATEGORY })])).toEqual([[SUIT.id, 883, 2]]);
  });

  it('the set row names its pieces with their stats, and the stats compare by content', () => {
    const { standings } = standSets([SUIT], units);
    const pieceRow = (itemUuid: string, name: string): StashRow =>
      ({
        key: `${itemUuid}|883`, itemUuid, name, quality: 883, count: 3, entries: [], ingredients: [],
        primeStat: itemUuid === 'helmet' ? { name: 'Damage reduction', pct: '+45%' } : null,
      }) as unknown as StashRow;
    const row = setStashRow(standings[0], [pieceRow('helmet', 'Morozov Helmet'), pieceRow('core', 'Morozov Core')]);
    expect(row).toMatchObject({ key: `${SUIT.id}|883`, itemUuid: SUIT.id, name: 'Morozov suit', count: 3, type: 'Set' });
    expect(row.entries).toEqual([{ holdingId: 1, locationUuid: 'a18', quantity: 3 }]);
    const stats = sharedStatsOf(row)!;
    expect(stats.set).toEqual({
      name: 'Morozov suit',
      pieces: [
        { item_uuid: 'helmet', quality: 883, stats: { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [] } },
        { item_uuid: 'core', quality: 883 },
        { item_uuid: 'arms', quality: 883 },
      ],
    });
    // jsonb round trip reorders keys; a rename or a changed piece is a real difference
    expect(sameSharedStats(stats, JSON.parse(JSON.stringify(stats)))).toBe(true);
    expect(sameSharedStats(stats, { ...stats, set: { ...stats.set!, name: 'Renamed' } })).toBe(false);
    expect(sameSharedStats(stats, { ...stats, set: { ...stats.set!, pieces: stats.set!.pieces.slice(1) } })).toBe(false);
    expect(sameSharedStats(stats, { prime: null, lines: [] })).toBe(false);
  });
});

describe('what a set craft leaves behind', () => {
  const crafted = [{ itemUuid: 'helmet', quality: 883 }, { itemUuid: 'core', quality: 883 }, { itemUuid: 'helmet', quality: 883 }];

  it('a set of the crafted lines, once', () => {
    expect(adoptCraftedSet([], crafted, 'Morozov')).toEqual({
      name: 'Morozov',
      pieces: [{ itemUuid: 'helmet', quality: 883 }, { itemUuid: 'core', quality: 883 }],
    });
  });

  it('nothing when the lines are a set already, or another set lists one of them', () => {
    expect(adoptCraftedSet([SUIT], crafted, 'Morozov')).toBeNull();
    const other = { id: 'o', name: 'Other', pieces: [{ itemUuid: 'core', quality: 883 }, { itemUuid: 'legs', quality: 883 }] };
    expect(adoptCraftedSet([other], crafted, 'Morozov')).toBeNull();
    expect(adoptCraftedSet([], crafted.slice(0, 1), 'Morozov')).toBeNull();
  });

  it('names: unique among the sets, suggested from what the pieces share', () => {
    expect(uniqueSetName([SUIT], 'morozov suit')).toBe('morozov suit (2)');
    expect(uniqueSetName([SUIT], '  ')).toBe('Set');
    expect(suggestSetName(['Morozov-SH Helmet Brushed', 'Morozov-SH Core Brushed'])).toBe('Morozov-SH Brushed');
    expect(suggestSetName(['P4-AR Rifle', 'Gamma Scope'])).toBe('P4-AR Rifle');
  });
});

describe('what a take does to the sets at a place', () => {
  const row = (id: number, itemUuid: string, available: number, take: number, quality: number | null = 883) =>
    ({ id, itemUuid, quality, available, take });

  it('counts the whole sets a take carries and the ones it breaks', async () => {
    const { setTakeImpact } = await import('@/lib/stashSets');
    const rows = (h: number, c: number, a: number) => [row(1, 'helmet', 3, h), row(2, 'core', 3, c), row(3, 'arms', 4, a)];
    const impact = (h: number, c: number, a: number) => {
      const [i] = setTakeImpact([SUIT], rows(h, c, a));
      return [i.before, i.whole, i.broken];
    };
    expect(impact(0, 0, 0)).toEqual([3, 0, 0]);
    // two whole suits leave one
    expect(impact(2, 2, 2)).toEqual([3, 2, 0]);
    // a helmet alone breaks one suit; a spare arm breaks none
    expect(impact(1, 0, 0)).toEqual([3, 0, 1]);
    expect(impact(0, 0, 1)).toEqual([3, 0, 0]);
    // two suits and one more helmet: two whole, the third broken
    expect(impact(3, 2, 2)).toEqual([3, 2, 1]);
    expect(setTakeImpact([SUIT], rows(0, 0, 0))[0].rowIds).toEqual([1, 2, 3]);
  });

  it('names only sets complete among the rows', async () => {
    const { setTakeImpact } = await import('@/lib/stashSets');
    expect(setTakeImpact([SUIT], [row(1, 'helmet', 3, 1), row(2, 'core', 3, 0)])).toEqual([]);
    expect(setTakeImpact([SUIT], [row(1, 'helmet', 3, 1), row(2, 'core', 0, 0), row(3, 'arms', 2, 0)])).toEqual([]);
    expect(setTakeImpact([SUIT], [row(1, 'helmet', 3, 1), row(2, 'core', 3, 0), row(3, 'arms', 2, 0, 910)])).toEqual([]);
  });
});

describe('wholeSetsOf (070)', () => {
  const suit = { id: 's1', name: 'Woodland suit', pieces: [{ itemUuid: 'helm', quality: 900 }, { itemUuid: 'core', quality: 900 }] };
  const other = { id: 's2', name: 'Desert suit', pieces: [{ itemUuid: 'helm', quality: 500 }, { itemUuid: 'legs', quality: 500 }] };
  const line = (itemUuid: string | null, quality: number | null, take: number) => ({ itemUuid, quality, take });

  it('names the set when the lines are exactly N whole copies of it', async () => {
    const { wholeSetsOf } = await import('@/lib/stashSets');
    expect(wholeSetsOf([suit, other], [line('core', 900, 1), line('helm', 900, 1)])).toEqual({ name: 'Woodland suit', count: 1 });
    expect(wholeSetsOf([suit, other], [line('helm', 900, 3), line('core', 900, 3)])).toEqual({ name: 'Woodland suit', count: 3 });
  });

  it('is no set with a piece missing, an extra line, uneven counts, another quality, or two kinds of set', async () => {
    const { wholeSetsOf } = await import('@/lib/stashSets');
    expect(wholeSetsOf([suit], [line('helm', 900, 1)])).toBeNull();
    expect(wholeSetsOf([suit], [line('helm', 900, 1), line('core', 900, 1), line('gun', null, 1)])).toBeNull();
    expect(wholeSetsOf([suit], [line('helm', 900, 2), line('core', 900, 1)])).toBeNull();
    expect(wholeSetsOf([suit], [line('helm', 900, 1), line('core', 899, 1)])).toBeNull();
    expect(wholeSetsOf([suit], [line('helm', 900, 1), line(null, 900, 1)])).toBeNull();
    expect(
      wholeSetsOf([suit, other], [line('helm', 900, 1), line('core', 900, 1), line('helm', 500, 1), line('legs', 500, 1)]),
    ).toBeNull();
  });
});
