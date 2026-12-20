/**
 * A standing notice for the days the project itself is being moved
 * (066: the repository is rebuilt for 1.0 and for opening the code).
 * The site and everyone's data stay as they are; what wobbles is
 * around them — the desktop download, releases, the scheduled data
 * refreshes.
 *
 * The two parts end separately. Both have ended: the repository
 * moved on 2026-12-19, and with 1.0 the desktop download has its
 * public home in the repository's own releases — so this is `null`.
 * Kept for the next time something around the site has to pause.
 */
export interface Maintenance {
  /** the banner's text; `null` shows no banner */
  note: string | null;
  /** the desktop app's download place is closed for the duration */
  downloadsPaused: boolean;
}

export const MAINTENANCE: Maintenance | null = null;
