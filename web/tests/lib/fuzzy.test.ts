import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';

it('WORD_START_SCORE separates word-start matches from loose ones', () => {
  // filters must not surface Stileron for "iron"…
  expect(fuzzyScore('iron', 'Stileron')).toBeLessThan(WORD_START_SCORE);
  // …but prefix and word-start matches pass
  expect(fuzzyScore('iron', 'Iron')).toBeGreaterThanOrEqual(WORD_START_SCORE);
  expect(fuzzyScore('ice', 'Pressurized Ice')).toBeGreaterThanOrEqual(WORD_START_SCORE);
  expect(
    fuzzyFilter('iron', ['Iron', 'Stileron'], (n) => n, 8, WORD_START_SCORE),
  ).toEqual(['Iron']);
});

const names = [
  'Omnisky III Cannon',
  'Omnisky VI Cannon',
  'Agricium',
  'Hadanite',
  'Quantanium',
  'FS-9 LMG',
];

describe('fuzzyScore', () => {
  it('ranks prefix over substring over subsequence', () => {
    const prefix = fuzzyScore('omni', 'Omnisky III Cannon');
    const word = fuzzyScore('cannon', 'Omnisky III Cannon');
    const sub = fuzzyScore('oic', 'Omnisky III Cannon');
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(sub);
    expect(sub).toBeGreaterThan(0);
  });

  it('returns 0 for non-matches and empty queries', () => {
    expect(fuzzyScore('xyzq', 'Agricium')).toBe(0);
    expect(fuzzyScore('   ', 'Agricium')).toBe(0);
  });
});

describe('fuzzyFilter', () => {
  it('finds items despite partial input', () => {
    const hits = fuzzyFilter('omni', names, (n) => n);
    expect(hits).toContain('Omnisky III Cannon');
    expect(hits).toContain('Omnisky VI Cannon');
    expect(hits).not.toContain('Agricium');
  });

  it('returns nothing for an empty query', () => {
    expect(fuzzyFilter('', names, (n) => n)).toHaveLength(0);
  });
});
