/** The harbor watch (052): pace, back-off and what gets reported. */
import { expect, it, vi } from 'vitest';
import {
  BLIND_AFTER,
  DEFAULT_PACE,
  blindNotice,
  crashNotice,
  disagreeNotice,
  failingNotice,
  nextFeedDelayMs,
  nextWatchDelayMs,
  paceFromEnv,
  watchNotices,
} from '../src/harbor.ts';
import type { WatchResult } from '../src/patchwatch-run.ts';
import { heartbeatUrl, makeReporter, sendHeartbeat, sentryEnvelope, sentryTarget } from '../src/report.ts';

const quiet: WatchResult = { knownLive: '4.10.3', inFlight: [], released: null, candidate: null, rcOpen: false, changed: 0 };
const MIN = 60_000;

it('pace: ten minutes when quiet, five near a release', () => {
  expect(nextWatchDelayMs(DEFAULT_PACE, quiet, 0)).toBe(10 * MIN);
  expect(nextWatchDelayMs(DEFAULT_PACE, null, 0)).toBe(10 * MIN);
  expect(nextWatchDelayMs(DEFAULT_PACE, { ...quiet, rcOpen: true }, 0)).toBe(5 * MIN);
  expect(nextWatchDelayMs(DEFAULT_PACE, { ...quiet, candidate: { version: '5.0', since: new Date() } }, 0)).toBe(5 * MIN);
});

it('pace: failures back off, doubling to an hour at most — a refusing forum is not hammered', () => {
  expect([1, 2, 3, 4, 9].map((f) => nextWatchDelayMs(DEFAULT_PACE, null, f) / MIN)).toEqual([10, 20, 40, 60, 60]);
});

it('pace from the environment: nonsense falls back, never to zero', () => {
  expect(paceFromEnv({})).toEqual(DEFAULT_PACE);
  expect(paceFromEnv({ HARBOR_WATCH_MIN: '15', HARBOR_SYNC_HOURS: '2' })).toMatchObject({ watchMin: 15, syncHours: 2 });
  expect(paceFromEnv({ HARBOR_WATCH_MIN: '0', HARBOR_UEX_MIN: 'soon', HARBOR_SYNC_HOURS: '-1' })).toEqual(DEFAULT_PACE);
  expect(DEFAULT_PACE.pruneHours).toBe(24);
  expect(paceFromEnv({ HARBOR_PRUNE_HOURS: '6' }).pruneHours).toBe(6);
  // 072: the feed is read every minute; 0 switches the job off, nonsense falls back
  expect(DEFAULT_PACE.feedSec).toBe(60);
  expect(paceFromEnv({ HARBOR_FEED_SEC: '0' }).feedSec).toBe(0);
  expect(paceFromEnv({ HARBOR_FEED_SEC: '120' }).feedSec).toBe(120);
  expect(paceFromEnv({ HARBOR_FEED_SEC: '5' }).feedSec).toBe(60);
  expect([0, 1, 2, 3, 5, 9].map((f) => nextFeedDelayMs(DEFAULT_PACE, f) / 1000)).toEqual([60, 60, 120, 240, 900, 900]);
  expect(paceFromEnv({ HARBOR_PRUNE_HOURS: '0' }).pruneHours).toBe(24);
});

it('notices: a release is said; a candidate only after an hour unconfirmed', () => {
  const now = new Date('2026-12-17T17:10:00Z');
  expect(watchNotices({ ...quiet, released: '5.0.0' }, now)).toMatchObject([{ level: 'info', key: 'released:5.0.0' }]);
  const cand = (since: string): WatchResult => ({ ...quiet, candidate: { version: '5.0', since: new Date(since) } });
  expect(watchNotices(cand('2026-12-17T16:30:00Z'), now)).toEqual([]);
  expect(watchNotices(cand('2026-12-17T16:05:00Z'), now)).toMatchObject([{ level: 'warning', key: 'candidate:5.0' }]);
  expect(watchNotices(quiet, now)).toEqual([]);
});

it('notices: blind is said at the third failure, not at every one', () => {
  expect(blindNotice(BLIND_AFTER - 1, 'x')).toBeNull();
  expect(blindNotice(BLIND_AFTER, new Error('403'))).toMatchObject({ key: 'blind', level: 'warning' });
  expect(blindNotice(BLIND_AFTER + 1, 'x')).toBeNull();
});

it('notices: the sources may disagree for a day, then a human is asked', () => {
  const declared = { version: '5.0.0', seenAt: new Date('2026-12-17T16:05:00Z') };
  expect(disagreeNotice(declared, '4.10.3', true, new Date('2026-12-18T10:00:00Z'))).toBeNull();
  expect(disagreeNotice(declared, '4.10.3', true, new Date('2026-12-18T17:00:00Z'))).toMatchObject({ key: 'disagree:5.0.0' });
  expect(disagreeNotice(declared, '5.0.0', false, new Date('2026-12-19T00:00:00Z'))).toBeNull();
  expect(disagreeNotice(null, '4.10.3', false, new Date())).toBeNull();
});

