import { describe, expect, it } from 'vitest';
import { averageQuality, formatQualityRange, matchesPreset } from '@/lib/presetQuality';
import type { PresetValue } from '@/lib/api/presets';

const v = (min: number, max: number | null = null): PresetValue => ({ min, max });

describe('averageQuality', () => {
  it('is the plain mean of all slots', () => {
    expect(averageQuality([v(700), v(800), v(900)])).toEqual({ min: 800, max: 800 });
  });

  it('averages range bounds independently, precise counts as both', () => {
    expect(averageQuality([v(600, 800), v(700)])).toEqual({ min: 650, max: 750 });
  });

  it('is null with no slots', () => {
    expect(averageQuality([])).toBeNull();
  });
});

describe('formatQualityRange', () => {
  it('collapses equal bounds', () => {
    expect(formatQualityRange({ min: 652, max: 652 })).toBe('q652');
    expect(formatQualityRange({ min: 600, max: 740 })).toBe('q600–740');
  });
});

describe('matchesPreset', () => {
  const preset = {
    mode: 'range' as const,
    values: new Map([
      [0, v(600, 800)],
      [1, v(700, 700)],
    ]),
  };

  it('matches identical state', () => {
    expect(
      matchesPreset('range', [[0, { min: 600, max: 800 }], [1, { min: 700, max: 700 }]], preset),
    ).toBe(true);
  });

  it('differs on any bound, mode, or slot set', () => {
    expect(
      matchesPreset('range', [[0, { min: 600, max: 790 }], [1, { min: 700, max: 700 }]], preset),
    ).toBe(false);
    expect(
      matchesPreset('precise', [[0, { min: 600, max: 600 }], [1, { min: 700, max: 700 }]], preset),
    ).toBe(false);
    expect(matchesPreset('range', [[0, { min: 600, max: 800 }]], preset)).toBe(false);
  });

  it('precise presets ignore the max side of current values', () => {
    const precise = { mode: 'precise' as const, values: new Map([[0, v(750)]]) };
    expect(matchesPreset('precise', [[0, { min: 750, max: 750 }]], precise)).toBe(true);
    expect(matchesPreset('precise', [[0, { min: 700, max: 700 }]], precise)).toBe(false);
  });
});
