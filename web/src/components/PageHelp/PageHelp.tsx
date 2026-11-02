/**
 * The page help affordance: a docked floating button (devtools-style)
 * that opens a small explainer dialog. Any page with something worth
 * explaining renders one with its content as children; the button
 * position is per-corner, defaulting to the top-right spot just below
 * the menu bar's separator line so every page shows help in the same
 * place. Content styling stays with the caller — this only provides
 * the dock, the overlay and the dialog frame.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { HelpIcon } from '@/components/Icons/Icons';
import styles from './PageHelp.module.scss';

export type PageHelpCorner =
  | 'top-right'
  | 'top-left'
  | 'bottom-right'
  | 'bottom-left'
  /** no dock: the trigger flows with the caller's layout (a measured
   * page whose corner would leave it orphaned in dead space) */
  | 'inline';

const CORNER: Record<PageHelpCorner, string> = {
  'top-right': styles.topRight,
  'top-left': styles.topLeft,
  'bottom-right': styles.bottomRight,
  'bottom-left': styles.bottomLeft,
  inline: styles.inline,
};

export function PageHelp({
  title,
  corner = 'top-right',
  children,
}: {
  title: string;
  corner?: PageHelpCorner;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        className={`${styles.dock} ${CORNER[corner]}`}
        title={title}
        aria-label={`help: ${title}`}
        onClick={() => setOpen(true)}
      >
        <HelpIcon size={corner === 'inline' ? 18 : 22} />
      </button>
      {open && (
        <div className={styles.overlay} onClick={() => setOpen(false)}>
          <div
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
          >
            <strong className={styles.title}>{title}</strong>
            {children}
            <footer className={styles.foot}>
              <button className={styles.close} onClick={() => setOpen(false)}>
                Got it
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
