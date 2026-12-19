// vitest loads web/.env, so the DSN is stubbed per test: empty = every
// call is a no-op that still dedups; set = the SDK is reached
const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setTag: vi.fn(),
  init: vi.fn(),
}));
vi.mock('@sentry/react', () => ({ ...sentry, ErrorBoundary: () => null }));

import type { ErrorEvent } from '@sentry/react';
import {
  dropBreadcrumb,
  initReporting,
  isTransportFailure,
  keptIntegrations,
  reportInvariant,
  reportingEnabled,
  resetReporting,
  routePattern,
  scrubEvent,
  scrubUrl,
} from '@/lib/report';

it('a fetch that found no network is not an app error — dropped before it leaves', () => {
  // the wording is the browser's, wrapped by the query layer with the host
  const offline = {
    exception: { values: [{ type: 'Error', value: 'TypeError: NetworkError when attempting to fetch resource. (x.supabase.co)' }] },
  };
  const chrome = { exception: { values: [{ type: 'TypeError', value: 'Failed to fetch' }] } };
  const edge = { exception: { values: [{ type: 'Error', value: 'Failed to send a request to the Edge Function' }] } };
  const real = { exception: { values: [{ type: 'Error', value: 'permission denied for table lens_shares' }] } };
  expect(isTransportFailure(offline)).toBe(true);
  expect(isTransportFailure(chrome)).toBe(true);
  expect(isTransportFailure(edge)).toBe(true);
  expect(isTransportFailure(real)).toBe(false);
  expect(isTransportFailure({ exception: { values: [] } })).toBe(false);
  expect(isTransportFailure({})).toBe(false);

  vi.stubEnv('VITE_SENTRY_DSN', 'https://k@o1.ingest.sentry.io/1');
  vi.stubEnv('PROD', true);
  initReporting();
  const beforeSend = sentry.init.mock.calls[0][0].beforeSend as (e: ErrorEvent) => ErrorEvent | null;
  expect(beforeSend({ type: undefined, ...chrome } as ErrorEvent)).toBeNull();
  const kept = beforeSend({ type: undefined, ...real, request: { url: 'https://x/rest?user_id=eq.1' } } as ErrorEvent);
  expect(kept?.request?.url).toBe('https://x/rest');
  vi.unstubAllEnvs();
});

it('breadcrumbs: input, clicks and console lines never leave (038 L5)', () => {
  expect(dropBreadcrumb({ category: 'ui.input' })).toBeNull();
  expect(dropBreadcrumb({ category: 'ui.click' })).toBeNull();
  expect(dropBreadcrumb({ category: 'console' })).toBeNull();
  expect(dropBreadcrumb({ category: 'fetch' })).toEqual({ category: 'fetch' });
  expect(dropBreadcrumb({})).toEqual({});
});

beforeEach(() => {
  resetReporting();
  vi.clearAllMocks();
  vi.stubEnv('VITE_SENTRY_DSN', '');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

it('is disabled without a DSN and never reaches the SDK', () => {
  expect(reportingEnabled()).toBe(false);
  reportInvariant('crafted-without-mix', { key: 'holding:200' });
  expect(sentry.captureMessage).not.toHaveBeenCalled();
});

it('a DSN alone is not enough outside a production build (dev server stays silent)', () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://k@o1.ingest.sentry.io/1');
  vi.stubEnv('PROD', false);
  expect(reportingEnabled()).toBe(false);
});

it('with a DSN an invariant becomes a tagged warning message, once per key', () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://k@o1.ingest.sentry.io/1');
  vi.stubEnv('PROD', true);
  expect(reportingEnabled()).toBe(true);
  reportInvariant('crafted-without-mix', { key: 'holding:200', holdingId: 200 });
  reportInvariant('crafted-without-mix', { key: 'holding:200', holdingId: 200 });
  expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
  expect(sentry.captureMessage).toHaveBeenCalledWith('invariant: crafted-without-mix', {
    level: 'warning',
    tags: { invariant: 'crafted-without-mix' },
    extra: { key: 'holding:200', holdingId: 200 },
  });
});

