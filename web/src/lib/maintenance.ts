/**
 * A standing notice for the days the project itself is being moved
 * (066: the repository is rebuilt for 1.0 and for opening the code).
 * The site and everyone's data stay as they are; what wobbles is
 * around them — the desktop download, releases, the scheduled data
 * refreshes.
 *
 * The two parts end separately. The repository has moved (2026-12-19),
 * so the banner is off: `note` is `null`. The desktop download stays
 * paused, because the place it was served from is closed and its new
 * home opens with 1.0.
 *
 * Set the whole thing to `null` when the download has a public home
 * again: the Capture page offers it from then on.
 */
export interface Maintenance {
  /** the banner's text; `null` shows no banner */
  note: string | null;
  /** the desktop app's download place is closed for the duration */
  downloadsPaused: boolean;
}

export const MAINTENANCE: Maintenance | null = {
  note: null,
  downloadsPaused: true,
};
