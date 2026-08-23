/**
 * The loading gate — a ring spinner over a contextual mono label,
 * centred in the page. One design everywhere (Wishlist set the look);
 * only the label changes: "calculating …", "loading fleet …", …
 * The ring picks up the page's --accent, so it stays on-theme.
 */
import styles from './Loading.module.scss';

export function Loading({ label }: { label: string }) {
  return (
    <div className={styles.loading} role="status">
      <span className={styles.spinner} aria-hidden />
      <span className={styles.label}>{label}</span>
    </div>
  );
}