it('dedups invariant reports per key across calls', () => {
  reportInvariant('crafted-without-mix', { key: 'holding:200' });
  reportInvariant('crafted-without-mix', { key: 'holding:200' });
  reportInvariant('crafted-without-mix', { key: 'holding:201' });
  // dev-mode warning stands in for the SDK call: one per distinct key
  expect(console.warn).toHaveBeenCalledTimes(2);
});

it('scrubs query strings from request and breadcrumb URLs', () => {
  expect(scrubUrl('https://x.supabase.co/rest/v1/holdings?user_id=eq.abc&select=*')).toBe(
    'https://x.supabase.co/rest/v1/holdings',
  );
  const event = scrubEvent({
    request: { url: 'https://x/rest/v1/fleet?id=eq.1', query_string: 'id=eq.1' },
    breadcrumbs: [{ category: 'fetch', data: { url: 'https://x/rest/v1/items?select=*' } }],
  } as unknown as ErrorEvent);
  expect(event.request?.url).toBe('https://x/rest/v1/fleet');
  expect(event.request?.query_string).toBeUndefined();
  expect(event.breadcrumbs?.[0].data?.url).toBe('https://x/rest/v1/items');
});

it('a path leaves as its route pattern: no share slug, no invite code, no row id (066, F-19)', () => {
  expect(routePattern('/l/k3vq9xw2abcd')).toBe('/l/:key');
  expect(routePattern('/s/k3vq9xw2abcd')).toBe('/s/:key');
  expect(routePattern('/i/JOIN-ME-123')).toBe('/i/:key');
  expect(routePattern('/fleet/3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b')).toBe('/fleet/:id');
  expect(routePattern('/orgs/42/gear')).toBe('/orgs/:id/gear');
  expect(routePattern('/storage/materials')).toBe('/storage/materials');
  expect(routePattern('/')).toBe('/');
  // somebody else's host: ids still go, but /s/x there is not our share page
  expect(routePattern('/s/keep', false)).toBe('/s/keep');
});

it('scrubs fragments too, and the page address, the referrer and navigation crumbs lose their keys', () => {
  expect(scrubUrl('/l/k3vq9xw2abcd?item=x#access_token=abc')).toBe('/l/:key');
  expect(scrubUrl(`${window.location.origin}/i/JOIN-ME-123`)).toBe(`${window.location.origin}/i/:key`);
  const event = scrubEvent({
    request: {
      url: `${window.location.origin}/l/k3vq9xw2abcd?item=x`,
      headers: { Referer: `${window.location.origin}/s/zzzz9999?q=1`, 'User-Agent': 'x' },
    },
    breadcrumbs: [{ category: 'navigation', data: { from: '/l/k3vq9xw2abcd?item=x', to: '/i/JOIN-ME-123' } }],
  } as unknown as ErrorEvent);
  expect(event.request?.url).toBe(`${window.location.origin}/l/:key`);
  expect(event.request?.headers).toEqual({ Referer: `${window.location.origin}/s/:key`, 'User-Agent': 'x' });
  expect(event.breadcrumbs?.[0].data).toEqual({ from: '/l/:key', to: '/i/:key' });
});

it('keeps an allow-list of the SDK defaults: no session ping, and nothing a later SDK adds', () => {
  const defaults = ['EventFilters', 'FunctionToString', 'ConversationId', 'BrowserApiErrors', 'Breadcrumbs', 'Console',
    'GlobalHandlers', 'LinkedErrors', 'Dedupe', 'HttpContext', 'CultureContext', 'BrowserSession', 'SomethingNew',
  ].map((name) => ({ name }));
  expect(keptIntegrations(defaults).map((i) => i.name)).toEqual([
    'EventFilters', 'FunctionToString', 'BrowserApiErrors', 'Breadcrumbs', 'GlobalHandlers', 'LinkedErrors', 'Dedupe', 'HttpContext',
  ]);
  vi.stubEnv('VITE_SENTRY_DSN', 'https://k@o1.ingest.sentry.io/1');
  vi.stubEnv('PROD', true);
  sentry.init.mockClear();
  initReporting();
  expect(sentry.init).toHaveBeenCalledOnce();
  expect(sentry.init.mock.calls[0][0].integrations).toBe(keptIntegrations);
  vi.unstubAllEnvs();
});
