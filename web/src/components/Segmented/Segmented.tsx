/**
 * Shared segmented control (032): a row of mutually exclusive
 * buttons. With allowEmpty, clicking the active segment clears the
 * selection — "nothing selected = all" is the caller's contract (the
 * transfer box and History use it for the storage-kind filter). The
 * older hand-rolled segments (means, refinery modes, settings) stay
 * as they are; new segmented controls start here.
 */
import styles from './Segmented.module.scss';

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  allowEmpty = false,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: V; label: string }>;
  value: V | null;
  onChange: (value: V | null) => void;
  allowEmpty?: boolean;
  ariaLabel: string;
}) {
  return (
    <div className={styles.group} role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={value === o.value ? styles.segActive : styles.seg}
          aria-pressed={value === o.value}
          onClick={() => onChange(value === o.value ? (allowEmpty ? null : o.value) : o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
