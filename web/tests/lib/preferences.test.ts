import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '@/lib/preferences';

describe('preferences', () => {
  beforeEach(() => localStorage.clear());

  it('defaults: meaningful rows OFF, unit SCU', () => {
    expect(loadPreferences()).toEqual({
      meaningfulRowsDefault: false,
      preferredUnit: 'scu',
    });
  });

  it('round-trips saved values', () => {
    savePreferences({ meaningfulRowsDefault: true, preferredUnit: 'cscu' });
    expect(loadPreferences()).toEqual({
      meaningfulRowsDefault: true,
      preferredUnit: 'cscu',
    });
  });

  it('falls back per-field on corrupt data', () => {
    localStorage.setItem('bosun.preferences', '{"preferredUnit":"parsecs"}');
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    localStorage.setItem('bosun.preferences', 'not json');
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});
