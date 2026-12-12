import { describe, expect, it } from 'vitest';
import { combinedPower,
  baseHulls,
  blendWindowLabel,
  evidenceLine,
  isFlyableHull,
  matchScore,
  nearestEstimate,
  tierNotes,
  uexBracketFor,
} from '../src/domain.ts';
import type { EstimateRow, VehicleRow } from '../src/catalog.ts';

const hull = (name: string, slug: string, production_status = 'flight-ready') =>
  ({ name, slug, production_status }) as VehicleRow;

describe('wikelo collapse', () => {
  it('rejects variants by slug and by name, and non-flyables', () => {
    expect(isFlyableHull(hull('Cutter', 'drak-cutter'))).toBe(true);
    expect(isFlyableHull(hull('Cutter Collector', 'drak-cutter-collector'))).toBe(false);
    expect(isFlyableHull(hull('Cutter Wikelo Edition', 'drak-cutter-we'))).toBe(false);
    expect(isFlyableHull(hull("Syulen B'tala", 'gama-syulen-btala'))).toBe(false);
    expect(isFlyableHull(hull('Polaris', 'rsi-polaris', 'in-concept'))).toBe(false);
  });

  it('keeps one hull per name, preferring the shortest slug', () => {
    const hulls = baseHulls([
      hull('Cutter', 'drak-cutter-blue'),
      hull('Cutter', 'drak-cutter'),
      hull('Cutter Wikelo Edition', 'drak-cutter-we'),
    ]);
    expect(hulls).toHaveLength(1);
    expect(hulls[0].slug).toBe('drak-cutter');
  });
});

describe('matchScore', () => {
  it('ranks exact > startsWith > includes > none and ignores punctuation', () => {
    expect(matchScore('Quantanium', 'quantanium')).toBe(3);
    expect(matchScore('Quantanium', 'quant')).toBe(2);
    expect(matchScore('Raw Quantanium', 'quant')).toBe(1);
    expect(matchScore('Copper', 'quant')).toBe(0);
    expect(matchScore("Syulen B'tala", 'syulenbtala')).toBe(3);
  });

  it('refuses one-character probes', () => {
    expect(matchScore('Copper', 'c')).toBe(0);
  });
});

describe('uexBracketFor', () => {
  it('maps the documented boundaries', () => {
    const cases: [number, number][] = [
      [0, 0], [1, 1], [499, 1], [500, 2], [599, 2], [600, 3],
      [799, 4], [899, 5], [949, 6], [950, 7], [1000, 7],
    ];
    for (const [q, bracket] of cases) expect(uexBracketFor(q)).toBe(bracket);
  });
});

const estimate = (quality: number, operation: 'buy' | 'sell'): EstimateRow =>
  ({
    commodity_uuid: 'x',
    quality,
    operation,
    price_per_scu: quality,
    blend_window: 'week',
    game_version: '4.10',
    n_reliable: 3,
    n_unclassified: 0,
    n_storefront: 0,
    n_sold_out: 0,
    n_excluded: 0,
    spread: 0.1,
    unreliable: false,
    reason: null,
    computed_on: null,
    benchmark: null,
    benchmark_days: null,
    benchmark_patches: null,
    lifetime_listings: 1,
  }) as EstimateRow;

describe('nearestEstimate', () => {
  const list = [estimate(905, 'sell'), estimate(907, 'sell'), estimate(970, 'sell'), estimate(906, 'buy')];

  it('never crosses UEX brackets', () => {
    // bracket 3 (q600-699) holds no estimate: no answer, even though q905 exists
    expect(nearestEstimate(list, 650, 'sell')).toBeNull();
    // q949 (bracket 6) ignores the numerically closer q970 (bracket 7)
    expect(nearestEstimate(list, 949, 'sell')?.quality).toBe(907);
  });

  it('answers within the bracket, tie going to the higher quality', () => {
    expect(nearestEstimate(list, 906, 'sell')?.quality).toBe(907);
    expect(nearestEstimate(list, 905, 'sell')?.quality).toBe(905);
    expect(nearestEstimate(list, 960, 'sell')?.quality).toBe(970);
  });

  it('filters by operation', () => {
    expect(nearestEstimate(list, 906, 'buy')?.quality).toBe(906);
  });
});

