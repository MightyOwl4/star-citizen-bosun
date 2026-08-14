/**
 * The patch gate (016, tightened 2026-08-13): the user's tracked
 * patch is ASSIGNED — a new profile silently adopts the current LIVE
 * version, and from then on the only way it moves is the roll. When
 * the feed shows a newer LIVE version, a site-wide warning appears
 * and stays until the user rolls (the roll doubles as "yes, I logged
 * in and picked my home location"). No dismissal, no free-text patch,
 * no Settings backdoor. Signed-out visitors have no profile to roll,
 * so the banner stays quiet.
 */
import { useEffect, useState } from 'react';
import { WarnTriangleIcon } from '@/components/Icons/Icons';
import { usePreferences, useSettings } from '@/app/settings';
import { usePuVersions } from '@/lib/api/patch';
import { useAuth } from '@/lib/auth';
import { patchNewer, patchOf } from '@/lib/patch';
import { PatchRollDialog } from '@/pages/PatchRollDialog';
import styles from './PatchBanner.module.scss';

export function PatchBanner() {
  const { session } = useAuth();
  const prefs = usePreferences();
  const { setPref } = useSettings();
  const { data: feed } = usePuVersions();
  const [open, setOpen] = useState(false);

  const livePatch = feed?.current ? patchOf(feed.current.version) : '';
  const tracked = prefs.currentPatch;

  // a new profile adopts the current patch — assignment, not choice
  useEffect(() => {
    if (!session || !livePatch || tracked !== '') return;
    setPref('currentPatch', livePatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setPref is stable enough; re-running on its identity would re-assign
  }, [session, livePatch, tracked]);

  if (!session || !livePatch || !tracked) return null;
  if (!patchNewer(livePatch, tracked)) return null;

  const since = feed?.current?.seen_at
    ? new Date(feed.current.seen_at).toLocaleDateString()
    : null;

  return (
    <>
      <div className={styles.banner}>
        <WarnTriangleIcon size={22} className={styles.warnIcon} />
        <span className={styles.text}>
          Patch <span className={styles.mono}>{livePatch}</span> is live
          {since && ` (since ${since})`} — roll your Bosun profile to catch up.
        </span>
        <button className={styles.rollBtn} onClick={() => setOpen(true)}>
          Roll the patch…
        </button>
      </div>
      {open && (
        <PatchRollDialog
          fromPatch={tracked}
          toPatch={livePatch}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
