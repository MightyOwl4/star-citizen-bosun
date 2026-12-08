/**
 * Sets at one place, for a dialog that takes units off holdings (051):
 * a button per complete set adds ONE whole set to the take, and a take
 * that would leave a set incomplete says so — a warning, never a
 * refusal (a set is a list, not a claim).
 */
import { useMemo } from 'react';
import { useStashSets } from '@/lib/api/stashSets';
import { setTakeImpact, type TakeRow } from '@/lib/stashSets';
import styles from './SetPicks.module.scss';

export function SetPicks({
  rows,
  verb,
  onAdd,
}: {
  /** the holdings at the place, with what is being taken */
  rows: readonly TakeRow[];
  /** what the dialog does with a take: "sell", "move" */
  verb: string;
  /** add one unit to each of these rows */
  onAdd: (rowIds: number[]) => void;
}) {
  const { data: sets = [] } = useStashSets();
  const impacts = useMemo(() => setTakeImpact(sets, rows), [sets, rows]);
  if (impacts.length === 0) return null;
  return (
    <div className={styles.wrap}>
      <div className={styles.bar}>
        <span className={styles.label}>Sets here</span>
        {impacts.map((i) => (
          <button
            key={i.set.id}
            type="button"
            className={styles.chip}
            disabled={i.whole >= i.before}
            title={`${verb} one more whole “${i.set.name}” — one of each piece`}
            onClick={() => onAdd(i.rowIds)}
          >
            + {i.set.name} · {i.whole}/{i.before}
          </button>
        ))}
      </div>
      {impacts
        .filter((i) => i.broken > 0)
        .map((i) => (
          <p key={i.set.id} className={styles.warn} role="status">
            this breaks {i.broken} of {i.before} “{i.set.name}” here — a piece leaves alone
          </p>
        ))}
    </div>
  );
}