describe('estimate presentation', () => {
  it('labels benchmark windows with their span', () => {
    const e = { ...estimate(900, 'sell'), blend_window: 'benchmark', benchmark_days: 40, benchmark_patches: 3 } as EstimateRow;
    expect(blendWindowLabel(e)).toBe('long-term benchmark: 40 days across 3 patches');
  });

  it('builds the Trade-view evidence line', () => {
    const e = { ...estimate(900, 'sell'), n_reliable: 5, n_unclassified: 1, n_storefront: 1, n_sold_out: 2, n_excluded: 4 } as EstimateRow;
    expect(evidenceLine(e)).toBe('6 listings (5 reliable) · 1 storefront · 2 sold-out · 1 other ignored');
  });
});

describe('craft outcome math', () => {
  const seg = { start_quality: 0, end_quality: 950, modifier_at_start: 0.9, modifier_at_end: 1.1 };

  it('interpolates linearly and clamps outside the segment', async () => {
    const { modifierAt, evaluatePiecewise } = await import('../src/domain.ts');
    expect(modifierAt(seg, 0)).toBeCloseTo(0.9);
    expect(modifierAt(seg, 950)).toBeCloseTo(1.1);
    expect(modifierAt(seg, 475)).toBeCloseTo(1.0);
    expect(modifierAt(seg, 1000)).toBeCloseTo(1.1); // clamped
    expect(evaluatePiecewise([], 500)).toBeNull();
    expect(evaluatePiecewise([seg], 500)).toBeCloseTo(0.9 + (500 / 950) * 0.2);
  });

  it('predictedPercent matches the maintainer calibration (Helix II ≈ 30%)', async () => {
    const { predictedPercent } = await import('../src/domain.ts');
    const avg = (958 + 797 + 500) / 3; // copper, sadaryx, dismantle-grade iron
    expect(predictedPercent(avg)).toBeGreaterThan(29.5);
    expect(predictedPercent(avg)).toBeLessThan(31);
    expect(predictedPercent(1000)).toBe(40); // theoretical ceiling
    // 33% needs an average around 825 — nowhere near q330 inputs
    expect(predictedPercent(825)).toBeCloseTo(33);
  });
});

describe('tierNotes', () => {
  it('annotates the q0 shop and q500 dismantle outliers', () => {
    const notes = tierNotes([
      { material_uuid: 'x', tier_index: -2, quality_value: 0, bracket_min: 0, bracket_max: 0, kind: 'shop' },
      { material_uuid: 'x', tier_index: -1, quality_value: 500, bracket_min: 500, bracket_max: 500, kind: 'dismantle' },
      { material_uuid: 'x', tier_index: 0, quality_value: 300, bracket_min: 1, bracket_max: 499, kind: 'gradation' },
    ]);
    expect(notes[0].note).toMatch(/shop-bought/);
    expect(notes[1].note).toMatch(/INPUT qualities/);
    expect(notes[2].note).toBeUndefined();
  });
});

describe('combinedPower', () => {
  const two = (output: number, size: number) => combinedPower([{ output, size }, { output, size }]);
  it('one plant gives its full output', () => {
    expect(combinedPower([{ output: 23, size: 3 }])).toBe(23);
  });
  it('two plants do not sum — the wiki ship totals and two in-game reads', () => {
    expect(two(18, 2)).toBe(22); // M80, Zeus ES, Corsair
    expect(two(20, 2)).toBe(24); // Retaliator; a player's read
    expect(two(21, 2)).toBe(26); // M80 with two stock JS-400, read in game (10.5 rounds up)
    expect(two(23, 3)).toBe(30); // Carrack, C2
    expect(two(24, 3)).toBe(30); // Hammerhead, Redeemer
    expect(two(29, 4)).toBe(38); // Idris-P
  });
  it('ignores a dead plant and answers null for none', () => {
    expect(combinedPower([{ output: 18, size: 2 }, { output: 0, size: 2 }])).toBe(18);
    expect(combinedPower([])).toBeNull();
  });
});
