/**
 * The quiet line (052): what CIG's forum says is coming — "5.0 is in
 * PTU for all waves · release candidate 1 since Tue, 15 Dec" — with a
 * link to CIG's own notes. One line of text, no state, no dismissal;
 * it is gone the moment the patch is live. Lives on Settings; the
 * every-page signal is the docked PatchWatch.
 */
import { usePatchCycle, usePuVersions } from '@/lib/api/patch';
import { cigUrl, incomingPatch, incomingText } from '@/lib/patchCycle';
import styles from './PatchCycleLine.module.scss';

export function PatchCycleLine({ className }: { className?: string }) {
  const { data: feed } = usePuVersions();
  const { data: cycle } = usePatchCycle();
  const row = incomingPatch(cycle ?? [], feed?.current?.version.trim() ?? '');
  if (!row) return null;
  const url = cigUrl(row.thread_url);
  return (
    <p className={[styles.line, className].filter(Boolean).join(' ')}>
      <span className={styles.label}>Coming</span>
      {incomingText(row)}
      {url && (
        <>
          {' · '}
          <a href={url} target="_blank" rel="noreferrer">
            CIG’s notes ↗
          </a>
        </>
      )}
    </p>
  );
}
