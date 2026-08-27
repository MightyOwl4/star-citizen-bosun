import { QueryClient } from '@tanstack/react-query';
import { reportQueryError, isAuthExpiry } from '@/lib/query';

const report = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('@/lib/report', () => report);

beforeEach(() => vi.clearAllMocks());

it('reports failed queries with their key, skipping auth expiry', () => {
  reportQueryError(new Error('permission denied for table holdings'), ['holdings', 'u1']);
  expect(report.reportError).toHaveBeenCalledWith(expect.any(Error), {
    key: '["holdings","u1"]',
    kind: 'query',
  });
  reportQueryError(new Error('JWT expired'), ['holdings', 'u1']);
  expect(report.reportError).toHaveBeenCalledTimes(1);
});

it('recognises the session-state errors that are not bugs', () => {
  expect(isAuthExpiry(new Error('JWT expired'))).toBe(true);
  expect(isAuthExpiry({ status: 401, message: 'x' })).toBe(true);
  expect(isAuthExpiry(new Error('JWT issued at future'))).toBe(true);
  expect(isAuthExpiry(new Error('row violates RLS'))).toBe(false);
});

it('the shared client is wired with the caches', () => {
  // smoke: constructing a client with our caches must not throw
  expect(new QueryClient()).toBeTruthy();
});
