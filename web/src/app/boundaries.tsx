/**
 * Error boundaries below the root one (066, audit F-18). The root
 * boundary in Providers replaces the WHOLE app with the error panel —
 * right for a crash nothing else caught, wrong for a background worker
 * or one page: a single bad row in a shared pool must not take away
 * the navigation, and with it the button that removes the row.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ErrorPanel } from '@/components/ErrorPanel/ErrorPanel';
import { ErrorBoundary } from '@/lib/report';

/**
 * Around an app-level worker (the sync components render nothing):
 * when one throws it stops — reported, silent, and the pages carry on.
 * It starts again at the next sign-in or reload.
 */
export function Background({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

function RouteCrash({ eventId, resetError }: { eventId: string | null; resetError: () => void }) {
  const { pathname } = useLocation();
  const crashedAt = useRef(pathname);
  // navigating away is the way out: the next page gets a clean start
  useEffect(() => {
    if (pathname !== crashedAt.current) resetError();
  }, [pathname, resetError]);
  return <ErrorPanel eventId={eventId} />;
}

/**
 * Around the routed page, inside the layout: a page that throws shows
 * the panel where the page was, and the header stays usable.
 */
export function RouteBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={({ eventId, resetError }) => <RouteCrash eventId={eventId} resetError={resetError} />}
    >
      {children}
    </ErrorBoundary>
  );
}
