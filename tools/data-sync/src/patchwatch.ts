/**
 * Patch watch (052) — the pure half: what CIG's "Patch Notes" forum
 * says about the patch cycle, read from thread titles, and whether a
 * LIVE thread's own opening confirms a release.
 *
 * A title is a claim, not a fact: a release needs a LIVE title NEWER
 * than the known version, posted by CIG staff, AND that thread's
 * opening sentence saying so for the same version. The build number
 * in that sentence is never trusted — CIG copy-pastes it (4.10.1 and
 * 4.10.3 both read LIVE.12650677, 4.8 and 4.9 both LIVE.1825000).
 *
 * No I/O here; the fetch and the writer live in patchwatch-run.ts.
 */

export const FORUM_CHANNEL_ID = '190048';
export const THREAD_URL_BASE =
  'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/';

/** the fields of a Spectrum forum thread the watch reads */
export interface ForumThread {
  id: string;
  slug: string;
  subject: string;
  /** unix seconds */
  time_created: number;
  member?: { meta?: { badges?: { name?: string }[] } };
}

export type Audience = 'evocati' | 'wave-1' | 'wave-2' | 'wave-3' | 'all-waves' | 'all-backers';

export interface ThreadFacts {
  /** as the title spells it: "5.0", "4.10.3", "4.6.0" */
  version: string;
  channel: 'PTU' | 'LIVE';
  /** who a PTU build is open to; null when the brackets do not say */
  audience: Audience | null;
  /** release candidate number, when the title carries one */
  rc: number | null;
  build: string | null;
  /** notes = a build's own thread; hotfix = a point release posted as
   * a hotfix; hotfix-central = the pinned thread CIG renames in place */
  kind: 'notes' | 'hotfix' | 'hotfix-central';
}

// ---- versions -------------------------------------------------------

/** "4.10.0" → [4, 10]; trailing zeros are not a different patch */
export function parseVersion(raw: string): number[] | null {
  if (!/^\d{1,3}(\.\d{1,3}){0,3}$/.test(raw.trim())) return null;
  const parts = raw.trim().split('.').map(Number);
  while (parts.length > 1 && parts[parts.length - 1] === 0) parts.pop();
  return parts;
}

/** one key per patch: "4.10.0" and "4.10" are both "4.10" — the same
 * rule the pu_versions trigger applies (00100) */
export function versionKey(raw: string): string | null {
  return parseVersion(raw)?.join('.') ?? null;
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error(`not a version: ${!pa ? a : b}`);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** the newest of the known LIVE versions (pu_versions rows) */
export function newestVersion(versions: readonly string[]): string | null {
  let best: string | null = null;
  for (const v of versions) {
    if (!parseVersion(v)) continue;
    if (best === null || compareVersions(v, best) > 0) best = v;
  }
  return best;
}

// ---- titles ---------------------------------------------------------

function audienceOf(subject: string): Audience | null {
  // the leading bracket, in every shape CIG has typed it:
  // "[All Waves]", "(All Waves PTU)", "[Evocati PTU NDA)"
  const m = /^\s*[[(]([^\])]{1,40})[\])]/.exec(subject);
  if (!m) return null;
  const tag = m[1].toLowerCase();
  if (/\b(evo|evocati|etf)\b/.test(tag)) return 'evocati';
  const wave = /\bwave\s*([123])\b/.exec(tag);
  if (wave) return `wave-${wave[1]}` as Audience;
  if (/\ball\s+waves?\b/.test(tag)) return 'all-waves';
  if (/\ball\s+backers?\b/.test(tag)) return 'all-backers';
  return null;
}

/**
 * What a thread title says, or null when it is not a build's thread
 * (design docs, tech previews, one-off playtests).
 */
