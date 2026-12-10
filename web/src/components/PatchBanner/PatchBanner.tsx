/**
 * The patch gate (016, tightened 2026-08-13; any-version 2026-10-12):
 * the user's tracked version is ASSIGNED — a new profile silently
 * adopts the current LIVE version, and from then on it only moves
 * through the roll dialog. The gate fires on ANY version bump, point
 * releases included — 4.10.2 wiped like a major while the old
 * major.minor gate stayed shut. The banner stays until the user
 * either rolls or picks "Leave as is" in the dialog (a recorded
 * choice, not a snooze); Settings › Patch day reopens the wizard
 * after the fact. No free-text patch. Signed-out visitors have no
 * profile to roll, so the banner stays quiet.
 */
import { useEffect, useState } from 'react';
import { WarnTriangleIcon } from '@/components/Icons/Icons';
import { usePreferences, useSettings } from '@/app/settings';
import { usePatchCycle, usePuVersions } from '@/lib/api/patch';
import { useAuth } from '@/lib/auth';
import { buildNewer } from '@/lib/patch';
import { releaseStatement } from '@/lib/patchCycle';
import { PatchRollDialog } from '@/pages/PatchRollDialog';
import styles from './PatchBanner.module.scss';

export function PatchBanner() {
  const { session } = useAuth();
  const prefs = usePreferences();
  const { setPref } = useSettings();
  const { data: feed } = usePuVersions();
  const { data: cycle } = usePatchCycle();
  const [open, setOpen] = useState(false);

  // the FULL feed version ("4.10.2") — point releases wipe too
  const liveVersion = feed?.current?.version.trim() ?? '';
  const tracked = prefs.currentPatch;

  // a new profile adopts the current version — assignment, not choice
  useEffect(() => {
    if (!session || !liveVersion || tracked !== '') return;
    setPref('currentPatch', liveVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setPref is stable enough; re-running on its identity would re-assign
  }, [session, liveVersion, tracked]);

  if (!session || !liveVersion || !tracked) return null;
  if (!buildNewer(liveVersion, tracked)) return null;

  const since = feed?.current?.seen_at
    ? new Date(feed.current.seen_at).toLocaleDateString()
    : null;
  // 052: what CIG's release notes state about persistence — quoted,
  // never concluded (4.10.2 was "Preserved" and still lost crafted guns)
  const cig = releaseStatement(cycle ?? [], liveVersion);

  return (
    <>
      <div className={styles.banner}>
        <WarnTriangleIcon size={22} className={styles.warnIcon} />
        <span className={styles.text}>
          Patch <span className={styles.mono}>{liveVersion}</span> is live
          {since && ` (since ${since})`} — roll your Bosun profile to catch up.
          {cig && (
            <span className={styles.cig}>
              {cig.ltp !== null && (
                <span title="CIG’s own line in the release notes — what they state, not a promise about your items">
                  CIG: “Long Term Persistence: {cig.ltp}”
                </span>
              )}
              {cig.url && (
                <a href={cig.url} target="_blank" rel="noreferrer">
                  release notes ↗
                </a>
              )}
            </span>
          )}
        </span>
        <button className={styles.rollBtn} onClick={() => setOpen(true)}>
          Roll the patch…
        </button>
      </div>
      {open && (
        <PatchRollDialog
          fromPatch={tracked}
          toPatch={liveVersion}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
