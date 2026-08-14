/**
 * Runtime switching over the four official themes (styles/tokens.scss).
 * Nightshade is the :root default; the others apply via data-theme on <html>.
 * index.html has a tiny boot script mirroring storedTheme() so the first
 * paint already uses the persisted theme — keep the key in sync with it.
 */
export const THEMES = [
  { id: 'onyx', label: 'Onyx' },
  { id: 'nightshade', label: 'Nightshade' },
  { id: 'dune', label: 'Dune' },
  { id: 'sand', label: 'Sand' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'nightshade';
const STORAGE_KEY = 'bosun.theme';

export function storedTheme(): ThemeId {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return THEMES.some((t) => t.id === v) ? (v as ThemeId) : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Any frontend theme choice present? (handoff detection, 014) */
export function localThemePresent(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function applyTheme(id: ThemeId): void {
  if (id === DEFAULT_THEME) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // storage unavailable (private mode) — theme just won't persist
  }
}
