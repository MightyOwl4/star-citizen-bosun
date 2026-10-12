import { describe, expect, it } from 'vitest';
import { currentBuildFor, effectiveCurrentPatch } from '@/lib/currentBuild';

describe('currentBuildFor — what recorded_build stamps', () => {
  it('unset preference trusts the snapshot (pre-016 behavior)', () => {
    expect(currentBuildFor('4.9.0-LIVE.12232306', '')).toBe('4.9.0-LIVE.12232306');
  });

  it('same patch: the full snapshot build wins over the short version', () => {
    expect(currentBuildFor('4.10.0-LIVE.12345678', '4.10')).toBe(
      '4.10.0-LIVE.12345678',
    );
  });

  it('patch day: snapshot behind → stamp the preference', () => {
    expect(currentBuildFor('4.9.0-LIVE.12232306', '4.10')).toBe('4.10');
  });

  it('point-release day: snapshot a point behind → stamp the tracked version', () => {
    expect(currentBuildFor('4.10.1-LIVE.12660092', '4.10.2')).toBe('4.10.2');
  });

  it('point release synced: the full snapshot build wins again', () => {
    expect(currentBuildFor('4.10.2-LIVE.12775000', '4.10.2')).toBe(
      '4.10.2-LIVE.12775000',
    );
  });

  it('no snapshot at all → the preference still stamps', () => {
    expect(currentBuildFor('', '4.10')).toBe('4.10');
  });
});

describe('effectiveCurrentPatch — derived default, never a persisted backfill', () => {
  it('preference wins when set', () => {
    expect(effectiveCurrentPatch('4.10', '4.9.0-LIVE.12232306')).toBe('4.10');
  });

  it('unset preference derives from the snapshot', () => {
    expect(effectiveCurrentPatch('', '4.9.0-LIVE.12232306')).toBe('4.9');
  });

  it('a full build string as preference reduces to its patch', () => {
    expect(effectiveCurrentPatch('4.10.0-LIVE.1', '')).toBe('4.10');
  });
});
