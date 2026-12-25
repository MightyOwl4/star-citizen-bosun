/**
 * User preferences (Settings → Preferences), persisted in the browser
 * like the theme (bosun.theme). Read at mount by the features they
 * steer — MaterialsPage's "meaningful rows only" initial state, the
 * bulk-add dialog's quantity unit, and the root font scale.
 */
export type FontScale = 'compact' | 'normal' | 'large';

export interface Preferences {
  /** "meaningful rows only" starts ON when opening Storage's
   * Materials and Commodities tables. */
  meaningfulRowsDefault: boolean;
  /** Quantity unit the bulk-add dialog starts in. */
  preferredUnit: 'scu' | 'cscu';
  /** Root font size: everything is rem-based, so this scales the UI. */
  fontScale: FontScale;
  /** UEX premium (%) below which player-market selling isn't worth
   * the hassle — "I won't fly out for 20% more". */
  uexMinPremiumPct: number;
  /** ...UNLESS the absolute gain clears this bar (big stock, small
   * premium, still millions on the table). Either criterion lights
   * the UEX price up in the tier table. */
  uexMinGainAuec: number;
  /** 045: how a fed UEX listing's whole-SCU stock is made from the
   * lens's fractional release — cut off (7.4 → 7, never promise what
   * the box cannot hold) or rounded (7.6 → 8). */
  uexStockRounding: 'cut' | 'round';
  /** 045 v2: the one lens whose lines feed the player's UEX listings;
   * null = no UEX lens, no automatic feeds. */
  uexLensId: number | null;
  /** 050: the same for gear — the one STASH lens whose lines feed
   * the player's UEX listings; null = no gear listing is fed. */
  uexStashLensId: number | null;
  /** 045 v2: a listing counts only the stock at its own location
   * (the UEX location text names the place); off = the whole release */
  uexLocationOnly: boolean;
  /** 045 v4: a fed listing whose number × its UEX price falls under
   * this is pushed as sold out; 0 = no floor */
  uexMinListingAuec: number;
  /** The LIVE patch the profile tracks (016). ASSIGNED, never chosen:
   * a new profile silently adopts the current LIVE version, and only
   * the patch-roll wizard moves it. '' = not yet assigned (stamping
   * falls back to the latest snapshot). Not shown in Settings. */
  currentPatch: string;
  /** The last picked locations (019), comma-joined uuids, most recent
   * first, capped at 5. Every location picker records picks here and
   * leads its dropdown with them. Not shown in Settings. */
  recentLocations: string;
  /** 071: the Wishlist shows the wishes made for UEX. Off hides
   * their cards only — they keep reserving, feeding and warning. */
  wishlistShowUex: boolean;
  /** 071: the wishlist sets folded away, comma-joined set ids, capped
   * at 60. Sets are open by default. Not shown in Settings. */
  wishlistCollapsedSets: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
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
};

// -20% / normal / +20% on the root font size; index.html's boot
// script mirrors these values — keep them in sync.
export const FONT_SCALE_PERCENT: Record<FontScale, string> = {
  compact: '80%',
  normal: '',
  large: '120%',
};

const STORAGE_KEY = 'bosun.preferences';

/** Guard every field — a corrupt or partial source degrades to the
 * default, never breaks the app. Shared by the localStorage path and
 * the account-settings path (014). */
export function sanitizePreferences(parsed: Partial<Preferences>): Preferences {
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
      uexMinPremiumPct:
        typeof parsed.uexMinPremiumPct === 'number' && parsed.uexMinPremiumPct >= 0
          ? parsed.uexMinPremiumPct
          : DEFAULT_PREFERENCES.uexMinPremiumPct,
      uexMinGainAuec:
        typeof parsed.uexMinGainAuec === 'number' && parsed.uexMinGainAuec >= 0
          ? parsed.uexMinGainAuec
          : DEFAULT_PREFERENCES.uexMinGainAuec,
      uexStockRounding:
        parsed.uexStockRounding === 'round' || parsed.uexStockRounding === 'cut'
          ? parsed.uexStockRounding
          : DEFAULT_PREFERENCES.uexStockRounding,
      uexLensId:
        typeof parsed.uexLensId === 'number' && Number.isInteger(parsed.uexLensId) && parsed.uexLensId > 0
          ? parsed.uexLensId
          : DEFAULT_PREFERENCES.uexLensId,
      uexStashLensId:
        typeof parsed.uexStashLensId === 'number' && Number.isInteger(parsed.uexStashLensId) && parsed.uexStashLensId > 0
          ? parsed.uexStashLensId
          : DEFAULT_PREFERENCES.uexStashLensId,
      uexLocationOnly:
        typeof parsed.uexLocationOnly === 'boolean'
          ? parsed.uexLocationOnly
          : DEFAULT_PREFERENCES.uexLocationOnly,
      uexMinListingAuec:
        typeof parsed.uexMinListingAuec === 'number' && parsed.uexMinListingAuec >= 0
          ? parsed.uexMinListingAuec
          : DEFAULT_PREFERENCES.uexMinListingAuec,
      currentPatch:
        typeof parsed.currentPatch === 'string'
          ? parsed.currentPatch.trim()
          : DEFAULT_PREFERENCES.currentPatch,
      recentLocations:
        typeof parsed.recentLocations === 'string'
          ? parsed.recentLocations
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 5)
              .join(',')
          : DEFAULT_PREFERENCES.recentLocations,
      wishlistShowUex:
        typeof parsed.wishlistShowUex === 'boolean'
          ? parsed.wishlistShowUex
          : DEFAULT_PREFERENCES.wishlistShowUex,
      wishlistCollapsedSets:
        typeof parsed.wishlistCollapsedSets === 'string'
          ? parsed.wishlistCollapsedSets
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 60)
              .join(',')
          : DEFAULT_PREFERENCES.wishlistCollapsedSets,
    };
}

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return sanitizePreferences(JSON.parse(raw) as Partial<Preferences>);
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** Any frontend preference data present? (handoff detection, 014) */
export function localPreferencesPresent(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 014: while authenticated the account is the source of truth and
 * localStorage keeps only a first-paint MIRROR — the fontScale the
 * index.html boot script reads (the theme mirror is bosun.theme,
 * refreshed by applyTheme). Always clobbered from the account on
 * load; never read as truth while signed in.
 */
export function reduceToMirror(fontScale: FontScale): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ fontScale }));
  } catch {
    // storage unavailable — first paint just uses defaults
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
