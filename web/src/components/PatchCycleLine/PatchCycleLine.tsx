/**
 * The quiet line (052): what CIG's forum says is coming — "5.0 is in
 * PTU for all waves · release candidate 1 since Tue, 15 Dec" — with a
 * link to CIG's own notes. One line of text, no state, no dismissal;
 * it is gone the moment the patch is live.
 *
 * `only="rc"` shows it only once a release candidate is out: that is
 * when a release is a day or two away and worth a line on every page.
 */
import { usePatchCycle, usePuVersions } from '@/lib/api/patch';
import { cigUrl, incomingPatch, incomingText } from '@/lib/patchCycle';
import styles from './PatchCycleLine.module.scss';

export function PatchCycleLine({ only, className }: { only?: 'rc'; className?: string }) {
  const { data: feed } = usePuVersions();
  const { data: cycle } = usePatchCycle();
  const row = incomingPatch(cycle ?? [], feed?.current?.version.trim() ?? '');
  if (!row || (only === 'rc' && row.rc === null)) return null;
  const url = cigUrl(row.thread_url);
  return (
    <p className={[only === 'rc' ? styles.strip : styles.line, className].filter(Boolean).join(' ')}>
      <span className={styles.label}>Coming</span>
      {incomingText(row)}
      {only === 'rc' && ' — CIG usually releases within days of one'}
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
