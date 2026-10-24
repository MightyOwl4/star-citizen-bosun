import { round3, formatQty } from '@/lib/quantity';

describe('round3', () => {
  it('keeps three decimals exactly (a pledgeable box)', () => {
    expect(round3(0.682)).toBe(0.682);
    expect(round3(1.239)).toBe(1.239);
  });

  it('clears accumulated float dust', () => {
    expect(round3(0.42 + 0.43 + 5 + 25.21)).toBe(31.06);
    expect(round3(1.2399999999999998)).toBe(1.24);
  });

  it('is a fixed point of itself (reconciler diff invariant)', () => {
    for (const n of [0.001, 0.682, 31.06, 1000.125]) {
      expect(round3(round3(n))).toBe(round3(n));
    }
  });
});

describe('formatQty', () => {
  it('prints without trailing dust', () => {
    expect(formatQty(31.060000000000002)).toBe('31.06');
    expect(formatQty(0.682)).toBe('0.682');
  });
});