it('notices: a job failing three times in a row is said once that day; a crash always, with its stack', () => {
  const now = new Date('2026-12-17T16:00:00Z');
  expect(failingNotice('uex poll', 2, 'x', now)).toBeNull();
  expect(failingNotice('uex poll', 3, new Error('GET game_versions -> 503'), now)).toMatchObject({
    level: 'warning', key: 'failing:uex poll:2026-12-17', extra: { error: 'Error: GET game_versions -> 503' },
  });
  expect(failingNotice('uex poll', 4, 'x', now)).toBeNull();
  const crash = crashNotice('unhandled rejection', new TypeError('boom'), now);
  expect(crash).toMatchObject({ level: 'error', message: 'harbor crashed (unhandled rejection): boom' });
  expect(String(crash.extra?.stack)).toContain('TypeError: boom');
  expect(crashNotice('uncaught exception', 'just a string', now).message).toContain('just a string');
});

it('sentry: the DSN becomes the envelope endpoint; a bad one is no target', () => {
  expect(sentryTarget('https://abc123@o1.ingest.sentry.io/4507')).toEqual({
    url: 'https://o1.ingest.sentry.io/api/4507/envelope/', dsn: 'https://abc123@o1.ingest.sentry.io/4507',
  });
  expect(sentryTarget(undefined)).toBeNull();
  expect(sentryTarget('http://abc@host/1')).toBeNull();
  expect(sentryTarget('not a url')).toBeNull();
});

it('sentry: one envelope per notice, tagged as the daemon', () => {
  const target = sentryTarget('https://abc123@o1.ingest.sentry.io/4507')!;
  const [head, item, event] = sentryEnvelope(
    target, { level: 'warning', key: 'blind', message: 'patch watch is blind', extra: { error: '403' } },
    new Date('2026-12-17T16:00:00Z'),
  ).split('\n').map((l) => JSON.parse(l));
  expect(head.dsn).toBe(target.dsn);
  expect(item).toEqual({ type: 'event' });
  expect(event).toMatchObject({
    level: 'warning', environment: 'daemon', message: { formatted: 'patch watch is blind' },
    tags: { job: 'blind' }, extra: { error: '403' },
  });
  expect(event.event_id).toBe(head.event_id);
});

it('reporter: says a thing once per key, never throws, and works without a DSN', async () => {
  const lines: string[] = [];
  const failing = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  const r = makeReporter('https://abc123@o1.ingest.sentry.io/4507', failing, (l) => lines.push(l));
  await r.say({ level: 'info', key: 'released:5.0.0', message: '5.0.0 is LIVE' });
  await r.say({ level: 'info', key: 'released:5.0.0', message: '5.0.0 is LIVE' });
  expect(failing).toHaveBeenCalledTimes(1);
  expect(lines.filter((l) => l.includes('5.0.0 is LIVE'))).toHaveLength(1);
  r.clear('released:5.0.0');
  await r.say({ level: 'info', key: 'released:5.0.0', message: '5.0.0 is LIVE' });
  expect(failing).toHaveBeenCalledTimes(2);
  const silent = vi.fn() as unknown as typeof fetch;
  await makeReporter(undefined, silent, () => {}).say({ level: 'info', key: 'k', message: 'm' });
  expect(silent).not.toHaveBeenCalled();
});

it('heartbeat: one check-in that also defines the monitor; absence is what Sentry alerts on', async () => {
  const dsn = 'https://abc123@o1.ingest.sentry.io/4507';
  expect(heartbeatUrl(dsn)).toBe('https://o1.ingest.sentry.io/api/4507/cron/bosun-harbor/abc123/?environment=daemon');
  expect(heartbeatUrl(undefined)).toBeNull();
  const calls: { url: string; body: unknown }[] = [];
  const ok = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response('{}', { status: 202 });
  }) as unknown as typeof fetch;
  expect(await sendHeartbeat(dsn, ok)).toBe(true);
  expect(calls[0].body).toEqual({
    status: 'ok',
    monitor_config: { schedule: { type: 'interval', value: 10, unit: 'minute' }, checkin_margin: 20, timezone: 'UTC' },
  });
  // no DSN: nothing is sent, and that is not an error
  expect(await sendHeartbeat(undefined, ok)).toBe(false);
  expect(calls).toHaveLength(1);
  // a refusal is thrown so the daemon can say so
  const refused = (async () => new Response('nope', { status: 403 })) as unknown as typeof fetch;
  await expect(sendHeartbeat(dsn, refused)).rejects.toThrow(/heartbeat -> 403/);
});
