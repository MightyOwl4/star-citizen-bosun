import { expect, it } from 'vitest';
import { localDay, localStamp, shouldSaveTimeZone } from '@/lib/timezone';
import { backendEmpty } from '@/lib/settingsRecord';

const base = { saved: null, browser: 'Europe/Sofia', signIn: '2026-12-14T10:00:00Z', seenSignIn: null };

it('the zone is saved when the account has none, whatever the sign-in', () => {
  expect(shouldSaveTimeZone(base)).toBe(true);
  expect(shouldSaveTimeZone({ ...base, seenSignIn: base.signIn })).toBe(true);
  expect(shouldSaveTimeZone({ ...base, browser: null })).toBe(false);
});

it('a saved zone moves only at a sign-in this browser has not handled', () => {
  const travelling = { ...base, saved: 'America/New_York' };
  expect(shouldSaveTimeZone(travelling)).toBe(true);
  expect(shouldSaveTimeZone({ ...travelling, seenSignIn: travelling.signIn })).toBe(false);
  expect(shouldSaveTimeZone({ ...travelling, signIn: null })).toBe(false);
  expect(shouldSaveTimeZone({ ...base, saved: 'Europe/Sofia' })).toBe(false);
});

it('today is the zone’s own date; an unknown zone falls back to UTC', () => {
  const lateUtc = new Date('2026-12-14T23:30:00Z').getTime();
  expect(localDay('UTC', lateUtc)).toBe('2026-12-14');
  expect(localDay('Europe/Sofia', lateUtc)).toBe('2026-12-15');
  expect(localDay('America/Los_Angeles', lateUtc)).toBe('2026-12-14');
  expect(localDay(null, lateUtc)).toBe('2026-12-14');
  expect(localDay('Mars/Olympus', lateUtc)).toBe('2026-12-14');
});

it('an account holding only the time zone still counts as empty for the settings handoff', () => {
  expect(backendEmpty({})).toBe(true);
  expect(backendEmpty({ timezone: 'Europe/Sofia' })).toBe(true);
  expect(backendEmpty({ timezone: 'Europe/Sofia', theme: 'dune' })).toBe(false);
});

it('the zone’s wall clock, stamped as UTC; an unknown zone is UTC itself', () => {
  const lateUtc = new Date('2026-12-14T23:30:15Z').getTime();
  expect(new Date(localStamp('Europe/Sofia', lateUtc)).toISOString()).toBe('2026-12-15T01:30:15.000Z');
  expect(new Date(localStamp('America/Los_Angeles', lateUtc)).toISOString()).toBe('2026-12-14T15:30:15.000Z');
  expect(localStamp(null, lateUtc)).toBe(lateUtc - (lateUtc % 1000));
  expect(localStamp('Mars/Olympus', lateUtc)).toBe(lateUtc);
});
