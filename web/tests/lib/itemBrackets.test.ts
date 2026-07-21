import { describe, expect, it } from 'vitest';

import { ITEM_BRACKETS, bracketFor } from '../../src/lib/itemBrackets';

describe('ITEM_BRACKETS', () => {
  it('tiles 0–1000 with no gaps or overlaps, ascending', () => {
    let expectedMin = 0;
    for (const b of ITEM_BRACKETS) {
      expect(b.min).toBe(expectedMin);
      expect(b.max).toBeGreaterThanOrEqual(b.min);
      expectedMin = b.max + 1;
    }
    expect(expectedMin).toBe(1001);
  });

  it('maps 1:1 onto UEX quality tiers 1–7', () => {
    expect(ITEM_BRACKETS.map((b) => b.uexTier)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('bracketFor', () => {
  it('places boundary values in the right band', () => {
    expect(bracketFor(0).label).toBe('≤499');
    expect(bracketFor(499).label).toBe('≤499');
    expect(bracketFor(500).label).toBe('500–599');
    expect(bracketFor(899).label).toBe('800–899');
    expect(bracketFor(900).label).toBe('900–949');
    expect(bracketFor(949).label).toBe('900–949');
    expect(bracketFor(950).label).toBe('950+');
    expect(bracketFor(1000).label).toBe('950+');
  });

  it('treats unspecified quality as the q500 loot default', () => {
    expect(bracketFor(null).label).toBe('500–599');
  });
});
