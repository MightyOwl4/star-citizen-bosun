import { useEffect, useRef, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import styles from './VersionSelector.module.scss';

/**
 * The dataset stamp (FR-005, FR-013; chip form 2026-08-16): Bosun
 * follows the most recent PU snapshot only, so a version DROPDOWN was
 * a false signal — you can't change it and there's never more than
 * one meaningful entry. The chip states the fact; clicking it opens a
 * small note explaining the policy.
 */
export function VersionSelector() {
  const { selected, isPending } = useGameVersion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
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

  if (isPending) return <span className={styles.stamp}>loading versions…</span>;
  if (!selected) return <span className={styles.stamp}>no dataset synced</span>;

  return (
    <div className={styles.wrap} ref={rootRef}>
      <button
        className={styles.chip}
        aria-expanded={open}
        title="the synced game-data snapshot"
        onClick={() => setOpen((v) => !v)}
      >
        PU {selected.build}
      </button>
      {open && (
        <div className={styles.popup} role="note">
          Bosun follows the <strong>most recent PU</strong> only — this
          is the build of the game-data snapshot everything reads from.
          There&rsquo;s nothing to switch: when CIG ships a new build,
          this follows on its own.
        </div>
      )}
    </div>
  );
}
