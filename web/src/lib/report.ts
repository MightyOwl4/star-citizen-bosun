/**
 * Error reporting (feature 028): the one door to Sentry. Components
 * and hooks call these; the SDK never leaks past this file, so tests
 * mock one module and a missing DSN turns everything into a no-op
 * (local dev, CI, forks send nothing).
 *
 * Privacy posture (spec 028, mirrored on /privacy): errors only — no
 * PII flag, no replay, no tracing, no input breadcrumbs, no user id or
 * handle. URLs lose their query strings before leaving (Supabase REST
 * filters carry `user_id=eq.…`). Invariant breaches are reported once
 * per session per key and never change what the user sees.
 */
import * as Sentry from '@sentry/react';

export type Ctx = { key?: string } & Record<string, string | number | boolean | null | undefined>;

// read per call: vitest loads .env too, and tests stub the variables.
// Production builds only — the dev server (HMR artifacts, half-saved
// files) must never reach Sentry even with a DSN in web/.env (BOSUN-2)
const dsn = (): string => import.meta.env.VITE_SENTRY_DSN ?? '';
export const reportingEnabled = (): boolean => dsn() !== '' && import.meta.env.PROD;

const seen = new Set<string>();

/** strip everything after `?` — filters, tokens, row ids in queries */
export function scrubUrl(url: string): string {
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

/**
 * A fetch that never reached a server: the browser's own words for
 * offline, a dropped connection, a tab put to sleep mid-request. The
 * user's network, not the app — and the only errors Sentry ever got
 * from phones (BOSUN-H, -J, -K: a PATCH that found no network).
 */
const TRANSPORT_FAILURE =
  /Failed to fetch|NetworkError when attempting to fetch resource|Load failed|network connection was lost|Failed to send a request to the Edge Function/;

/** exported for the test: true when every exception in the event is a transport failure */
export function isTransportFailure(event: Pick<Sentry.ErrorEvent, 'exception'>): boolean {
  const values = event.exception?.values ?? [];
  return values.length > 0 && values.every((v) => TRANSPORT_FAILURE.test(v.value ?? ''));
}

/** exported for the test: scrubs request/breadcrumb URLs in place */
export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  if (event.request?.url) event.request.url = scrubUrl(event.request.url);
  if (event.request?.query_string) delete event.request.query_string;
  for (const b of event.breadcrumbs ?? []) {
    if (b.data?.url && typeof b.data.url === 'string') b.data.url = scrubUrl(b.data.url);
  }
  return event;
}

export function initReporting(): void {
  if (!reportingEnabled()) return;
  Sentry.init({
    dsn: dsn(),
    release: `web-${__APP_VERSION__}`,
    environment: import.meta.env.MODE,
    // Sentry 11: `sendDefaultPii` became `dataCollection`, whose unset
    // default collects MORE than v10's unset `sendDefaultPii` did — both
    // categories off keeps the no-tracking posture (no IP/user, no cookies)
    dataCollection: { userInfo: false, cookies: false },
    // errors only: no replay, no tracing, no profiling
    integrations: [],
    tracesSampleRate: 0,
    beforeSend: (event) => (isTransportFailure(event) ? null : scrubEvent(event)),
    beforeBreadcrumb: dropBreadcrumb,
  });
}

/** exported for the test: no input, no clicks, and no console lines —
 * `integrations: []` leaves the SDK's default Breadcrumbs integration
 * in place, and a console.warn carries whatever object was logged
 * (a PostgREST error with its filter string, for one) */
export function dropBreadcrumb<T extends { category?: string }>(crumb: T): T | null {
  const c = crumb.category ?? '';
  return c === 'ui.input' || c === 'ui.click' || c === 'console' ? null : crumb;
}

/** an exception: crashes, failed reads/writes */
export function reportError(err: unknown, ctx: Ctx = {}): void {
  if (!reportingEnabled()) {
    if (import.meta.env.DEV) console.warn('[report] error', err, ctx);
    return;
  }
  Sentry.captureException(err, { extra: ctx });
}

/**
 * A domain fact that does not hold ("a crafted holding has a slot
 * mix"). Deduped per session by `${name}:${ctx.key}` — a bad row must
 * not fire once per render. The caller keeps its fallback behaviour.
 */
export function reportInvariant(name: string, ctx: Ctx = {}): void {
  const id = `${name}:${ctx.key ?? ''}`;
  if (seen.has(id)) return;
  seen.add(id);
  if (!reportingEnabled()) {
    if (import.meta.env.DEV) console.warn(`[report] invariant ${name}`, ctx);
    return;
  }
  Sentry.captureMessage(`invariant: ${name}`, {
    level: 'warning',
    tags: { invariant: name },
    extra: ctx,
  });
}

/** the route path as a tag — never the query string */
export function setRoute(pathname: string): void {
  if (!reportingEnabled()) return;
  Sentry.setTag('route', scrubUrl(pathname));
}

/** test hook: forget the dedup memory */
export function resetReporting(): void {
  seen.clear();
}

export const ErrorBoundary = Sentry.ErrorBoundary;
