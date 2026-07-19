/**
 * User preferences (Settings → Preferences), persisted in the browser
 * like the theme (bosun.theme). Read at mount by the features they
 * steer — MaterialsPage's "meaningful rows only" initial state, the
 * bulk-add dialog's quantity unit, and the root font scale.
 */
export type FontScale = 'compact' | 'normal' | 'large';

export interface Preferences {
  /** "meaningful rows only" starts ON when opening Materials. */
  meaningfulRowsDefault: boolean;
  /** Quantity unit the bulk-add dialog starts in. */
  preferredUnit: 'scu' | 'cscu';
  /** Root font size: everything is rem-based, so this scales the UI. */
  fontScale: FontScale;
}

export const DEFAULT_PREFERENCES: Preferences = {
  meaningfulRowsDefault: false,
  preferredUnit: 'scu',
  fontScale: 'normal',
};

// -20% / normal / +20% on the root font size; index.html's boot
// script mirrors these values — keep them in sync.
export const FONT_SCALE_PERCENT: Record<FontScale, string> = {
  compact: '80%',
  normal: '',
  large: '120%',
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
      fontScale:
        parsed.fontScale !== undefined && parsed.fontScale in FONT_SCALE_PERCENT
          ? parsed.fontScale
          : DEFAULT_PREFERENCES.fontScale,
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

/** Set the root font size — every rem in the app follows. */
export function applyFontScale(scale: FontScale): void {
  document.documentElement.style.fontSize = FONT_SCALE_PERCENT[scale];
}
