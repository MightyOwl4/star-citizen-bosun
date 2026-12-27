/**
 * The harbor watch (052): `npm run harbor` — the long-running process
 * on the box. Five jobs on its own clock:
 *
 *   patch watch   forum → patch_cycle / pu_versions   10 min (5 near a release)
 *   uex poll      UEX's LIVE version, second opinion  hourly
 *   data sync     the wiki snapshot (`npm run sync`)  every 3 h,
 *                 then crafting on its own if SCMDB has a newer build (073)
 *   logbook prune history older than 90 days (056)    daily
 *   uex feed      UEX's newest listings → the monitor  every minute (072)
 *
 * A job that fails logs, may report, and waits for its next turn; it
 * never takes the others down. Docker's `restart: always` is the
 * supervisor and the single-instance guarantee. See HARBOR.md.
 */
import { spawn } from 'node:child_process';
import { makePool } from '../src/db.ts';
import {
  BLIND_AFTER,
  FAILING_AFTER,
  blindNotice,
  crashNotice,
  disagreeNotice,
  failingNotice,
  nextFeedDelayMs,
  nextWatchDelayMs,
  paceFromEnv,
  watchNotices,
} from '../src/harbor.ts';
import { compareVersions } from '../src/patchwatch.ts';
import { pollUexVersion, runPatchWatch, spectrumForum, type WatchResult } from '../src/patchwatch-run.ts';
import { pruneLogbook } from '../src/logbook-prune.ts';
import { knownListingIds, noteFeedFailure, runFeedTick } from '../src/uex-feed.ts';
import { HEARTBEAT_MIN, makeReporter, sendHeartbeat } from '../src/report.ts';

const pace = paceFromEnv(process.env);
const reporter = makeReporter(process.env.SENTRY_DSN);
const pool = makePool();
const forum = spectrumForum();
const log = (line: string) => console.log(`${new Date().toISOString()} [harbor] ${line}`);

let stopping = false;
const timers = new Set<NodeJS.Timeout>();
function later(ms: number, job: () => Promise<void>): void {
  if (stopping) return;
  const t = setTimeout(() => {
    timers.delete(t);
    void job();
  }, ms);
  timers.add(t);
}

// ---- patch watch ----------------------------------------------------
let watchFailures = 0;
async function watchTick(): Promise<void> {
  let result: WatchResult | null = null;
  try {
    result = await runPatchWatch(pool, forum);
    if (watchFailures >= BLIND_AFTER) {
      reporter.clear('blind');
      await reporter.say({ level: 'info', key: `sees:${Date.now()}`, message: 'patch watch can read the forum again' });
    }
    watchFailures = 0;
    if (result.changed > 0 || result.released) {
      log(`watch: known ${result.knownLive ?? '-'} · in flight ${result.inFlight.map((c) => c.version).join(', ') || '-'} · changed ${result.changed}`);
    }
    for (const n of watchNotices(result, new Date())) await reporter.say(n);
  } catch (e) {
    watchFailures += 1;
    log(`watch failed (${watchFailures}): ${String(e).slice(0, 200)}`);
    const n = blindNotice(watchFailures, e);
    if (n) await reporter.say(n);
  }
  later(nextWatchDelayMs(pace, result, watchFailures), watchTick);
}

// ---- uex second opinion --------------------------------------------
let uexFailures = 0;
async function uexTick(): Promise<void> {
  const token = process.env.UEX_API_TOKEN;
  if (token) {
    try {
      const { live, recorded } = await pollUexVersion(pool, token);
      if (recorded) {
        log(`uex: ${live} is LIVE (recorded by the UEX poll)`);
        await reporter.say({ level: 'info', key: `uex-released:${live}`, message: `UEX poll: ${live} is LIVE (the forum had not declared it)` });
      }
      const declared = await pool.query<{ version: string; seen_at: Date }>(
        `select version, seen_at from pu_versions where source = 'spectrum' order by seen_at desc limit 1`,
      );
      const d = declared.rows[0];
      const n = disagreeNotice(
        d ? { version: d.version, seenAt: d.seen_at } : null,
        live,
        d ? compareVersions(live, d.version) < 0 : false,
        new Date(),
      );
      if (n) await reporter.say(n);
      uexFailures = 0;
    } catch (e) {
      uexFailures += 1;
      log(`uex failed (${uexFailures}): ${String(e).slice(0, 200)}`);
      const f = failingNotice('uex poll', uexFailures, e, new Date());
      if (f) await reporter.say(f);
    }
  }
  later(pace.uexMin * 60_000, uexTick);
}

