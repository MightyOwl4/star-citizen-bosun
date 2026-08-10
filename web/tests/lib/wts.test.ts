import { describe, expect, it } from 'vitest';

import { buildWtsText, type WtsRow } from '../../src/lib/wts';

const row = (
  name: string,
  unit: 'scu' | 'count',
  cells: Array<[tier: number, quality: number, qty: number, reserved?: number]>,
): WtsRow => {
  const perTier = Array.from({ length: 8 }, () => null) as Array<
    { quantity: number; qualityValue: number | null; reserved?: number } | null
  >;
  for (const [t, quality, qty, reserved] of cells) {
    perTier[t] = { quantity: qty, qualityValue: quality, reserved };
  }
  return { name, unit, perTier };
};

describe('buildWtsText', () => {
  it('renders the user format: best quality first, per-unit suffixes', () => {
    const text = buildWtsText(
      [
        row('Stileron (Metal)', 'scu', [[5, 874, 2.5], [6, 947, 0.8]]),
        row('Iron', 'scu', [[6, 907, 0.3]]),
        row('Hadanite', 'count', [[7, 959, 5]]),
      ],
      { bold: false },
    );
    expect(text).toBe(
      'WTS\n' +
        'Stileron - q947/0.8scu; q874/2.5scu\n' +
        'Iron - q907/0.3scu\n' +
        'Hadanite - q959/5pcs',
    );
  });

  it('bolds qualities with Discord markdown when asked', () => {
    const text = buildWtsText([row('Iron', 'scu', [[6, 907, 0.3]])], { bold: true });
    expect(text).toBe('WTS\nIron - **q907**/0.3scu');
  });

  it('never advertises reserved stock and drops emptied lines', () => {
    const text = buildWtsText(
      [
        row('Iron', 'scu', [[6, 907, 1, 0.4], [7, 1000, 2, 2]]),
        row('Tin', 'scu', [[4, 700, 1, 1]]),
      ],
      { bold: false },
    );
    expect(text).toBe('WTS\nIron - q907/0.6scu');
  });

  it('returns empty text when nothing is sellable', () => {
    expect(buildWtsText([row('Tin', 'scu', [[4, 700, 1, 1]])], { bold: true })).toBe('');
  });
});
