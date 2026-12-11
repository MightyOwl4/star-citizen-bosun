/**
 * The patch cycle (052): CIG's own calendar — which patch is in PTU,
 * for whom, whether a release candidate is out — as the patch watch
 * reads it from the Patch Notes forum into patch_cycle. Advisory: it
 * never moves the tracked patch; only pu_versions does.
 */
import { buildNewer } from '@/lib/patch';

export interface PatchCycleRow {
  version_key: string;
  /** as CIG spells it ("5.0") */
  version: string;
  channel: 'PTU' | 'LIVE';
  audience: string | null;
  rc: number | null;
  build: string | null;
  builds: number;
  ptu_since: string | null;
  rc_since: string | null;
  thread_url: string | null;
  live_thread_url: string | null;
  /** set while a LIVE thread is up that the watch has not confirmed yet */
  candidate_since?: string | null;
  released_at: string | null;
  /** CIG's "Long Term Persistence: …" line, verbatim */
  ltp: string | null;
}

const AUDIENCE: Record<string, string> = {
  evocati: 'Evocati only',
  'wave-1': 'wave 1',
  'wave-2': 'wave 2',
  'wave-3': 'wave 3',
  'all-waves': 'all waves',
  'all-backers': 'all backers',
};

/** trailing ".0" parts are not a different patch: 5.0.0 = 5.0 */
export function patchKey(version: string): string {
  return version.trim().replace(/(\.0+)+$/, '');
}

/** only CIG's own site is ever linked — the table is public data */
export function cigUrl(url: string | null): string | null {
  return url !== null && url.startsWith('https://robertsspaceindustries.com/') ? url : null;
}

/** the next patch on its way: the oldest one in PTU that is newer than
 * what is live (null when nothing is, or the live version is unknown) */
export function incomingPatch(rows: readonly PatchCycleRow[], live: string): PatchCycleRow | null {
  if (!live) return null;
  const ahead = rows.filter((r) => r.channel === 'PTU' && buildNewer(r.version, live));
  ahead.sort((a, b) => (buildNewer(a.version, b.version) ? 1 : -1));
  return ahead[0] ?? null;
}

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** "5.0 is in PTU for all waves · 17 builds so far · no release
 * candidate yet" — or "… · RC1 since Tue, 15 Dec" */
export function incomingText(row: PatchCycleRow, formatDay: (iso: string) => string = day): string {
  const who = row.audience ? ` for ${AUDIENCE[row.audience] ?? row.audience}` : '';
  const builds = row.builds > 1 ? ` · ${row.builds} builds so far` : '';
  const rc =
    row.rc !== null
      ? ` · release candidate ${row.rc}${row.rc_since ? ` since ${formatDay(row.rc_since)}` : ''}`
      : ' · no release candidate yet';
  return `${row.version} is in PTU${who}${builds}${rc}`;
}

export interface CycleStage {
  /** 0..1 along CIG's cycle — the ring of the patch watch */
  progress: number;
  /** early: closed waves · open: every wave · near: a release candidate */
  band: 'early' | 'open' | 'near';
  /** on the widget's tab: "wave 1", "all waves", "RC 1" */
  short: string;
  /** the same in a few words, for the tooltip */
  label: string;
  /** one sentence on what this stage has meant so far */
  note: string;
}

const WAVE: Record<string, { progress: number; short: string }> = {
  evocati: { progress: 0.15, short: 'Evocati' },
  'wave-1': { progress: 0.3, short: 'wave 1' },
  'wave-2': { progress: 0.4, short: 'wave 2' },
  'wave-3': { progress: 0.5, short: 'wave 3' },
  'all-waves': { progress: 0.65, short: 'all waves' },
  'all-backers': { progress: 0.65, short: 'all backers' },
};

/** where an incoming patch stands on CIG's usual ladder. A stage read
 * off the forum, never a forecast: CIG publishes no dates and patches
 * have sat at every one of these steps for weeks. */
export function cycleStage(row: PatchCycleRow): CycleStage {
  if (row.candidate_since) {
    return {
      progress: 1,
      band: 'near',
      short: 'LIVE?',
      label: 'CIG has posted a LIVE thread',
      note: 'CIG has posted a LIVE thread for it. Bosun is confirming it is the release before saying so.',
    };
  }
  if (row.rc !== null) {
    return {
      progress: row.rc > 1 ? 0.92 : 0.85,
      band: 'near',
      short: `RC ${row.rc}`,
      label: `release candidate ${row.rc}`,
      note: 'A release candidate is out: CIG usually releases within days of one.',
    };
  }
  const wave = row.audience ? WAVE[row.audience] : undefined;
  if (!wave) {
    return {
      progress: 0.1,
      band: 'early',
      short: 'PTU',
      label: 'in PTU',
      note: 'It is on the PTU. No release candidate yet, so no release is close.',
    };
  }
  const open = wave.progress >= 0.65;
  return {
    progress: wave.progress,
    band: open ? 'open' : 'early',
    short: wave.short,
    label: `in PTU for ${AUDIENCE[row.audience ?? ''] ?? wave.short}`,
    note: open
      ? 'Open to every wave, the last step before release candidates. No release candidate yet.'
      : 'Still in closed test waves. A release is not close.',
  };
}

/** what CIG states in the release notes of the LIVE patch: the
 * persistence line and the notes — a quote, never Bosun's conclusion */
export function releaseStatement(
  rows: readonly PatchCycleRow[],
  live: string,
): { ltp: string | null; url: string | null } | null {
  if (!live) return null;
  const row = rows.find((r) => r.channel === 'LIVE' && r.version_key === patchKey(live));
  if (!row) return null;
  const url = cigUrl(row.live_thread_url);
  return row.ltp === null && url === null ? null : { ltp: row.ltp, url };
}