// ---- uex feed (072) -------------------------------------------------
// One read of UEX's newest listings for everybody; the database checks
// the watches. What the box remembers is which listings it has seen —
// seeded from the table, so a restart announces nothing twice.
let feedKnown: Set<number> | null = null;
let feedFailures = 0;
let feedTicks = 0;
let feedFresh = 0;
let feedHits = 0;
async function feedTick(): Promise<void> {
  try {
    feedKnown ??= await knownListingIds(pool);
    const tick = await runFeedTick(pool, feedKnown, process.env.UEX_API_TOKEN);
    if (feedFailures >= FAILING_AFTER) {
      await reporter.say({ level: 'info', key: `feed-back:${Date.now()}`, message: 'uex feed can be read again' });
    }
    feedFailures = 0;
    feedTicks += 1;
    feedFresh += tick.fresh;
    feedHits += tick.hits;
    // one line an hour: a line a minute would bury the log
    if (feedTicks % 60 === 0) {
      log(`feed: ${feedTicks} reads, ${feedFresh} new listings and ${feedHits} hits in the last 60`);
      feedFresh = 0;
      feedHits = 0;
    }
  } catch (e) {
    feedFailures += 1;
    log(`feed failed (${feedFailures}): ${String(e).slice(0, 200)}`);
    // the tab says "UEX is not answering"; a database that is down cannot be told
    await noteFeedFailure(pool, e).catch(() => undefined);
    const f = failingNotice('uex feed', feedFailures, e, new Date());
    if (f) await reporter.say(f);
  }
  later(nextFeedDelayMs(pace, feedFailures), feedTick);
}

// ---- game-data sync -------------------------------------------------
const SYNC_TIMEOUT_MS = 45 * 60_000;
let syncFailures = 0;
let craftingFailures = 0;
function runSync(): Promise<number> {
  return runChild(['tsx', 'src/cli.ts', '--channel', 'LIVE', '--trigger', 'schedule']);
}
/** Crafting on its own (073): SCMDB has a patch within hours, the wiki
 * within a week, so crafting moves ahead of the snapshot in between.
 * `--if-newer` makes the usual run one small request. */
function runCraftingRefresh(): Promise<number> {
  return runChild(['tsx', 'scripts/refresh-crafting.mts', '--channel', 'LIVE', '--if-newer']);
}
function runChild(argv: string[]): Promise<number> {
  return new Promise((resolve) => {
    // its own process: the sync CLI exits on its own terms and holds
    // far more memory than the watch should ever keep
    const child = spawn('npx', argv, {
      stdio: 'inherit',
      env: process.env,
    });
    const kill = setTimeout(() => child.kill('SIGKILL'), SYNC_TIMEOUT_MS);
    child.on('exit', (code) => {
      clearTimeout(kill);
      resolve(code ?? 1);
    });
    child.on('error', () => {
      clearTimeout(kill);
      resolve(1);
    });
  });
}
async function syncTick(): Promise<void> {
  log('sync: starting');
  const code = await runSync();
  log(`sync: exit ${code}`);
  syncFailures = code === 0 ? 0 : syncFailures + 1;
  // the sync's own output (and its error) is in the container log
  const f = failingNotice('game-data sync', syncFailures, `exit ${code}`, new Date());
  if (f) await reporter.say(f);
  // after the snapshot, never instead of it: a new wiki build has just
  // written its own crafting, and then this finds nothing to do
  const crafting = await runCraftingRefresh();
  log(`crafting refresh: exit ${crafting}`);
  craftingFailures = crafting === 0 ? 0 : craftingFailures + 1;
  const cf = failingNotice('crafting refresh', craftingFailures, `exit ${crafting}`, new Date());
  if (cf) await reporter.say(cf);
  later(pace.syncHours * 3_600_000, syncTick);
}

