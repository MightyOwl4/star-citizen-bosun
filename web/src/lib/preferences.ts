/**
 * User preferences (Settings → Preferences), persisted in the browser
 * like the theme (bosun.theme). Read at mount by the features they
 * steer — MaterialsPage's "meaningful rows only" initial state and the
 * bulk-add dialog's quantity unit.
 */
export interface Preferences {
  /** "meaningful rows only" starts ON when opening Materials. */
  meaningfulRowsDefault: boolean;
  /** Quantity unit the bulk-add dialog starts in. */
  preferredUnit: 'scu' | 'cscu';
}

export const DEFAULT_PREFERENCES: Preferences = {
  meaningfulRowsDefault: false,
  preferredUnit: 'scu',
};

const STORAGE_KEY = 'bosun.preferences';

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      meaningfulRowsDefault:
        typeof parsed.meaningfulRowsDefault === 'boolean'
          ? parsed.meaningfulRowsDefault
          : DEFAULT_PREFERENCES.meaningfulRowsDefault,
      preferredUnit:
        parsed.preferredUnit === 'cscu' || parsed.preferredUnit === 'scu'
          ? parsed.preferredUnit
          : DEFAULT_PREFERENCES.preferredUnit,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable (private mode etc.) — preferences just
    // won't persist
  }
}
