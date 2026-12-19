/**
 * The account menu (feature 006; one menu since 2026-12-11): a single
 * button at the end of the bar — the account's monogram when signed
 * in, "Sign in" when not — opening everything that is about the
 * person rather than the place: who you are, Settings, Theme (which
 * opens the theme dialog), sign out (or the provider buttons). It took Settings, the theme
 * picker, the handle and "sign out" off the bar, which had grown past
 * 1600px.
 *
 * The monogram is a letter, never the provider's picture: an avatar
 * would be a request to Discord's or Google's servers from every page.
 *
 * In the burger panel (narrow screens) there is no second popup: the
 * button is hidden and the menu's rows show in the panel itself.
 */
import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ClockIcon, GearIcon, PaletteIcon } from '@/components/Icons/Icons';
import { ProviderButtons } from '@/components/ProviderButton/ProviderButton';
import { ThemeDialog } from '@/components/ThemeDialog/ThemeDialog';
import { useTheme } from '@/hooks/useTheme';
import { THEMES } from '@/lib/theme';
import { useProfile } from '@/lib/api/profile';
import { displayHandle, useAuth } from '@/lib/auth';
import styles from './AuthMenu.module.scss';

/** the first letter or digit of the handle, upper-cased */
export function monogram(handle: string): string {
  const m = /[\p{L}\p{N}]/u.exec(handle);
  return m ? m[0].toUpperCase() : '?';
}

export function AuthMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { session, loading, signOut } = useAuth();
  const { data: profile } = useProfile();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [theming, setTheming] = useState(false);
  const { theme } = useTheme();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (loading) return null;

  // the handle the player chose (00118); the sign-in's name only
  // while that row is on its way
  const handle = session ? (profile?.handle ?? displayHandle(session)) : null;
  const onSettings = pathname.startsWith('/settings') || pathname.startsWith('/logbook');
  const themeRow = (
    <button
      className={styles.item}
      onClick={() => {
        setOpen(false);
        setTheming(true);
      }}
    >
      <PaletteIcon size={18} />
      Theme
      <span className={styles.value}>{THEMES.find((t) => t.id === theme)?.label}</span>
    </button>
  );

  return (
    <div className={styles.wrap} ref={wrapRef}>
      {handle !== null ? (
        <button
          className={onSettings ? styles.avatarActive : styles.avatar}
          aria-label={`account: ${handle}`}
          aria-haspopup="menu"
          aria-expanded={open}
          title={handle}
          onClick={() => setOpen((v) => !v)}
        >
          {monogram(handle)}
        </button>
      ) : (
        <button
          className={styles.signInBtn}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          Sign in
        </button>
      )}
      <div className={open ? styles.menuOpen : styles.menu}>
        {handle !== null && session ? (
          <>
            <span className={styles.handle} title={session.user.id}>
              {handle}
            </span>
            <NavLink
              to="/settings"
              className={({ isActive }) => (isActive ? styles.itemActive : styles.item)}
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
            >
              <GearIcon size={18} />
              Settings
            </NavLink>
            <NavLink
              to="/logbook"
              className={({ isActive }) => (isActive ? styles.itemActive : styles.item)}
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
            >
              <ClockIcon size={18} />
              Logbook
            </NavLink>
            {themeRow}
            <button
              className={`${styles.item} ${styles.signOut}`}
              onClick={() => {
                setOpen(false);
                void signOut();
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <>
            <ProviderButtons />
            {themeRow}
          </>
        )}
      </div>
      {theming && <ThemeDialog onClose={() => setTheming(false)} />}
    </div>
  );
}
