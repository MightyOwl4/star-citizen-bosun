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
    });
  });

  it('round-trips saved values', () => {
    savePreferences({
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu',
      fontScale: 'large',
    });
    expect(loadPreferences()).toEqual({
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu',
      fontScale: 'large',
    });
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
