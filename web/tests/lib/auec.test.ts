import { formatAuec, formatAuecShort, parseAuec } from '@/lib/auec';

describe('formatAuec', () => {
  it('shortens with M and k, trimming noise', () => {
    expect(formatAuec(2_500_000)).toBe('2.5M');
    expect(formatAuec(29_211_268)).toBe('29.21M');
    expect(formatAuec(1_000_000)).toBe('1M');
    expect(formatAuec(800_000)).toBe('800k');
    expect(formatAuec(137_333)).toBe('137.3k');
    expect(formatAuec(1_000)).toBe('1k');
    expect(formatAuec(640)).toBe('640');
    expect(formatAuec(0)).toBe('0');
  });
});

describe('parseAuec', () => {
  it('accepts shorthand, plain, and grouped numbers', () => {
    expect(parseAuec('2.5M')).toBe(2_500_000);
    expect(parseAuec('2.5m')).toBe(2_500_000);
    expect(parseAuec('800k')).toBe(800_000);
    expect(parseAuec('800K')).toBe(800_000);
    expect(parseAuec('1,234,567')).toBe(1_234_567);
    expect(parseAuec(' 150000 ')).toBe(150_000);
    expect(parseAuec('0')).toBe(0);
  });

  it('rejects junk', () => {
    expect(parseAuec('')).toBeNull();
    expect(parseAuec('abc')).toBeNull();
    expect(parseAuec('2.5G')).toBeNull();
    expect(parseAuec('-5k')).toBeNull();
    expect(parseAuec('1.2.3M')).toBeNull();
  });
});


describe('formatAuecShort', () => {
  it('keeps three significant digits across k and M', () => {
    expect(formatAuecShort(127_500)).toBe('128k');
    expect(formatAuecShort(255_300_000)).toBe('255M');
    expect(formatAuecShort(2_370_000)).toBe('2.37M');
    expect(formatAuecShort(848_800)).toBe('849k');
    expect(formatAuecShort(12_840)).toBe('12.8k');
    expect(formatAuecShort(999_700)).toBe('1000k');
    expect(formatAuecShort(640)).toBe('640');
  });
});
