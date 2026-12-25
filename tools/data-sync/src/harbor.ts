/**
 * The harbor watch (052; the seed of 037's daemon) — the pure part:
 * how often each job runs, and what is worth telling the owner.
 *
 * One process on one box owns the clock for the jobs GitHub's
 * scheduler cannot be trusted with. Crash-only: everything that must
 * survive a restart is in the database.
 */
import type { WatchResult } from './patchwatch-run.ts';

export interface Pace {
  /** minutes between forum reads when nothing is close */
  watchMin: number;
  /** minutes between forum reads while a release candidate is open */
  watchRcMin: number;
  /** minutes between UEX version polls */
  uexMin: number;
  /** hours between game-data syncs */
  syncHours: number;
  /** hours between logbook prunes (056: history older than 90 days) */
  pruneHours: number;
  /** seconds between reads of UEX's newest listings (072); 0 = the job is off */
  feedSec: number;
}

export const DEFAULT_PACE: Pace = { watchMin: 10, watchRcMin: 5, uexMin: 60, syncHours: 3, pruneHours: 24, feedSec: 60 };

const MIN = 60_000;
const MAX_BACKOFF_MS = 60 * MIN;

function positive(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  return raw !== undefined && Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/** the pace from the environment; nonsense falls back, never to zero */
export function paceFromEnv(env: Record<string, string | undefined>): Pace {
  return {
    watchMin: positive(env.HARBOR_WATCH_MIN, DEFAULT_PACE.watchMin, 2, 720),
    watchRcMin: positive(env.HARBOR_WATCH_RC_MIN, DEFAULT_PACE.watchRcMin, 2, 720),
    uexMin: positive(env.HARBOR_UEX_MIN, DEFAULT_PACE.uexMin, 10, 1440),
    syncHours: positive(env.HARBOR_SYNC_HOURS, DEFAULT_PACE.syncHours, 1, 48),
    pruneHours: positive(env.HARBOR_PRUNE_HOURS, DEFAULT_PACE.pruneHours, 1, 168),
    // 0 switches the job off; anything else below 30 s is nonsense
    feedSec: env.HARBOR_FEED_SEC?.trim() === '0' ? 0 : positive(env.HARBOR_FEED_SEC, DEFAULT_PACE.feedSec, 30, 3600),
  };
}

/**
 * When the forum is read next. Close to a release (an RC is open, or a
 * LIVE title waits for its thread to confirm) the watch looks more
 * often; after failures it backs off, doubling up to an hour, so a
 * forum that refuses us is not hammered.
 */
export function nextWatchDelayMs(pace: Pace, last: WatchResult | null, failures: number): number {
  if (failures > 0) {
    return Math.min(pace.watchMin * MIN * 2 ** (failures - 1), MAX_BACKOFF_MS);
  }
  const close = last !== null && (last.rcOpen || last.candidate !== null);
  return (close ? Math.min(pace.watchRcMin, pace.watchMin) : pace.watchMin) * MIN;
}

/**
 * When UEX's feed is read next (072). After failures it backs off,
 * doubling up to a quarter of an hour: a UEX that is down is not
 * asked every minute, and the monitor is back within 15 minutes of
 * UEX being back.
 */
export function nextFeedDelayMs(pace: Pace, failures: number): number {
  const base = pace.feedSec * 1000;
  return failures > 0 ? Math.min(base * 2 ** (failures - 1), 15 * MIN) : base;
}

/** consecutive failed forum reads before the watch calls itself blind */
export const BLIND_AFTER = 3;
/** a LIVE title unconfirmed by its thread for this long is reported */
export const CANDIDATE_REPORT_MS = 60 * MIN;
/** the sources may disagree this long after a forum-declared release */
export const DISAGREE_AFTER_MS = 24 * 60 * MIN;

export interface Notice {
  level: 'info' | 'warning' | 'error';
  message: string;
  /** one notice per key per process: repeats are swallowed */
  key: string;
  extra?: Record<string, unknown>;
}

/** what a finished forum tick is worth saying */
export function watchNotices(res: WatchResult, now: Date): Notice[] {
  const out: Notice[] = [];
  if (res.released) {
    out.push({
      level: 'info',
      key: `released:${res.released}`,
      message: `patch watch: ${res.released} is LIVE (declared from the forum)`,
      extra: { previous: res.knownLive },
    });
  }
  if (res.candidate && now.getTime() - res.candidate.since.getTime() >= CANDIDATE_REPORT_MS) {
    out.push({
      level: 'warning',
      key: `candidate:${res.candidate.version}`,
      message: `patch watch: a LIVE title for ${res.candidate.version} is unconfirmed by its thread for over an hour`,
      extra: { since: res.candidate.since.toISOString() },
    });
  }
  return out;
}

/** the forum cannot be read: said once when it starts, once when it ends */
export function blindNotice(failures: number, error: unknown): Notice | null {
  if (failures !== BLIND_AFTER) return null;
  return {
    level: 'warning',
    key: 'blind',
    message: `patch watch is blind: ${BLIND_AFTER} forum reads failed in a row — the UEX poll carries on`,
    extra: { error: String(error).slice(0, 300) },
  };
}

/** consecutive failures of a timed job before the owner is told */
export const FAILING_AFTER = 3;

/** a job (uex poll, data sync) keeps failing: said at the third in a
 * row, once — the log has every one */
export function failingNotice(job: string, failures: number, error: unknown, now: Date): Notice | null {
  if (failures !== FAILING_AFTER) return null;
  return {
    level: 'warning',
    // dated: the same job failing again next week is news again
    key: `failing:${job}:${now.toISOString().slice(0, 10)}`,
    message: `harbor: ${job} failed ${FAILING_AFTER} times in a row`,
    extra: { error: String(error).slice(0, 300) },
  };
}

/** the process itself fell over — reported before it exits and Docker
 * brings it back */
export function crashNotice(kind: string, error: unknown, now: Date): Notice {
  const e = error instanceof Error ? error : new Error(String(error));
  return {
    level: 'error',
    key: `crash:${now.getTime()}`,
    message: `harbor crashed (${kind}): ${e.message.slice(0, 200)}`,
    extra: { stack: (e.stack ?? '').slice(0, 2000) },
  };
}

/**
 * The forum declared a release UEX still does not show a day later —
 * a human should look (nothing is undone automatically).
 */
export function disagreeNotice(
  declared: { version: string; seenAt: Date } | null,
  uexLive: string,
  uexIsOlder: boolean,
  now: Date,
): Notice | null {
  if (!declared || !uexIsOlder) return null;
  if (now.getTime() - declared.seenAt.getTime() < DISAGREE_AFTER_MS) return null;
  return {
    level: 'warning',
    key: `disagree:${declared.version}`,
    message: `patch watch declared ${declared.version} live over a day ago, UEX still says ${uexLive}`,
    extra: { declaredAt: declared.seenAt.toISOString() },
  };
}