export function classifyThread(subject: string): ThreadFacts | null {
  const v = /Star Citizen Alpha\s+(\d{1,2}(?:\.\d{1,3}){1,2})(?!\.?\d)/i.exec(subject);
  if (!v || !parseVersion(v[1])) return null;
  const rest = subject.slice(v.index + v[0].length);
  const isPtu = /\bE?PTU\b/i.test(subject);
  const isLive = /\bLIVE\b/.test(subject);
  const build = /(?<![\d.])(\d{7,9})(?![\d.])/.exec(rest)?.[1] ?? null;
  if (isPtu) {
    if (!/\bPatch Notes\b/i.test(subject)) return null;
    const rc = /\bRC\s?(\d{1,2})\b/i.exec(subject);
    return {
      version: v[1],
      channel: 'PTU',
      audience: audienceOf(subject),
      rc: rc ? Number(rc[1]) : null,
      build,
      kind: 'notes',
    };
  }
  if (!isLive) return null;
  const kind = /\bHotfix Central\b/i.test(subject)
    ? 'hotfix-central'
    : /\bHotfix\b/i.test(subject)
      ? 'hotfix'
      : /\bRelease Notes\b/i.test(subject)
        ? 'notes'
        : null;
  if (!kind) return null;
  return { version: v[1], channel: 'LIVE', audience: null, rc: null, build, kind };
}

/** posted by CIG: every thread in this forum carries the Developer
 * badge on its author (200 of 200 sampled, 2026-12-10) */
export function isStaffThread(thread: ForumThread): boolean {
  return (thread.member?.meta?.badges ?? []).some((b) => b.name === 'Developer');
}

// ---- the cycle ------------------------------------------------------

export interface CycleVersion {
  /** the shortest spelling seen ("5.0") — what users call the patch */
  version: string;
  key: string;
  /** the newest PTU build's audience */
  audience: Audience | null;
  /** highest release candidate posted */
  rc: number | null;
  /** newest PTU build */
  build: string | null;
  /** PTU build threads so far */
  builds: number;
  ptuSince: Date | null;
  rcSince: Date | null;
  /** the newest PTU thread */
  thread: { id: string; slug: string; at: Date } | null;
  /** a LIVE notes/hotfix thread for this version — a release CANDIDATE
   * until its opening confirms it */
  live: { id: string; slug: string; at: Date } | null;
}

export interface Cycle {
  /** versions newer than the known LIVE one, oldest first */
  inFlight: CycleVersion[];
  /** the oldest in-flight version with a LIVE thread */
  candidate: CycleVersion | null;
  /** threads read / staff threads classified */
  read: number;
  classified: number;
}

/**
 * The patch cycle from one page of threads. `knownLive` is the newest
 * version already recorded as live (null on an empty table: nothing
 * is in flight then — a first run never declares history a release).
 */
export function readCycle(threads: readonly ForumThread[], knownLive: string | null): Cycle {
  const byKey = new Map<string, CycleVersion>();
  let classified = 0;
  for (const t of [...threads].sort((a, b) => a.time_created - b.time_created)) {
    if (!isStaffThread(t)) continue;
    const facts = classifyThread(t.subject);
    if (!facts) continue;
    classified += 1;
    const key = versionKey(facts.version)!;
    if (knownLive === null || compareVersions(facts.version, knownLive) <= 0) continue;
    let c = byKey.get(key);
    if (!c) {
      c = {
        version: facts.version, key, audience: null, rc: null, build: null, builds: 0,
        ptuSince: null, rcSince: null, thread: null, live: null,
      };
      byKey.set(key, c);
    }
    if (facts.version.length < c.version.length) c.version = facts.version;
    const at = new Date(t.time_created * 1000);
    if (facts.channel === 'PTU') {
      c.builds += 1;
      c.ptuSince ??= at;
      c.audience = facts.audience ?? c.audience;
      c.build = facts.build ?? c.build;
      c.thread = { id: t.id, slug: t.slug, at };
      if (facts.rc !== null) {
        c.rcSince ??= at;
        c.rc = Math.max(c.rc ?? 0, facts.rc);
      }
    } else if (facts.kind !== 'hotfix-central') {
      // the first LIVE thread of a version is its release; the renamed
      // hotfix-central thread never is (its notes thread exists)
      c.live ??= { id: t.id, slug: t.slug, at };
    }
  }
  const inFlight = [...byKey.values()].sort((a, b) => compareVersions(a.version, b.version));
  return {
    inFlight,
    candidate: inFlight.find((c) => c.live !== null) ?? null,
    read: threads.length,
    classified,
  };
}

