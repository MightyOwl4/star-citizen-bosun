import { describe, expect, it } from 'vitest';

import { DEFAULT_PREFERENCES } from '../../src/lib/preferences';
import {
  handoffAction,
  prefsFromRecord,
  recordFromPrefs,
  themeFromRecord,
} from '../../src/lib/settingsRecord';

describe('settings record conversions', () => {
  it('round-trips preferences + theme through string rows', () => {
    const prefs = {
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu' as const,
      fontScale: 'large' as const,
      uexMinPremiumPct: 35,
      uexMinGainAuec: 2_500_000,
      uexStockRounding: 'round' as const,
      uexLensId: 3,
      uexStashLensId: 5,
      uexLocationOnly: false,
      uexMinListingAuec: 2_000_000,
      currentPatch: '4.10',
      recentLocations: 'u1,u2,u3',
      wishlistShowUex: false,
      wishlistCollapsedSets: 'g1,g2',
    };
    const rec = recordFromPrefs(prefs, 'dune');
    expect(prefsFromRecord(rec)).toEqual(prefs);
    expect(themeFromRecord(rec)).toBe('dune');
  });

  it('missing keys fall back to defaults (a fresh account)', () => {
    expect(prefsFromRecord({})).toEqual(DEFAULT_PREFERENCES);
    expect(themeFromRecord({})).toBe('nightshade');
  });

  it('corrupt rows degrade to defaults, never break', () => {
    const rec = {
      theme: 'hotpink',
      fontScale: 'gigantic',
      preferredUnit: 'barrels',
      meaningfulRowsDefault: 'maybe',
      uexMinPremiumPct: 'lots',
      uexMinGainAuec: '-5',
    };
    const prefs = prefsFromRecord(rec);
    expect(prefs.fontScale).toBe(DEFAULT_PREFERENCES.fontScale);
    expect(prefs.preferredUnit).toBe(DEFAULT_PREFERENCES.preferredUnit);
    // 'maybe' !== 'true' → false is a fine reading, not an explosion
    expect(typeof prefs.meaningfulRowsDefault).toBe('boolean');
    expect(prefs.uexMinPremiumPct).toBe(DEFAULT_PREFERENCES.uexMinPremiumPct);
    expect(prefs.uexMinGainAuec).toBe(DEFAULT_PREFERENCES.uexMinGainAuec);
    // any string is a legal patch stamp, but it is trimmed
    expect(prefsFromRecord({ currentPatch: ' 4.10 ' }).currentPatch).toBe('4.10');
    expect(themeFromRecord(rec)).toBe('nightshade');
  });

  it('handoff: migrate only when the backend is empty and FE has data', () => {
    expect(handoffAction(true, true)).toBe('migrate');
    expect(handoffAction(true, false)).toBe('clobber');
    expect(handoffAction(false, true)).toBe('clobber');
    expect(handoffAction(false, false)).toBe('clobber');
  });
});