// ---- logbook prune (056) -------------------------------------------
// The server keeps 90 days of a player's logbook history. The role on
// this box may run the prune function and cannot read the tables.
let pruneFailures = 0;
async function pruneTick(): Promise<void> {
  try {
    const r = await pruneLogbook(pool);
    pruneFailures = 0;
    if (r.deleted > 0 || r.capped) {
      log(`logbook prune: ${r.deleted} events older than 90 days removed in ${r.batches} batches${r.capped ? ' — stopped at the ceiling, more remain' : ''}`);
    }
    if (r.capped) {
      await reporter.say({
        level: 'warning',
        key: `prune-capped:${new Date().toISOString().slice(0, 10)}`,
        message: 'harbor: the logbook prune hit its ceiling — a backlog larger than one run clears',
        extra: { ...r },
      });
    }
  } catch (e) {
    pruneFailures += 1;
    log(`logbook prune failed (${pruneFailures}): ${String(e).slice(0, 200)}`);
    const f = failingNotice('logbook prune', pruneFailures, e, new Date());
    if (f) await reporter.say(f);
  }
  later(pace.pruneHours * 3_600_000, pruneTick);
}

// ---- heartbeat ------------------------------------------------------
// On its own clock, whatever the jobs are doing: it says the BOX is
// alive. Sentry alerts when these stop — the one thing a dead box
// cannot report. A refused heartbeat is itself reported, once a day.
async function heartbeatTick(): Promise<void> {
  try {
    await sendHeartbeat(process.env.SENTRY_DSN);
  } catch (e) {
    log(`heartbeat failed: ${String(e).slice(0, 160)}`);
    await reporter.say({
      level: 'warning',
      key: `heartbeat:${new Date().toISOString().slice(0, 10)}`,
      message: 'harbor: Sentry did not accept the heartbeat — a dead box would go unnoticed',
      extra: { error: String(e).slice(0, 300) },
    });
  }
  later(HEARTBEAT_MIN * 60_000, heartbeatTick);
}

// ---- lifecycle ------------------------------------------------------
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log(`${signal}: stopping`);
  for (const t of timers) clearTimeout(t);
  await pool.end().catch(() => {});
  process.exit(0);
}
// a bug outside any job's try/catch: tell the owner, then die and let
// Docker bring a clean process back (crash-only — no limping on)
async function crash(kind: string, error: unknown): Promise<void> {
  console.error(error);
  if (!stopping) await reporter.say(crashNotice(kind, error, new Date()));
  process.exit(1);
}
process.on('uncaughtException', (e) => void crash('uncaught exception', e));
process.on('unhandledRejection', (e) => void crash('unhandled rejection', e));
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

// which release this is, as the self-update stamps it (HARBOR_REV)
const rev = process.env.HARBOR_REV?.trim() || null;
log(`up${rev ? ` (${rev})` : ''} — watch ${pace.watchMin} min (${pace.watchRcMin} near a release), uex ${pace.uexMin} min, sync ${pace.syncHours} h, logbook prune ${pace.pruneHours} h, uex feed ${pace.feedSec ? `${pace.feedSec} s` : 'off'}` +
  `${process.env.SENTRY_DSN ? '' : ' · no SENTRY_DSN: notices go to the log only'}` +
  `${process.env.UEX_API_TOKEN ? '' : ' · no UEX_API_TOKEN: the second opinion is off'}`);
// said on every start: a deploy shows as one event, a crash loop as many
void reporter.say({
  level: 'info',
  key: 'up',
  message: rev ? `harbor is up (${rev})` : 'harbor is up',
  extra: { rev, pace, sentry: Boolean(process.env.SENTRY_DSN), uex: Boolean(process.env.UEX_API_TOKEN) },
});
void heartbeatTick();
void watchTick();
later(30_000, uexTick);
// the first sync waits a few minutes so a crash-loop cannot hammer the wiki
later(5 * 60_000, syncTick);
// well clear of the first sync; then once a day
later(20 * 60_000, pruneTick);
// the UEX monitor's feed (072): its own minute, off with HARBOR_FEED_SEC=0
if (pace.feedSec > 0) later(45_000, feedTick);
