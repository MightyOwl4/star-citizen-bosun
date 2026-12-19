/**
 * The standing notice while the project is being moved (066). Text
 * and switch live in lib/maintenance; nothing to dismiss — it goes
 * when the move is over.
 */
import { MAINTENANCE } from '@/lib/maintenance';
import styles from './MaintenanceBanner.module.scss';

export function MaintenanceBanner() {
  if (!MAINTENANCE?.note) return null;
  return (
    <div className={styles.banner} role="status">
      <span className={styles.mark} aria-hidden="true">
        ⚑
      </span>
      <span className={styles.text}>{MAINTENANCE.note}</span>
    </div>
  );
}
