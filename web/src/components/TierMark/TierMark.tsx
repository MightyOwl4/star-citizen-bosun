/**
 * The stat-priority mark (feature 026), rank-stripe style so it reads
 * without a legend: two stacked chevrons = primary (the stat that
 * matters for this recipe family), one = secondary, none = tertiary.
 * Used next to property names wherever a slot's headline shows.
 */
import type { StatTier } from '@/lib/statPriority';
import styles from './TierMark.module.scss';

export function TierMark({ tier }: { tier: StatTier }) {
  if (tier === 'tertiary') return null;
  const primary = tier === 'primary';
  return (
    <svg
      className={styles.mark}
      width="0.9em"
      height="0.9em"
      viewBox="0 0 20 20"
      aria-label={primary ? 'primary stat' : 'secondary stat'}
      role="img"
    >
      <title>{primary ? 'primary stat — the one that matters' : 'secondary stat'}</title>
      <g fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        {primary ? (
          <>
            <path d="M3,9 L10,3 L17,9" />
            <path d="M3,17 L10,11 L17,17" />
          </>
        ) : (
          <path d="M3,13 L10,7 L17,13" />
        )}
      </g>
    </svg>
  );
}
