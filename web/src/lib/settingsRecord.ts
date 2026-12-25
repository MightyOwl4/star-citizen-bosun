/**
 * 014: conversions between the account's user_settings key/value rows
 * (strings) and the typed Preferences/theme. All reads sanitize — a
 * corrupt row degrades to the default, never breaks the app.
 */
import {
  sanitizePreferences,
  type FontScale,
  type Preferences,
} from '@/lib/preferences';
import { DEFAULT_THEME, THEMES, type ThemeId } from '@/lib/theme';

export type SettingsRecord = Record<string, string>;

const num = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export function prefsFromRecord(rec: SettingsRecord): Preferences {
  return sanitizePreferences({
    meaningfulRowsDefault:
      rec.meaningfulRowsDefault === undefined
        ? undefined
        : rec.meaningfulRowsDefault === 'true',
    preferredUnit: rec.preferredUnit as Preferences['preferredUnit'] | undefined,
    fontScale: rec.fontScale as FontScale | undefined,
    uexMinPremiumPct: num(rec.uexMinPremiumPct),
    uexMinGainAuec: num(rec.uexMinGainAuec),
    uexStockRounding: rec.uexStockRounding as Preferences['uexStockRounding'] | undefined,
    uexLensId: num(rec.uexLensId) ?? undefined,
    uexStashLensId: num(rec.uexStashLensId) ?? undefined,
    uexLocationOnly: rec.uexLocationOnly === undefined ? undefined : rec.uexLocationOnly === 'true',
    uexMinListingAuec: num(rec.uexMinListingAuec),
    currentPatch: rec.currentPatch,
    recentLocations: rec.recentLocations,
    wishlistShowUex: rec.wishlistShowUex === undefined ? undefined : rec.wishlistShowUex === 'true',
    wishlistCollapsedSets: rec.wishlistCollapsedSets,
  });
}

export function themeFromRecord(rec: SettingsRecord): ThemeId {
  return THEMES.some((t) => t.id === rec.theme) ? (rec.theme as ThemeId) : DEFAULT_THEME;
}

export function recordFromPrefs(prefs: Preferences, theme: ThemeId): SettingsRecord {
  return {
    theme,
    fontScale: prefs.fontScale,
    preferredUnit: prefs.preferredUnit,
    meaningfulRowsDefault: String(prefs.meaningfulRowsDefault),
    uexMinPremiumPct: String(prefs.uexMinPremiumPct),
    uexMinGainAuec: String(prefs.uexMinGainAuec),
    uexStockRounding: prefs.uexStockRounding,
    uexLensId: prefs.uexLensId === null ? '' : String(prefs.uexLensId),
    uexStashLensId: prefs.uexStashLensId === null ? '' : String(prefs.uexStashLensId),
    uexLocationOnly: String(prefs.uexLocationOnly),
    uexMinListingAuec: String(prefs.uexMinListingAuec),
    currentPatch: prefs.currentPatch,
    recentLocations: prefs.recentLocations,
    wishlistShowUex: String(prefs.wishlistShowUex),
    wishlistCollapsedSets: prefs.wishlistCollapsedSets,
  };
}

/**
 * The authentication handoff (user rules, 2026-07-22): backend empty
 * and frontend has data → migrate it up, then reduce the frontend to
 * the first-paint mirror; backend has data → the frontend copy is
 * wiped (continuously, via mirror clobbering).
 */
/**
 * Whether the account holds no settings of the player's own making.
 * The time zone (060) is written by the app itself at sign-in and
 * does not count: an account that only has that still takes the
 * frontend's settings on its first handoff.
 */
export function backendEmpty(rec: SettingsRecord): boolean {
  return Object.keys(rec).every((key) => key === 'timezone');
}

export function handoffAction(
  backendEmpty: boolean,
  frontendPresent: boolean,
): 'migrate' | 'clobber' {
  return backendEmpty && frontendPresent ? 'migrate' : 'clobber';
}
