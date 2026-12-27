import { describe, expect, it } from 'vitest';
import { compareVersions, datasetStatus, shortBuild } from '@/lib/datasetParts';

describe('compareVersions', () => {
  it('compares by number, not by text, and pads the short form', () => {
    expect(compareVersions('4.10.3', '4.9.0')).toBeGreaterThan(0);
    expect(compareVersions('5.0', '5.0.0')).toBe(0);
    expect(compareVersions('5.0.0-live.13486822', '5.0.0-LIVE.13486822')).toBe(0);
    expect(compareVersions('4.10.3-LIVE.13165946', '5.0')).toBeLessThan(0);
  });
  it('shortBuild keeps the version only', () => {
    expect(shortBuild('5.0.0-live.13486822')).toBe('5.0.0');
    expect(shortBuild('5.0')).toBe('5.0');
  });
});

describe('datasetStatus', () => {
  it('a new patch, crafting already there: the chip shows the live game at one third', () => {
    const s = datasetStatus({
      snapshotBuild: '4.10.3-LIVE.13165946',
      craftingBuild: '5.0.0-live.13486822',
      craftingSource: 'scmdb',
      liveVersion: '5.0',
    });
    expect(s.live).toBe('5.0');
    expect(s.synced).toBe(1);
    expect(s.parts.map((p) => [p.key, p.current])).toEqual([
      ['crafting', true],
      ['items', false],
      ['mining', false],
    ]);
    expect(s.parts[0].from).toBe('SCMDB');
  });

  it('everything caught up: three of three', () => {
    const s = datasetStatus({
      snapshotBuild: '5.0.0-LIVE.13486822',
      craftingBuild: '5.0.0-live.13486822',
      craftingSource: 'scmdb',
      liveVersion: '5.0.0',
    });
    expect(s.synced).toBe(3);
  });

  it('a new patch nothing describes yet: none of three', () => {
    const s = datasetStatus({
      snapshotBuild: '5.0.0-LIVE.13486822',
      craftingBuild: '5.0.0-live.13486822',
      craftingSource: 'scmdb',
      liveVersion: '5.1',
    });
    expect(s.live).toBe('5.1');
    expect(s.synced).toBe(0);
  });

  it('no reading of the live game: the newest build any part describes stands in', () => {
    const s = datasetStatus({
      snapshotBuild: '4.10.3-LIVE.13165946',
      craftingBuild: '5.0.0-live.13486822',
      craftingSource: 'scmdb',
      liveVersion: null,
    });
    expect(s.liveKnown).toBe(false);
    expect(s.live).toBe('5.0.0');
    expect(s.synced).toBe(1);
  });

  it('a watch behind the data never makes the data look ahead of the game', () => {
    const s = datasetStatus({
      snapshotBuild: '5.0.0-LIVE.13486822',
      craftingBuild: null,
      craftingSource: null,
      liveVersion: '4.10',
    });
    expect(s.live).toBe('5.0.0');
    expect(s.synced).toBe(3);
    expect(s.parts[0].build).toBe('5.0.0-LIVE.13486822');
  });
});