// ---- a LIVE thread's opening ---------------------------------------

/** the text blocks of a Spectrum thread body, as the API returns them */
export interface ThreadBody {
  content_blocks?: { type?: string; data?: unknown }[];
}

export interface Opening {
  /** "…has now been released onto the LIVE Environment" is there */
  released: boolean;
  /** the version that sentence names */
  sentenceVersion: string | null;
  /** the x.y.z of "VERSION x.y.z-LIVE.nnn" (the build is ignored) */
  tokenVersion: string | null;
  /** CIG's "Long Term Persistence: …" line, verbatim */
  ltp: string | null;
}

const OPENING_LINES = 14;

function openingLines(body: ThreadBody): string[] {
  const lines: string[] = [];
  for (const block of body.content_blocks ?? []) {
    if (block.type !== 'text' || typeof block.data !== 'object' || block.data === null) continue;
    const blocks = (block.data as { blocks?: { text?: unknown }[] }).blocks ?? [];
    for (const b of blocks) {
      if (typeof b.text === 'string' && b.text.trim()) lines.push(b.text.trim());
      if (lines.length >= OPENING_LINES) return lines;
    }
  }
  return lines;
}

export function readOpening(body: ThreadBody): Opening {
  const out: Opening = { released: false, sentenceVersion: null, tokenVersion: null, ltp: null };
  for (const line of openingLines(body)) {
    const s = /Alpha Patch\s+(\d{1,2}(?:\.\d{1,3}){1,2})\s+has now been released onto the LIVE Environment/i.exec(line);
    if (s && !out.released) {
      out.released = true;
      out.sentenceVersion = s[1];
      const token = /VERSION\s+(\d{1,2}\.\d{1,3}(?:\.\d{1,3})?)-LIVE\b/i.exec(line);
      out.tokenVersion = token ? token[1] : null;
    }
    const ltp = /^Long Term Persistence:\s*(.{1,80})$/i.exec(line);
    if (ltp && out.ltp === null) out.ltp = ltp[1].trim();
  }
  return out;
}

/**
 * The release is confirmed when the opening says "released onto the
 * LIVE Environment" for the candidate's version — in the sentence or
 * in the launcher token (the 4.8.2 notes name 4.8.1 in the sentence
 * and 4.8.2 in the token).
 */
export function confirmsRelease(candidateVersion: string, opening: Opening): boolean {
  if (!opening.released) return false;
  const key = versionKey(candidateVersion);
  return (
    (opening.sentenceVersion !== null && versionKey(opening.sentenceVersion) === key) ||
    (opening.tokenVersion !== null && versionKey(opening.tokenVersion) === key)
  );
}

/** the string recorded in pu_versions: the launcher's x.y.z when the
 * opening carries it for this patch (UEX's spelling), else the title's */
export function releaseVersion(candidateVersion: string, opening: Opening): string {
  return opening.tokenVersion !== null &&
    versionKey(opening.tokenVersion) === versionKey(candidateVersion)
    ? opening.tokenVersion
    : candidateVersion;
}

// ---- words for the web line ----------------------------------------

export const AUDIENCE_LABEL: Record<Audience, string> = {
  evocati: 'Evocati',
  'wave-1': 'wave 1',
  'wave-2': 'wave 2',
  'wave-3': 'wave 3',
  'all-waves': 'all waves',
  'all-backers': 'all backers',
};
