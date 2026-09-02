import { describe, expect, it } from 'vitest';
import { facetMatches, facetOptions, MISSING, type FacetDef } from '@/lib/facets';

interface Row {
  type: string;
  sub: string;
  grade: string;
}

const DEFS: Array<FacetDef<Row>> = [
  { key: 'type', all: 'all types', get: (r) => r.type },
  { key: 'sub', all: 'all subtypes', get: (r) => r.sub },
  { key: 'grade', all: 'all grades', get: (r) => r.grade },
];

const ROWS: Row[] = [
  { type: 'Armor', sub: 'Torso', grade: MISSING },
  { type: 'Armor', sub: 'Legs', grade: MISSING },
  { type: 'Clothing', sub: 'Legs', grade: MISSING },
  { type: 'Ship Component', sub: 'Cooler', grade: 'A' },
  { type: 'Ship Component', sub: 'Shield', grade: 'B' },
];

describe('facetOptions', () => {
  it('offers everything when nothing is selected', () => {
    const o = facetOptions(ROWS, DEFS, {});
    expect(o.get('type')).toEqual(['Armor', 'Clothing', 'Ship Component']);
    expect(o.get('sub')).toEqual(['Cooler', 'Legs', 'Shield', 'Torso']);
    expect(o.get('grade')).toEqual(['A', 'B']); // MISSING never an option
  });

  it('narrows children by the selected parent', () => {
    const o = facetOptions(ROWS, DEFS, { type: 'Armor' });
    expect(o.get('sub')).toEqual(['Legs', 'Torso']);
    // grade has no values under Armor → callers disable the control
    expect(o.get('grade')).toEqual([]);
  });

  it('narrows the parent by a selected child', () => {
    // Torso implies Armor: the type list collapses to it
    expect(facetOptions(ROWS, DEFS, { sub: 'Torso' }).get('type')).toEqual(['Armor']);
    // an ambiguous child keeps every parent it appears under
    expect(facetOptions(ROWS, DEFS, { sub: 'Legs' }).get('type')).toEqual([
      'Armor',
      'Clothing',
    ]);
  });

  it('a facet never narrows its own options', () => {
    const o = facetOptions(ROWS, DEFS, { type: 'Armor' });
    expect(o.get('type')).toEqual(['Armor', 'Clothing', 'Ship Component']);
  });

  it('keeps a stale current value renderable', () => {
    const o = facetOptions(ROWS, DEFS, { type: 'Armor', grade: 'A' });
    expect(o.get('grade')).toEqual(['A']);
  });

  it('honors a custom sort', () => {
    const defs: Array<FacetDef<{ size: string }>> = [
      { key: 'size', all: 'all sizes', get: (r) => r.size, sort: (a, b) => Number(a) - Number(b) },
    ];
    const rows = [{ size: '10' }, { size: '2' }, { size: '1' }];
    expect(facetOptions(rows, defs, {}).get('size')).toEqual(['1', '2', '10']);
  });
});

describe('facetMatches', () => {
  it('applies every active facet and ignores empty ones', () => {
    const values = { type: 'Ship Component', sub: '', grade: 'A' };
    expect(facetMatches(ROWS[3], DEFS, values)).toBe(true);
    expect(facetMatches(ROWS[4], DEFS, values)).toBe(false); // grade B
    expect(facetMatches(ROWS[0], DEFS, values)).toBe(false); // wrong type
  });
});

describe('multi-valued facets', () => {
  interface MRow {
    name: string;
    mats: string[];
  }
  const defs: Array<FacetDef<MRow>> = [
    { key: 'name', all: 'all', get: (r) => r.name },
    { key: 'mat', all: 'all materials', get: (r) => r.mats[0] ?? MISSING, values: (r) => r.mats },
  ];
  const rows: MRow[] = [
    { name: 'core', mats: ['Stileron', 'Aslarite'] },
    { name: 'helmet', mats: ['Ouratite'] },
    { name: 'bag', mats: [] },
  ];
  it('a row offers all of its values and matches on any one of them', () => {
    expect(facetOptions(rows, defs, {}).get('mat')).toEqual(['Aslarite', 'Ouratite', 'Stileron']);
    expect(facetMatches(rows[0], defs, { mat: 'Aslarite' })).toBe(true);
    expect(facetMatches(rows[1], defs, { mat: 'Aslarite' })).toBe(false);
    expect(facetMatches(rows[2], defs, { mat: 'Aslarite' })).toBe(false);
    expect(facetOptions(rows, defs, { mat: 'Stileron' }).get('name')).toEqual(['core']);
  });
});
