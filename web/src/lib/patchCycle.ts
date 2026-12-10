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
