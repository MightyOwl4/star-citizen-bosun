import { expect, it } from 'vitest';
import { cigUrl, incomingPatch, incomingText, patchKey, releaseStatement, type PatchCycleRow, cycleStage } from '@/lib/patchCycle';

const row = (over: Partial<PatchCycleRow>): PatchCycleRow => ({
  version_key: '5', version: '5.0', channel: 'PTU', audience: 'all-waves', rc: null,
  build: '13392454', builds: 17, ptu_since: '2026-11-13T18:53:00Z', rc_since: null,
  thread_url: 'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/x',
  live_thread_url: null, released_at: null, ltp: null, ...over,
});
const fmt = (iso: string) => iso.slice(0, 10);

it('one key per patch: trailing zeros are not a different one', () => {
  expect(patchKey('5.0.0')).toBe('5');
  expect(patchKey('4.10.0')).toBe('4.10');
  expect(patchKey('4.10.3')).toBe('4.10.3');
});

it('the incoming patch is the oldest PTU version newer than what is live', () => {
  const rows = [row({}), row({ version_key: '4.10.4', version: '4.10.4' }), row({ version_key: '4.10.3', version: '4.10.3', channel: 'LIVE' })];
  expect(incomingPatch(rows, '4.10.3')?.version).toBe('4.10.4');
  expect(incomingPatch([row({})], '4.10.3')?.version).toBe('5.0');
  // live already, or not ahead: nothing is coming
  expect(incomingPatch([row({})], '5.0.0')).toBeNull();
  expect(incomingPatch([row({ channel: 'LIVE' })], '4.10.3')).toBeNull();
  // an unknown live version shows nothing rather than everything
  expect(incomingPatch([row({})], '')).toBeNull();
});

it('the line: who can play it, how far along, and whether a release candidate is out', () => {
  expect(incomingText(row({}), fmt)).toBe('5.0 is in PTU for all waves · 17 builds so far · no release candidate yet');
  expect(incomingText(row({ rc: 2, rc_since: '2026-12-15T22:00:00Z' }), fmt)).toBe(
    '5.0 is in PTU for all waves · 17 builds so far · release candidate 2 since 2026-12-15',
  );
  expect(incomingText(row({ audience: 'evocati', builds: 1 }), fmt)).toBe('5.0 is in PTU for Evocati only · no release candidate yet');
  expect(incomingText(row({ audience: null, builds: 0 }), fmt)).toBe('5.0 is in PTU · no release candidate yet');
});

it('the release statement is CIG’s, for the live patch only, whatever its spelling', () => {
  const live = row({ channel: 'LIVE', ltp: 'Not Preserved', live_thread_url: 'https://robertsspaceindustries.com/spectrum/x' });
  expect(releaseStatement([live], '5.0.0')).toEqual({ ltp: 'Not Preserved', url: 'https://robertsspaceindustries.com/spectrum/x' });
  expect(releaseStatement([live], '5.0')).not.toBeNull();
  expect(releaseStatement([live], '5.0.1')).toBeNull();
  expect(releaseStatement([row({})], '5.0')).toBeNull(); // still PTU
  expect(releaseStatement([row({ channel: 'LIVE' })], '5.0')).toBeNull(); // nothing to quote, no link
});

it('only CIG’s own site is ever linked', () => {
  expect(cigUrl('https://robertsspaceindustries.com/spectrum/x')).toBe('https://robertsspaceindustries.com/spectrum/x');
  expect(cigUrl('https://robertsspaceindustries.com.evil.example/x')).toBeNull();
  expect(cigUrl('javascript:alert(1)')).toBeNull();
  expect(cigUrl(null)).toBeNull();
});

it('the stage climbs CIG’s ladder and never past a release candidate without a LIVE thread', () => {
  const at = (over: Partial<PatchCycleRow>) => cycleStage(row(over));
  const ladder = ['evocati', 'wave-1', 'wave-2', 'wave-3', 'all-waves'].map((audience) => at({ audience }).progress);
  expect([...ladder].sort((a, b) => a - b)).toEqual(ladder);
  expect(at({ audience: 'wave-1' })).toMatchObject({ band: 'early', short: 'wave 1' });
  expect(at({ audience: 'all-waves' })).toMatchObject({ band: 'open', short: 'all waves' });
  // a release candidate outranks any wave, a second one a first
  const rc1 = at({ rc: 1 });
  expect(rc1).toMatchObject({ band: 'near', short: 'RC 1' });
  expect(rc1.progress).toBeGreaterThan(at({ audience: 'all-waves' }).progress);
  expect(at({ rc: 2 }).progress).toBeGreaterThan(rc1.progress);
  expect(at({ rc: 3 }).progress).toBeLessThan(1);
  // full only once CIG has a LIVE thread up
  expect(at({ rc: 1, candidate_since: '2026-12-17T20:00:00Z' }).progress).toBe(1);
  // an audience the watch does not know is still "in PTU", quietly
  expect(at({ audience: null })).toMatchObject({ band: 'early', short: 'PTU' });
  expect(at({ audience: 'something-new' })).toMatchObject({ band: 'early', short: 'PTU' });
});
