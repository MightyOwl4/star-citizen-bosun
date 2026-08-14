/**
 * "Bosun updated" prompt: long-lived tabs poll /version.json (every
 * 15 min, plus whenever the tab regains visibility) and offer a
 * reload when the deploy moved on. Quiet on local builds, fetch
 * failures, and offline — staleness is an inconvenience, never an
 * error state.
 */
import { useEffect, useState } from 'react';
import { updateAvailable } from '@/lib/appUpdate';
import styles from './UpdateBanner.module.scss';

const CHECK_MS = 15 * 60_000;

export function UpdateBanner() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!__APP_COMMIT__) return; // local build — nothing to compare
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch('/version.json', { cache: 'no-store' });
        if (!res.ok) return;
        const body: unknown = await res.json();
        if (!stopped && updateAvailable(__APP_COMMIT__, body)) setAvailable(true);
      } catch {
        // offline or mid-deploy — try again next round
      }
    };
    const id = window.setInterval(() => void check(), CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!available) return null;
  return (
    <div className={styles.banner}>
      <span className={styles.text}>Bosun has been updated since this tab loaded.</span>
      <button className={styles.reloadBtn} onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}
