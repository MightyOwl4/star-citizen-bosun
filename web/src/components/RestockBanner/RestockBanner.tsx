/**
 * The restock notice (071): wishes made for UEX whose finished stock
 * in the Stash fell under the minimum the player set. One notice for
 * all of them — what to craft and how many. Nothing to dismiss:
 * crafting, or lowering the minimum, clears it.
 */
import { Link } from 'react-router';
import { useUexWishes } from '@/app/useUexWishes';
import { shortfallText } from '@/lib/uexWishes';
import styles from './RestockBanner.module.scss';

export function RestockBanner() {
  const { report, ready } = useUexWishes();
  if (!ready || report.shortfalls.length === 0) return null;
  const total = report.shortfalls.reduce((n, s) => n + s.need, 0);
  return (
    <div className={styles.banner} role="status">
      <span className={styles.warnIcon} aria-hidden="true">
        ⚠
      </span>
      <span className={styles.text}>
        Stock for UEX is under your minimum — craft{' '}
        <span className={styles.mono}>{shortfallText(report.shortfalls)}</span>
        {report.shortfalls.length > 1 && ` (${total} in all)`}.
      </span>
      <Link className={styles.link} to="/wishlist/plan">
        Open the Wishlist
      </Link>
    </div>
  );
}
