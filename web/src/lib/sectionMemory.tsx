/**
 * Section memory: a sectioned page (Storage, Trade, Wishlist, Settings)
 * reopens on the tab — and the filters in its query string — you last
 * had open, for the length of the browser session. Hopping Stash →
 * Trade → Stash for a reference no longer costs a re-click. Session
 * storage on purpose: a fresh tab starts on each section's default.
 */
import { Navigate, useLocation } from 'react-router';

export const SECTIONS = ['/storage', '/trade', '/wishlist', '/settings'] as const;
export type Section = (typeof SECTIONS)[number];

const key = (section: Section) => `bosun.section:${section}`;

function sectionOf(pathname: string): Section | null {
  return SECTIONS.find((s) => pathname === s || pathname.startsWith(`${s}/`)) ?? null;
}

/** call on every route change: a page deeper than a section root is remembered */
export function rememberSection(pathname: string, search: string): void {
  const section = sectionOf(pathname);
  if (!section || pathname === section) return;
  try {
    sessionStorage.setItem(key(section), pathname + search);
  } catch {
    // storage blocked: the section simply opens on its default
  }
}

/** the page a section reopens on: the remembered one, else its default */
export function sectionHome(section: Section, fallback: string): string {
  try {
    return sessionStorage.getItem(key(section)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function forgetSections(): void {
  try {
    for (const s of SECTIONS) sessionStorage.removeItem(key(s));
  } catch {
    // nothing to forget
  }
}

/** the section-root route element: `/storage` → last tab or the default */
export function SectionRedirect({ section, fallback }: { section: Section; fallback: string }) {
  const { search } = useLocation();
  const target = sectionHome(section, fallback);
  // an explicit query on the root (a deep link) wins over memory
  return <Navigate to={search ? fallback + search : target} replace />;
}
