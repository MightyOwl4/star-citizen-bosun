import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '@/lib/preferences';

describe('preferences', () => {
  beforeEach(() => localStorage.clear());

  it('defaults: meaningful rows OFF, unit SCU, normal font', () => {
    expect(loadPreferences()).toEqual({
      meaningfulRowsDefault: false,
      preferredUnit: 'scu',
      fontScale: 'normal',
      uexMinPremiumPct: 50,
      uexMinGainAuec: 1_000_000,
      uexStockRounding: 'cut',
      uexLensId: null,
      uexStashLensId: null,
      uexLocationOnly: true,
      uexMinListingAuec: 0,
      currentPatch: '',
      recentLocations: '',
      wishlistShowUex: true,
      wishlistCollapsedSets: '',
    });
  });

  it('round-trips saved values', () => {
    savePreferences({
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu',
      fontScale: 'large',
      uexMinPremiumPct: 30,
      uexMinGainAuec: 2_500_000,
      uexStockRounding: 'round',
      uexLensId: 3,
      uexStashLensId: 5,
      uexLocationOnly: false,
      uexMinListingAuec: 1_000_000,
      currentPatch: '4.10',
      recentLocations: 'u1,u2',
      wishlistShowUex: false,
      wishlistCollapsedSets: 'g1,g2',
    });
    expect(loadPreferences()).toEqual({
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu',
      fontScale: 'large',
      uexMinPremiumPct: 30,
      uexMinGainAuec: 2_500_000,
      uexStockRounding: 'round',
      uexLensId: 3,
      uexStashLensId: 5,
      uexLocationOnly: false,
      uexMinListingAuec: 1_000_000,
      currentPatch: '4.10',
      recentLocations: 'u1,u2',
      wishlistShowUex: false,
      wishlistCollapsedSets: 'g1,g2',
    });
  });

  it('recentLocations sanitizes to a clean 5-cap CSV (019)', () => {
    savePreferences({ ...DEFAULT_PREFERENCES, recentLocations: 'a, ,b,,c,d,e,f,g' });
    expect(loadPreferences().recentLocations).toBe('a,b,c,d,e');
  });

  it('falls back per-field on corrupt data', () => {
    localStorage.setItem(
      'bosun.preferences',
      '{"preferredUnit":"parsecs","fontScale":"huge"}',
    );
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    localStorage.setItem('bosun.preferences', 'not json');
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});
