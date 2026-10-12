import { describe, expect, it } from 'vitest';
import {
  CRAFTING_SINCE,
  buildNewer,
  patchNewer,
  patchOf,
  patchRange,
  samePatch,
} from '@/lib/patch';

describe('patchOf — patch identity is the short version', () => {
  it('extracts the short version from a full build string', () => {
    expect(patchOf('4.9.0-LIVE.12232306')).toBe('4.9');
    expect(patchOf('4.10.0-LIVE.99999999')).toBe('4.10');
  });

  it('keeps an already-short version as is', () => {
    expect(patchOf('4.10')).toBe('4.10');
    expect(patchOf('4.9')).toBe('4.9');
  });

  it('handles PTU-style strings by prefix', () => {
    expect(patchOf('4.10.0-PTU.12345678')).toBe('4.10');
  });

  it('returns junk verbatim so it still groups with itself', () => {
    expect(patchOf('EPTU-weird')).toBe('EPTU-weird');
    expect(patchOf('')).toBe('');
  });

  it('trims whitespace before matching', () => {
    expect(patchOf(' 4.10 ')).toBe('4.10');
  });
});

describe('samePatch', () => {
  it('matches short version against its full build string', () => {
    expect(samePatch('4.10', '4.10.0-LIVE.12345678')).toBe(true);
  });

  it('separates neighboring patches', () => {
    expect(samePatch('4.9.0-LIVE.12232306', '4.10.0-LIVE.1')).toBe(false);
    // string-prefix naivety would call 4.1 and 4.10 equal
    expect(samePatch('4.1', '4.10')).toBe(false);
  });
});

describe('patchNewer — the banner only fires forward', () => {
  it('compares numerically, not lexically', () => {
    expect(patchNewer('4.10', '4.9')).toBe(true); // lexical would say false
    expect(patchNewer('4.9', '4.10')).toBe(false);
    expect(patchNewer('5.0', '4.10')).toBe(true);
  });

  it('same patch is not newer', () => {
    expect(patchNewer('4.10', '4.10.0-LIVE.1')).toBe(false);
  });

  it('junk raises nothing', () => {
    expect(patchNewer('EPTU-weird', '4.9')).toBe(false);
    expect(patchNewer('4.10', '')).toBe(false);
  });
});

describe('buildNewer — the gate fires on ANY version bump', () => {
  it('a point release is newer (4.10.2 wiped like a major)', () => {
    expect(buildNewer('4.10.2', '4.10.1')).toBe(true);
    expect(buildNewer('4.10.2', '4.10')).toBe(true); // legacy short pref
    expect(buildNewer('4.10.1', '4.10.2')).toBe(false);
  });

  it('same version is not newer', () => {
    expect(buildNewer('4.10.2', '4.10.2')).toBe(false);
  });

  it('majors and minors still count, numerically', () => {
    expect(buildNewer('4.11', '4.10.2')).toBe(true);
    expect(buildNewer('5.0', '4.10.2')).toBe(true);
    expect(buildNewer('4.10', '4.9.1')).toBe(true); // lexical would say false
  });

  it('full build strings compare by their version prefix', () => {
    expect(buildNewer('4.10.2', '4.10.1-LIVE.12660092')).toBe(true);
    expect(buildNewer('4.10.2', '4.10.2-LIVE.12775000')).toBe(false);
  });

  it('junk raises nothing', () => {
    expect(buildNewer('EPTU-weird', '4.10.1')).toBe(false);
    expect(buildNewer('4.10.2', '')).toBe(false);
  });
});

it('patchRange: every patch since crafting landed, same major only', () => {
  expect(patchRange(CRAFTING_SINCE, '4.9.0-LIVE.12232306')).toEqual(['4.7', '4.8', '4.9']);
  expect(patchRange('4.7', '4.7')).toEqual(['4.7']);
  expect(patchRange('4.7', '5.0')).toEqual([]); // major jump: synced versions take over
  expect(patchRange('4.7', '4.6')).toEqual([]);
  expect(patchRange('4.7', 'garbage')).toEqual([]);
});
