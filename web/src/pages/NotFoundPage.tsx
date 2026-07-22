/** Catch-all for borked URLs — a themed dead end instead of an empty
 * background. */
import { Link } from 'react-router';
import styles from './NotFoundPage.module.scss';

export function NotFoundPage() {
  return (
    <div className={styles.page}>
      <p className={styles.code}>404</p>
      <h2 className={styles.title}>No such berth</h2>
      <p className={styles.hint}>
        This route isn&apos;t on any chart we carry. Check the address, or
        head back to <Link to="/">the deck</Link>.
      </p>
    </div>
  );
}
