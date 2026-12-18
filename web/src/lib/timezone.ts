/**
 * The player's time zone (feature 060): the browser's, kept in the
 * account's settings so the logbook's summaries can put a session —
 * and the balance read during it — on the player's own day. Pure.
 */

/** The settings key; never a preference the settings screen edits. */
export const TIMEZONE_KEY = 'timezone';

/** The browser's IANA zone ("Europe/Sofia"), or null when it has none. */
export function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.length > 0 && zone.length <= 64 ? zone : null;
  } catch {
    return null;
  }
}

/**
 * Whether to write the browser's zone to the account. It is saved at
 * sign-in — a sign-in this browser has not seen before — and whenever
 * the account has none yet. A visit on an old sign-in never moves a
 * saved zone: a laptop on a trip does not rewrite the player's days.
 */
export function shouldSaveTimeZone(o: {
  saved: string | null;
  browser: string | null;
  /** the session's last_sign_in_at */
  signIn: string | null;
  /** the sign-in this browser last handled */
  seenSignIn: string | null;
}): boolean {
  if (!o.browser || o.browser === o.saved) return false;
  if (!o.saved) return true;
  return o.signIn !== null && o.signIn !== o.seenSignIn;
}

/**
 * The wall clock in a zone, stamped as if it were UTC — the time axis
 * of a chart drawn on the player's clock. UTC when the zone is unknown.
 */
export function localStamp(zone: string | null, now: number = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone ?? 'UTC',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const ms = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
    return Number.isFinite(ms) ? ms : now;
  } catch {
    return now;
  }
}

/** Today's date in a zone, YYYY-MM-DD; UTC when the zone is unknown. */
export function localDay(zone: string | null, now: number = Date.now()): string {
  try {
    // en-CA writes dates as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return new Date(now).toISOString().slice(0, 10);
  }
}
