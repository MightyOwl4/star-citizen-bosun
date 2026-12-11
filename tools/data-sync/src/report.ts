/**
 * Telling the owner (052): a notice goes to the log always, and to
 * Sentry when SENTRY_DSN is set — as one small envelope POST, so the
 * box carries no SDK. Reporting never throws: a job must not fail
 * because its complaint could not be delivered.
 */
import { randomUUID } from 'node:crypto';
import type { Notice } from './harbor.ts';

export interface SentryTarget {
  url: string;
  dsn: string;
}

/** https://<key>@<host>/<project> → the envelope endpoint */
export function sentryTarget(dsn: string | undefined): SentryTarget | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+|\/+$/g, '');
    if (u.protocol !== 'https:' || !u.username || !/^\d+$/.test(project)) return null;
    return { url: `https://${u.host}/api/${project}/envelope/`, dsn };
  } catch {
    return null;
  }
}

/** the one cron monitor the box checks in to (the free plan has one) */
export const HEARTBEAT_MONITOR = 'bosun-harbor';
/** minutes between heartbeats, and how late one may be before Sentry
 * calls it missed: a dead box is noticed within about half an hour */
export const HEARTBEAT_MIN = 10;
export const HEARTBEAT_MARGIN_MIN = 20;

/** Sentry's HTTP check-in endpoint for a monitor, from the same DSN:
 * https://<host>/api/<project>/cron/<slug>/<public key>/ */
export function heartbeatUrl(dsn: string | undefined, slug = HEARTBEAT_MONITOR): string | null {
  const target = sentryTarget(dsn);
  if (!target) return null;
  const u = new URL(target.dsn);
  const project = u.pathname.replace(/^\/+|\/+$/g, '');
  return `https://${u.host}/api/${project}/cron/${slug}/${u.username}/?environment=daemon`;
}

/**
 * "The box is alive": one check-in that also creates or updates the
 * monitor (an interval schedule), so nothing has to be set up in
 * Sentry by hand. What Sentry alerts on is the ABSENCE of these — the
 * one failure the box cannot report itself. Throws when not accepted.
 */
export async function sendHeartbeat(dsn: string | undefined, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const url = heartbeatUrl(dsn);
  if (!url) return false;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      status: 'ok',
      monitor_config: {
        schedule: { type: 'interval', value: HEARTBEAT_MIN, unit: 'minute' },
        checkin_margin: HEARTBEAT_MARGIN_MIN,
        timezone: 'UTC',
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`heartbeat -> ${res.status}`);
  return true;
}

export function sentryEnvelope(target: SentryTarget, notice: Notice, now: Date, release?: string): string {
  const eventId = randomUUID().replace(/-/g, '');
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: 'node',
    level: notice.level,
    logger: 'harbor',
    environment: 'daemon',
    release,
    message: { formatted: notice.message },
    tags: { job: notice.key.split(':')[0] },
    extra: notice.extra ?? {},
  };
  return [
    JSON.stringify({ event_id: eventId, sent_at: now.toISOString(), dsn: target.dsn }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');
}

export function makeReporter(
  dsn: string | undefined,
  fetchImpl: typeof fetch = fetch,
  log: (line: string) => void = (line) => console.log(line),
) {
  const target = sentryTarget(dsn);
  const said = new Set<string>();
  return {
    /** forget a key so the same trouble can be reported again later */
    clear(key: string): void {
      said.delete(key);
    },
    async say(notice: Notice, now: Date = new Date()): Promise<void> {
      if (said.has(notice.key)) return;
      said.add(notice.key);
      log(`[harbor] ${notice.level}: ${notice.message}`);
      if (!target) return;
      try {
        await fetchImpl(target.url, {
          method: 'POST',
          headers: { 'content-type': 'application/x-sentry-envelope' },
          body: sentryEnvelope(target, notice, now),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        log(`[harbor] could not reach Sentry: ${String(e).slice(0, 120)}`);
      }
    },
  };
}
