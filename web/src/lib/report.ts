/**
 * Error reporting (feature 028): the one door to Sentry. Components
 * and hooks call these; the SDK never leaks past this file, so tests
 * mock one module and a missing DSN turns everything into a no-op
 * (local dev, CI, forks send nothing).
 *
 * Privacy posture (spec 028, mirrored on /privacy): errors only — no
 * PII flag, no replay, no tracing, no input breadcrumbs, no user id or
 * handle, and no ping that is not an error (the SDK's session tracking
 * is left out). URLs lose their query strings and fragments before
 * leaving (Supabase REST filters carry `user_id=eq.…`), and a path
 * leaves as its route pattern: `/l/:key`, never the slug — a share
 * slug or an invite code is the key to the page (066, audit F-19).
 * Invariant breaches are reported once per session per key and never
 * change what the user sees.
 */
import * as Sentry from '@sentry/react';

export type Ctx = { key?: string } & Record<string, string | number | boolean | null | undefined>;

// read per call: vitest loads .env too, and tests stub the variables.
// Production builds only — the dev server (HMR artifacts, half-saved
// files) must never reach Sentry even with a DSN in web/.env (BOSUN-2)
const dsn = (): string => import.meta.env.VITE_SENTRY_DSN ?? '';
export const reportingEnabled = (): boolean => dsn() !== '' && import.meta.env.PROD;

const seen = new Set<string>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A path as its route pattern. On the site's own paths the segment
 * after /s, /l and /i is the key to a shared page or to joining an
 * org; anywhere, a uuid or a bare number is a row id.
 */
export function routePattern(pathname: string, own = true): string {
  const parts = pathname.split('/');
  return parts
    .map((part, i) => {
      if (own && i === 2 && /^[sli]$/.test(parts[1] ?? '') && part !== '') return ':key';
      return UUID.test(part) || /^\d+$/.test(part) ? ':id' : part;
    })
    .join('/');
}

/** strip everything from `?` or `#` on — filters, tokens, row ids in
 * queries — and say the path as its route pattern */
export function scrubUrl(url: string): string {
  const cut = url.search(/[?#]/);
  const bare = cut === -1 ? url : url.slice(0, cut);
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/]*)?(\/.*)?$/i.exec(bare);
  if (!m) return bare;
  const origin = m[1] ?? '';
  const own = origin === '' || (typeof window !== 'undefined' && origin === window.location.origin);
  return origin + routePattern(m[2] ?? '', own);
}

/**
 * The SDK's defaults this app keeps. `integrations: []` does NOT turn
 * the defaults off — it adds nothing to them — and they include
 * BrowserSession, which sends a ping on every page load. An allow-list,
 * so an SDK upgrade cannot add collection by adding a default.
 */
const KEPT_INTEGRATIONS = new Set([
  'EventFilters',
  'FunctionToString',
  'BrowserApiErrors',
  'Breadcrumbs',
  'GlobalHandlers',
  'LinkedErrors',
  'Dedupe',
  'HttpContext',
]);

/** exported for the test */
export function keptIntegrations<T extends { name: string }>(defaults: T[]): T[] {
  return defaults.filter((i) => KEPT_INTEGRATIONS.has(i.name));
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
  // where the visitor came from: another page of the site (with its
  // slug and filters) or somebody else's
  const headers = event.request?.headers;
  if (headers) {
    for (const name of Object.keys(headers)) {
      if (name.toLowerCase() === 'referer') headers[name] = scrubUrl(headers[name] ?? '');
    }
  }
  for (const b of event.breadcrumbs ?? []) {
    // fetch and xhr crumbs carry `url`, navigation crumbs `from` and `to`
    for (const key of ['url', 'from', 'to'] as const) {
      const value: unknown = b.data?.[key];
      if (b.data && typeof value === 'string') b.data[key] = scrubUrl(value);
    }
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
    // errors only: no replay, no tracing, no profiling, no sessions
    integrations: keptIntegrations,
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

/** the route pattern as a tag — never the query string, never a slug */
export function setRoute(pathname: string): void {
  if (!reportingEnabled()) return;
  Sentry.setTag('route', scrubUrl(pathname));
}

/** test hook: forget the dedup memory */
export function resetReporting(): void {
  seen.clear();
}

export const ErrorBoundary = Sentry.ErrorBoundary;
