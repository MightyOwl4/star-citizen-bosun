/** 043 rule 4: a hand-over names the boxes that cover the pledge */
import { describe, expect, it } from 'vitest';
import { boxesCovering } from '@/lib/freeOf';

const box = (capacity: number, fill: number, count = 1) => ({ capacity, fill, count });

describe('boxesCovering', () => {
  it('a 0.682 pledge backed by a 1 SCU box at 0.682 is that box', () => {
    expect(boxesCovering([box(1, 1, 2), box(1, 0.682)], 0.682)).toEqual([box(1, 0.682)]);
  });

  it('a 0.5 pledge takes the partial over a full box when its excess is smaller', () => {
    expect(boxesCovering([box(1, 1, 2), box(1, 0.682)], 0.5)).toEqual([box(1, 0.682)]);
    expect(boxesCovering([box(1, 1, 2)], 0.5)).toEqual([box(1, 1)]);
  });

  it('nothing covers a pledge the boxes cannot back', () => {
    expect(boxesCovering([box(1, 0.5)], 2)).toEqual([]);
    expect(boxesCovering([], 1)).toEqual([]);
  });
});
