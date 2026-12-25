/**
 * A flip switch with its label (071). The pages that grew one each
 * (Materials, Fleet, Lenses…) keep their local copies for now; new
 * switches use this.
 */
import type { ReactNode } from 'react';
import styles from './Switch.module.scss';

export function Switch({
  checked,
  onChange,
  children,
  title,
  disabled = false,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <label className={disabled ? `${styles.wrap} ${styles.off}` : styles.wrap} title={title}>
      <input
        type="checkbox"
        className={styles.input}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={styles.track}>
        <span className={styles.knob} />
      </span>
      {children}
    </label>
  );
}
