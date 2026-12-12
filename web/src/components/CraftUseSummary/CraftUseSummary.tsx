/**
 * What the searched materials are FOR (053): per material, the recipes
 * it sits in and a count per property it moves there, best rank
 * first. A count is a drill-down — clicking it asks for exactly those
 * uses.
 */
import { useState } from 'react';
import { TierMark } from '@/components/TierMark/TierMark';
import type { SubjectSummary } from '@/lib/craftUses';
import styles from './CraftUseSummary.module.scss';

/** lines shown before the fold (a full shelf matches dozens) */
export const SUMMARY_FOLD = 5;

export function CraftUseSummary({
  summaries,
  nameOf,
  propName,
  activeProps,
  onProp,
}: {
  summaries: SubjectSummary[];
  nameOf: (uuid: string) => string;
  propName: (key: string) => string;
  /** properties the search already asks for (drawn lit) */
  activeProps: ReadonlySet<string>;
  onProp: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (summaries.length === 0) return null;
  const shown = open ? summaries : summaries.slice(0, SUMMARY_FOLD);
  const hidden = summaries.length - shown.length;
  return (
    <ul className={styles.list} aria-label="What these materials are used for">
      {shown.map((s) => (
        <li key={s.subjectUuid} className={styles.line}>
          <span className={styles.subject}>{nameOf(s.subjectUuid)}</span>
          <span className={styles.total}>
            {s.recipes} {s.recipes === 1 ? 'recipe' : 'recipes'}
          </span>
          {s.props.map((p) => (
            <button
              key={p.key}
              type="button"
              className={activeProps.has(p.key) ? styles.countOn : styles.count}
              title={
                activeProps.has(p.key)
                  ? 'showing only these uses — click to show all again'
                  : 'show only these uses'
              }
              onClick={() => onProp(p.key)}
            >
              <b>{p.recipes}</b> <TierMark tier={p.tier} />
              {propName(p.key)}
            </button>
          ))}
          {s.props.length === 0 && <span className={styles.none}>moves no stat</span>}
        </li>
      ))}
      {(hidden > 0 || open) && summaries.length > SUMMARY_FOLD && (
        <li>
          <button type="button" className={styles.more} onClick={() => setOpen(!open)}>
            {open ? 'show fewer' : `${hidden} more ${hidden === 1 ? 'material' : 'materials'} …`}
          </button>
        </li>
      )}
    </ul>
  );
}
