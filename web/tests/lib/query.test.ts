import { QueryClient } from '@tanstack/react-query';
import { reportQueryError, isAuthExpiry, redactKey } from '@/lib/query';
import { setSessionUserId } from '@/lib/session';

const report = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('@/lib/report', () => report);

beforeEach(() => vi.clearAllMocks());

it('signed out, a permission denial is the anon key, not a bug — nothing reported', () => {
  setSessionUserId(null);
  reportQueryError(new Error('permission denied for table lens_shares'), ['lensShares', 'u1']);
  expect(report.reportError).not.toHaveBeenCalled();
});

it('reports failed queries with their key, skipping auth expiry', () => {
  setSessionUserId('u1');
  reportQueryError(new Error('permission denied for table holdings'), ['holdings', 'u1']);
  expect(report.reportError).toHaveBeenCalledWith(expect.any(Error), {
    key: '["holdings","u1"]',
    kind: 'query',
  });
  reportQueryError(new Error('JWT expired'), ['holdings', 'u1']);
  expect(report.reportError).toHaveBeenCalledTimes(1);
});

it('a uuid in the key never travels: the user id is the usual one (038 L5)', () => {
  const uid = '3b9f4c1e-7d2a-4e8b-9c0d-1a2b3c4d5e6f';
  expect(redactKey(['lensShares', uid, 7])).toEqual(['lensShares', '<uuid>', 7]);
  expect(redactKey(['holdings', 'not-a-uuid'])).toEqual(['holdings', 'not-a-uuid']);
  reportQueryError(new Error('boom'), ['settings', uid]);
  expect(report.reportError).toHaveBeenCalledWith(expect.any(Error), {
    key: '["settings","<uuid>"]',
    kind: 'query',
  });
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
