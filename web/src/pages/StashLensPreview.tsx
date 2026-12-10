/**
 * The preview of a stash lens (050): the Stash's own rows — item ×
 * quality, with the stat that makes the piece — lit by the lens with
 * the same three marks the materials grid uses. A row click opens the
 * decision chain behind it. Pieces in use (mounted or worn) are named
 * and never counted: they are not the lens's business.
 */
import { ApertureIcon } from '@/components/Icons/Icons';
import { formatQty } from '@/lib/quantity';
import type { StashLensLine } from '@/lib/stashLens';
import styles from './LensesPage.module.scss';

export function StashLensPreview({
  lines,
  showFiltered,
  onRowClick,
}: {
  lines: StashLensLine[];
  /** on: the count the lens exposes · off: the free count */
  showFiltered: boolean;
  onRowClick: (line: StashLensLine) => void;
}) {
  return (
    <table className={styles.stashTable}>
      <thead>
        <tr>
          <th className={styles.stashMarkCol} aria-label="verdict" />
          <th>Item</th>
          <th>Type</th>
          <th>Quality</th>
          <th className={styles.stashNum}>{showFiltered ? 'Exposed' : 'Free'}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const none = l.held <= 0;
          const verdict = none ? null : l.exposed <= 0 ? 'none' : l.exposed >= l.held ? 'full' : 'part';
          const allInSets = none && l.inSets > 0 && l.inUse <= 0;
          const hint = none
            ? allInSets
              ? 'every free piece stands in a complete set — the line of the set decides'
              : 'every piece is mounted or worn — in use is never exposed'
            : verdict === 'full'
              ? 'fully exposed'
              : verdict === 'none'
                ? 'hidden from this lens'
                : `exposes ${formatQty(l.exposed)} of ${formatQty(l.held)}`;
          return (
            <tr
              key={l.row.key}
              className={none ? styles.stashRowIdle : styles.stashRow}
              title={hint}
              data-verdict={verdict ?? 'in-use'}
              onClick={none ? undefined : () => onRowClick(l)}
            >
              <td className={styles.stashMarkCol}>
                {verdict !== null && (
                  <span
                    className={`${styles.mark} ${
                      verdict === 'full' ? styles.markFull : verdict === 'none' ? styles.markNone : styles.markPart
                    }`}
                  >
                    <ApertureIcon size={13} />
                  </span>
                )}
              </td>
              <td>
                {l.row.name}
                {l.row.set && (
                  <span className={styles.stashInUse} title={l.row.set.pieces.map((p) => p.name).join(' · ')}>
                    {' '}
                    · set of {l.row.set.pieces.length}
                  </span>
                )}
              </td>
              <td className={styles.stashType}>
                {l.row.type}
                {l.row.subtype !== '—' && ` › ${l.row.subtype}`}
              </td>
              <td className={styles.stashQ}>
                {l.row.primeStat && <span className={styles.stashPrime}>{l.row.primeStat.pct} / </span>}
                {l.row.quality === null ? 'n/a' : `q${l.row.quality}`}
              </td>
              <td className={styles.stashNum}>
                {none ? (
                  <span className={styles.stashInUse}>{allInSets ? 'in sets' : 'in use'}</span>
                ) : (
                  <>
                    × {formatQty(showFiltered ? l.exposed : l.held)}
                    {l.inKits > 0 && (
                      <span
                        className={styles.stashInKit}
                        title="listed by a stored kit — still free, so a lens may expose it; a “Stored kits” rule names these pieces"
                      >
                        {' '}
                        {formatQty(l.inKits)} in kit
                      </span>
                    )}
                    {l.inSets > 0 && (
                      <span className={styles.stashInUse} title="these pieces stand in complete sets — the line of the set decides about them">
                        {' '}
                        +{formatQty(l.inSets)} in sets
                      </span>
                    )}
                    {l.inUse > 0 && <span className={styles.stashInUse}> +{formatQty(l.inUse)} in use</span>}
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
