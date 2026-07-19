/**
 * Header auth widget (feature 006): signed out — "Sign in" expands to
 * the two provider buttons; signed in — handle + sign out.
 */
import { useEffect, useRef, useState } from 'react';
import { ProviderButtons } from '@/components/ProviderButton/ProviderButton';
import { displayHandle, useAuth } from '@/lib/auth';
import styles from './AuthMenu.module.scss';

export function AuthMenu() {
  const { session, loading, signOut } = useAuth();
  const [open, setOpen] = useState(false);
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

  if (session) {
    return (
      <div className={styles.wrap}>
        <span className={styles.handle} title={session.user.id}>
          {displayHandle(session)}
        </span>
        <button className={styles.linkBtn} onClick={() => void signOut()}>
          sign out
        </button>
      </div>
    );
  }

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button className={styles.signInBtn} onClick={() => setOpen((v) => !v)}>
        Sign in
      </button>
      {open && (
        <div className={styles.menu}>
          <ProviderButtons />
        </div>
      )}
    </div>
  );
}
