/**
 * The build string everything stamps into recorded_build (016). The
 * synced snapshot lags the real game for days after a patch; the
 * currentPatch preference (wizard-set) overrides it. Unset preference
 * = trust the snapshot (pre-016 behavior, and the sane default).
 */
import { usePreferences } from '@/app/settings';
import { buildNewer, patchOf, samePatch } from '@/lib/patch';

/**
 * Prefer the snapshot's FULL build string whenever it belongs to the
 * current patch AND isn't behind the tracked version (more precise
 * than the bare version); fall back to the preference when the
 * snapshot lags (patch day: stamp "4.10.2" until the sync catches up).
 */
export function currentBuildFor(snapshotBuild: string, currentPatch: string): string {
  if (!currentPatch) return snapshotBuild;
  if (
    snapshotBuild &&
    samePatch(snapshotBuild, currentPatch) &&
    !buildNewer(currentPatch, snapshotBuild)
  )
    return snapshotBuild;
  return currentPatch;
}

/** The patch Bosun believes the game is on — preference first, latest
 * snapshot as the derived default (never a persisted backfill). */
export function effectiveCurrentPatch(
  currentPatch: string,
  snapshotBuild: string,
): string {
  return currentPatch ? patchOf(currentPatch) : patchOf(snapshotBuild);
}

export function useCurrentBuild(snapshotBuild: string | null | undefined): string {
  const prefs = usePreferences();
  return currentBuildFor(snapshotBuild ?? '', prefs.currentPatch);
}
