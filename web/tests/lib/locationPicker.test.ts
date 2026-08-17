import { describe, expect, it } from 'vitest';
import {
  buildLocationHits,
  parseRecentLocations,
  pushRecentLocation,
  storageLocationsOf,
} from '@/lib/locationPicker';
import type { LocationRow } from '@/types/crafting';

const loc = (uuid: string, name: string): LocationRow =>
  ({
    uuid,
    name,
    classification: 'Station',
    system: 'Stanton',
    parent_name: null,
    has_storage: true,
  }) as LocationRow;

// the user's real habit set + the L5 disambiguation problem
const EVERUS = loc('l-everus', 'Everus Harbor');
const RUIN = loc('l-ruin', 'Ruin Station');
const MICL5 = loc('l-micl5', 'MIC-L5 Beautiful Glen Station');
const MICL1 = loc('l-micl1', 'MIC-L1 Shallow Frontier Station');
const HURL5 = loc('l-hurl5', 'HUR-L5 High Course Station');
const ARCL5 = loc('l-arcl5', 'ARC-L5 Yellow Core Station');
const AREA18 = loc('l-a18', 'Area18');
const POOL = [AREA18, ARCL5, EVERUS, HURL5, MICL1, MICL5, RUIN];

describe('pushRecentLocation', () => {
  it('moves the pick to the front, dedupes, caps at 5', () => {
    expect(pushRecentLocation('', 'a')).toBe('a');
    expect(pushRecentLocation('a,b', 'b')).toBe('b,a');
    expect(pushRecentLocation('a,b,c,d,e', 'f')).toBe('f,a,b,c,d');
    expect(pushRecentLocation('a,b,c,d,e', 'c')).toBe('c,a,b,d,e');
  });

  it('parse round-trips and tolerates junk', () => {
    expect(parseRecentLocations('a, ,b,,c')).toEqual(['a', 'b', 'c']);
    expect(parseRecentLocations('')).toEqual([]);
    expect(parseRecentLocations('a,b,c,d,e,f,g')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('storageLocationsOf', () => {
  it('drops non-storage and BOTH junk markers', () => {
    // "<= UNINITIALIZED =>" slipped every per-page PLACEHOLDER filter
    // and sorted to the top of the open-on-click list (2026-08-17)
    const noStorage = { ...loc('l-clinic', 'Maria Pure of Heart'), has_storage: false };
    const junk1 = loc('l-junk1', '<= PLACEHOLDER =>');
    const junk2 = loc('l-junk2', '<= UNINITIALIZED =>');
    expect(storageLocationsOf([EVERUS, noStorage, junk1, junk2, RUIN])).toEqual([EVERUS, RUIN]);
  });
});

describe('buildLocationHits', () => {
  const RECENTS = ['l-micl5', 'l-ruin', 'l-everus']; // MRU order

  it('empty query: recents lead in MRU order, divider, then the rest A→Z', () => {
    const { hits, dividerAfter } = buildLocationHits(POOL, RECENTS, '');
    expect(hits.map((l) => l.uuid)).toEqual([
      'l-micl5', 'l-ruin', 'l-everus', // recents, most recent first
      'l-arcl5', 'l-a18', 'l-hurl5', 'l-micl1', // rest alphabetical
    ]);
    expect(dividerAfter).toBe(2);
  });

  it('typing pins matching recents above the other matches ("L5" → MIC-L5 first)', () => {
    const { hits, dividerAfter } = buildLocationHits(POOL, RECENTS, 'L5');
    expect(hits[0].uuid).toBe('l-micl5');
    expect(dividerAfter).toBe(0);
    // the other L5 stations still follow
    const uuids = hits.map((l) => l.uuid);
    expect(uuids).toContain('l-hurl5');
    expect(uuids).toContain('l-arcl5');
    // no duplicates: the pinned recent is not repeated below the divider
    expect(new Set(uuids).size).toBe(uuids.length);
  });

  it('no divider when no recents are in play', () => {
    expect(buildLocationHits(POOL, [], '').dividerAfter).toBeNull();
    // recents that miss the query fall away entirely
    const { hits, dividerAfter } = buildLocationHits(POOL, ['l-everus'], 'L5');
    expect(dividerAfter).toBeNull();
    expect(hits.map((l) => l.uuid)).not.toContain('l-everus');
  });

  it('recents unresolvable in the pool are hidden, not shown', () => {
    const { hits, dividerAfter } = buildLocationHits(POOL, ['l-gone', 'l-ruin'], '');
    expect(hits[0].uuid).toBe('l-ruin');
    expect(dividerAfter).toBe(0);
  });

  it('typed query keeps the pre-019 fuzzy behavior for non-recents', () => {
    const { hits } = buildLocationHits(POOL, [], 'everus');
    expect(hits.map((l) => l.uuid)).toEqual(['l-everus']);
  });
});
