/**
 * Patch watch (052) — the I/O half: read CIG's Patch Notes forum,
 * keep patch_cycle, and record a confirmed release in pu_versions.
 *
 * One tick is one forum request (plus one thread body while a LIVE
 * candidate is unconfirmed). Every write is a fixed point: a tick that
 * learns nothing changes no row, so the tick rate is not a write rate.
 */
import type pg from 'pg';
import {
  FORUM_CHANNEL_ID,
  THREAD_URL_BASE,
  compareVersions,
  confirmsRelease,
  newestVersion,
  readCycle,
  readOpening,
  releaseVersion,
  type CycleVersion,
  type ForumThread,
  type ThreadBody,
} from './patchwatch.ts';
import { UEX_BASE } from './uex.ts';

const SPECTRUM_API = 'https://robertsspaceindustries.com/api/spectrum';
/** an honest name: who is asking and where to find them */
export const USER_AGENT = 'bosun-patch-watch/1 (+https://sc-bosun.space)';
const TIMEOUT_MS = 20_000;

export interface Forum {
  /** the newest threads of the Patch Notes forum (one page) */
  threads(): Promise<ForumThread[]>;
  /** one thread's body, by slug */
  body(slug: string): Promise<ThreadBody>;
}

async function spectrumPost(fetchImpl: typeof fetch, path: string, payload: unknown): Promise<unknown> {
  const res = await fetchImpl(`${SPECTRUM_API}/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': USER_AGENT },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`spectrum ${path} -> ${res.status}`);
  const parsed = (await res.json()) as { success?: unknown; data?: unknown; msg?: unknown };
  if (parsed.success !== 1 || typeof parsed.data !== 'object' || parsed.data === null) {
    throw new Error(`spectrum ${path} -> not ok (${String(parsed.msg ?? 'no message').slice(0, 80)})`);
  }
  return parsed.data;
}

/** the real forum, read anonymously through Spectrum's own web API */
export function spectrumForum(fetchImpl: typeof fetch = fetch): Forum {
  return {
    async threads() {
      const data = (await spectrumPost(fetchImpl, 'forum/channel/threads', {
        channel_id: FORUM_CHANNEL_ID, page: 1, sort: 'newest', label_id: null,
      })) as { threads?: unknown };
      if (!Array.isArray(data.threads)) throw new Error('spectrum threads -> no thread list');
      return (data.threads as Record<string, unknown>[]).filter(
        (t): t is Record<string, unknown> =>
          typeof t.id === 'string' && typeof t.slug === 'string' &&
          typeof t.subject === 'string' && typeof t.time_created === 'number',
      ) as unknown as ForumThread[];
    },
    async body(slug) {
      return (await spectrumPost(fetchImpl, 'forum/thread/nested', {
        slug, sort: 'votes', target_reply_id: null,
      })) as ThreadBody;
    },
  };
}

export interface WatchResult {
  /** the newest LIVE version on record before this tick */
  knownLive: string | null;
  inFlight: CycleVersion[];
  /** the version this tick declared live, as written to pu_versions */
  released: string | null;
  /** a LIVE title its thread has not confirmed, and since when */
  candidate: { version: string; since: Date } | null;
  /** a release candidate is open: the release is days away */
  rcOpen: boolean;
  /** patch_cycle rows this tick actually changed */
  changed: number;
}

const urlOf = (slug: string | undefined): string | null => (slug ? THREAD_URL_BASE + slug : null);

/**
 * One tick. Never throws for "nothing new"; throws when the forum
 * cannot be read (the caller counts those and reports the watch blind).
 */
export async function runPatchWatch(pool: pg.Pool, forum: Forum, now: Date = new Date()): Promise<WatchResult> {
  const known = await pool.query<{ version: string }>('select version from pu_versions');
  const knownLive = newestVersion(known.rows.map((r) => r.version));
  const cycle = readCycle(await forum.threads(), knownLive);

  let changed = 0;
  for (const c of cycle.inFlight) {
    // the row only moves when a fact does (is distinct from) — a quiet
    // tick rewrites nothing and updated_at keeps meaning "last news"
    // The forum page holds the 50 newest threads: a long PTU scrolls
    // its own first builds off it, so the count never shrinks and the
    // "since" dates never move later (greatest / least).
    const res = await pool.query(
      `insert into patch_cycle
         (version_key, version, channel, audience, rc, build, builds,
          ptu_since, rc_since, thread_url, live_thread_url, updated_at)
       values ($1, $2, 'PTU', $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (version_key) do update set
         version = excluded.version, audience = excluded.audience, rc = excluded.rc,
         build = excluded.build,
         builds = greatest(patch_cycle.builds, excluded.builds),
         ptu_since = least(patch_cycle.ptu_since, excluded.ptu_since),
         rc_since = least(patch_cycle.rc_since, excluded.rc_since),
         thread_url = excluded.thread_url,
         live_thread_url = excluded.live_thread_url, updated_at = excluded.updated_at
       where patch_cycle.channel = 'PTU' and
         (patch_cycle.version, patch_cycle.audience, patch_cycle.rc, patch_cycle.build,
          patch_cycle.builds, patch_cycle.ptu_since, patch_cycle.rc_since,
          patch_cycle.thread_url, patch_cycle.live_thread_url)
         is distinct from
         (excluded.version, excluded.audience, excluded.rc, excluded.build,
          greatest(patch_cycle.builds, excluded.builds),
          least(patch_cycle.ptu_since, excluded.ptu_since),
          least(patch_cycle.rc_since, excluded.rc_since),
          excluded.thread_url, excluded.live_thread_url)`,
      [
        c.key, c.version, c.audience, c.rc, c.build, c.builds, c.ptuSince, c.rcSince,
        urlOf(c.thread?.slug), urlOf(c.live?.slug), now,
      ],
    );
    changed += res.rowCount ?? 0;
  }

  let released: string | null = null;
  let candidate: WatchResult['candidate'] = null;
  const cand = cycle.candidate;
  if (cand?.live) {
    const opening = readOpening(await forum.body(cand.live.slug));
    if (confirmsRelease(cand.version, opening)) {
      const version = releaseVersion(cand.version, opening);
      const client = await pool.connect();
      try {
        await client.query('begin');
        // append-only; 00100's trigger drops a second spelling of a
        // patch the UEX poll already recorded
        await client.query(
          `insert into pu_versions (version, seen_at, source) values ($1, $2, 'spectrum')
           on conflict (version) do nothing`,
          [version, now],
        );
        const upd = await client.query(
          `update patch_cycle set channel = 'LIVE', released_at = $2, candidate_since = null,
                  live_thread_url = $3, ltp = $4, updated_at = $2
            where version_key = $1 and channel = 'PTU'`,
          [cand.key, now, urlOf(cand.live.slug), opening.ltp],
        );
        changed += upd.rowCount ?? 0;
        await client.query('commit');
      } catch (e) {
        await client.query('rollback');
        throw e;
      } finally {
        client.release();
      }
      released = version;
    } else {
      const res = await pool.query<{ candidate_since: Date }>(
        `update patch_cycle set candidate_since = coalesce(candidate_since, $2),
                updated_at = case when candidate_since is null then $2 else updated_at end
          where version_key = $1 and channel = 'PTU'
        returning candidate_since`,
        [cand.key, now],
      );
      candidate = { version: cand.version, since: res.rows[0]?.candidate_since ?? now };
    }
  }

  return {
    knownLive,
    inFlight: cycle.inFlight,
    released,
    candidate,
    rcOpen: cycle.inFlight.some((c) => c.rc !== null),
    changed,
  };
}

/**
 * The second opinion: UEX's own LIVE version (what pu-version.yml asks
 * hourly from GitHub). Returns the version when this call recorded it.
 */
export async function pollUexVersion(
  pool: pg.Pool,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ live: string; recorded: boolean }> {
  const res = await fetchImpl(`${UEX_BASE}/game_versions`, {
    headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET game_versions -> ${res.status}`);
  const live = ((await res.json()) as { data?: { live?: unknown } }).data?.live;
  if (typeof live !== 'string' || !/^\d{1,3}(\.\d{1,3}){0,3}$/.test(live)) {
    throw new Error(`GET game_versions -> suspicious live version: ${String(live).slice(0, 40)}`);
  }
  const ins = await pool.query(
    `insert into pu_versions (version, source) values ($1, 'uex') on conflict (version) do nothing`,
    [live],
  );
  return { live, recorded: (ins.rowCount ?? 0) > 0 };
}

/** which is newer — for the daemon's "the sources disagree" report */
export function isNewer(a: string, b: string | null): boolean {
  return b === null || compareVersions(a, b) > 0;
}
