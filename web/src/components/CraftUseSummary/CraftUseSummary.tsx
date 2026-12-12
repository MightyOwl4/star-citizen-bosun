/**
 * What the searched materials are FOR (053): per material, the recipes
 * it sits in and a count per property it moves there, best rank
 * first. A count is a drill-down — clicking it narrows the search to
 * THAT material moving THAT stat (the line it sits on, not just the
 * stat). A material's name narrows to the material alone.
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
  focus,
  onFocus,
  onDrill,
  heldOf,
}: {
  summaries: SubjectSummary[];
  nameOf: (uuid: string) => string;
  propName: (key: string) => string;
  /** properties the search already asks for (drawn lit) */
  activeProps: ReadonlySet<string>;
  /** the one material the search is narrowed to, if any */
  focus: string | null;
  onFocus: (uuid: string | null) => void;
  /** narrow to this material moving this stat */
  onDrill: (uuid: string, key: string) => void;
  /** stock sources: what the SEARCH sees of this material (free stock
   * or the lens's exposure — not the whole shelf) */
  heldOf?: (uuid: string) => { label: string; title: string; none?: boolean } | null;
}) {
  const [open, setOpen] = useState(false);
  const held = (uuid: string) => {
    const h = heldOf?.(uuid);
    if (!h) return null;
    return (
      <span className={h.none ? styles.heldNone : styles.held} title={h.title}>
        {h.label}
      </span>
    );
  };
  if (summaries.length === 0) return null;
  const shown = open ? summaries : summaries.slice(0, SUMMARY_FOLD);
  const hidden = summaries.length - shown.length;
  return (
    <ul className={styles.list} aria-label="What these materials are used for">
      {shown.map((s) => (
        <li key={s.subjectUuid} className={styles.line}>
          <button
            type="button"
            className={focus === s.subjectUuid ? styles.subjectOn : styles.subject}
            aria-pressed={focus === s.subjectUuid}
            title={
              focus === s.subjectUuid
                ? 'showing only this material — click to show all again'
                : 'show only this material'
            }
            onClick={() => onFocus(focus === s.subjectUuid ? null : s.subjectUuid)}
          >
            {nameOf(s.subjectUuid)}
            {focus === s.subjectUuid ? ' ✕' : ''}
          </button>
          {held(s.subjectUuid)}
          <span className={styles.total}>
            {s.recipes} {s.recipes === 1 ? 'recipe' : 'recipes'}
          </span>
          {s.props.map((p) => (
            <button
              key={p.key}
              type="button"
              className={activeProps.has(p.key) ? styles.countOn : styles.count}
              title={`show only ${nameOf(s.subjectUuid)} used for ${propName(p.key)}`}
              onClick={() => onDrill(s.subjectUuid, p.key)}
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
