import { useGameVersion } from '@/app/gameVersion';
import styles from './VersionSelector.module.scss';

/** Global dataset-version selector + patch stamp (FR-005, FR-013). */
export function VersionSelector() {
  const { versions, selected, select, isPending } = useGameVersion();

  if (isPending) return <span className={styles.stamp}>loading versions…</span>;
  if (!selected) return <span className={styles.stamp}>no dataset synced</span>;

  return (
    <label className={styles.wrap}>
      <span className={styles.stamp}>data:</span>
      <select
        className={styles.select}
        value={selected.id}
        onChange={(e) => select(Number(e.target.value))}
      >
        {versions.map((v) => (
          <option key={v.id} value={v.id}>
            {v.channel} {v.build}
          </option>
        ))}
      </select>
    </label>
  );
}
