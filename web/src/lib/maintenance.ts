/**
 * A standing notice for the days the project itself is being moved
 * (066: the repository is rebuilt for 1.0 and for opening the code).
 * The site and everyone's data stay as they are; what wobbles is
 * around them — the desktop download, releases, the scheduled data
 * refreshes.
 *
 * Set to `null` when the move is over: the banner disappears and the
 * Capture page offers the download again.
 */
export interface Maintenance {
  /** the banner's text */
  note: string;
  /** the desktop app's download place is closed for the duration */
  downloadsPaused: boolean;
}

export const MAINTENANCE: Maintenance | null = {
  note:
    'Preparing for the 1.0 release and open-sourcing the code — things could be bumpy for a day or two. ' +
    'Your data is not affected; the desktop app download is paused meanwhile.',
  downloadsPaused: true,
};
