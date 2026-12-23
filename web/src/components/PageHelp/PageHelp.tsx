/**
 * The page help affordance: a docked floating button (devtools-style)
 * that opens a small explainer dialog. Any page with something worth
 * explaining renders one with its content as children; the button
 * position is per-corner, defaulting to the top-right spot just below
 * the menu bar's separator line so every page shows help in the same
 * place. Content styling stays with the caller — this only provides
 * the dock, the overlay and the dialog frame.
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useInRouterContext, useLocation } from 'react-router';
import { HelpIcon } from '@/components/Icons/Icons';
import { docsFor, docsUrl, DOCS_URL } from '@/lib/docs';
import styles from './PageHelp.module.scss';

// How many pages currently show a help button of their own — the
// layout's fallback (RouteHelp) stands down while there is one.
let owned = 0;
const listeners = new Set<() => void>();
const changeOwned = (by: number) => {
  owned += by;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** the screen's page in the documentation, named and linked */
function DocsLine() {
  const page = docsFor(useLocation().pathname);
  if (!page) return null;
  return (
    <p className={styles.docs}>
      Read the docs for {page.name} at{' '}
      <a href={docsUrl(page.path)} target="_blank" rel="noreferrer">
        {DOCS_URL.replace('https://', '')}
      </a>
      .
    </p>
  );
}

/**
 * The help button of a screen that has none of its own: it opens the
 * same dialog, with the link to the screen's docs page as its whole
 * content. Mounted once, in the layout.
 */
export function RouteHelp() {
  const page = docsFor(useLocation().pathname);
  const pageHasOwn = useSyncExternalStore(subscribe, () => owned > 0);
  if (!page || pageHasOwn) return null;
  return <PageHelp title={`Help — ${page.name}`} fallback />;
}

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
  fallback = false,
}: {
  title: string;
  corner?: PageHelpCorner;
  children?: ReactNode;
  /** RouteHelp's own use: not a page's help, so it does not count */
  fallback?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const inRouter = useInRouterContext();
  useEffect(() => {
    if (fallback) return;
    changeOwned(1);
    return () => changeOwned(-1);
  }, [fallback]);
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
            {inRouter && <DocsLine />}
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
