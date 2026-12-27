import type { ReactNode } from 'react';
import styles from './FilterBar.module.scss';

export interface FilterSelectProps {
  key: string;
  all: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  /** render disabled with this tooltip (053: the material select while
   * the advanced form owns the material) */
  disabledReason?: string;
}

export interface FilterToggleProps {
  key: string;
  label: string;
  active: boolean;
  onToggle: () => void;
  /** render non-interactive with an explanatory tooltip */
  disabledReason?: string;
  /** what the switch does, in a full sentence */
  title?: string;
}

/**
 * The shared item filter bar (Crafting library, later the Catalog):
 * fuzzy-search input plus faceted selects. A select with no options is
 * not applicable under the current selection and renders disabled —
 * pair with facetOptions() from lib/facets.
 */
export function FilterBar({
  search,
  selects,
  toggles = [],
  extra,
  anyActive,
  onClear,
  count,
  oneLine = false,
}: {
  search?: { value: string; placeholder: string; onChange: (v: string) => void };
  selects: FilterSelectProps[];
  /** pill switches, right-aligned: dimmed off, colored + checkmark on */
  toggles?: FilterToggleProps[];
  /** a page's own control, placed after the selects (053: Advanced) */
  extra?: ReactNode;
  anyActive: boolean;
  onClear: () => void;
  count?: { visible: number; total: number };
  /** keep every control on ONE line: selects shrink (and clip a long
   * option) instead of wrapping under the search */
  oneLine?: boolean;
}) {
  return (
    <div className={oneLine ? styles.barOneLine : styles.bar}>
      <span className={styles.label}>filter</span>
      {search && (
        <input
          className={styles.search}
          placeholder={search.placeholder}
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
        />
      )}
      {selects.map((s) => {
        const disabled = s.options.length === 0 || s.disabledReason !== undefined;
        return (
          <select
            key={s.key}
            className={styles.select}
            value={s.value}
            disabled={disabled}
            title={disabled ? (s.disabledReason ?? 'not applicable to the current selection') : undefined}
            onChange={(e) => s.onChange(e.target.value)}
          >
            <option value="">{s.all}</option>
            {s.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        );
      })}
      {extra}
      {anyActive && (
        <button className={styles.clearBtn} onClick={() => onClear()}>
          clear ✕
        </button>
      )}
      {toggles.length > 0 && (
        <span className={styles.toggles}>
          {toggles.map((t) => (
            <button
              key={t.key}
              className={t.active ? styles.pillOn : styles.pill}
              title={t.disabledReason ?? t.title}
              disabled={t.disabledReason !== undefined}
              onClick={t.onToggle}
            >
              {t.active ? '✓ ' : ''}
              {t.label}
            </button>
          ))}
        </span>
      )}
      {count && (
        <span className={toggles.length > 0 ? styles.countPlain : styles.count}>
          {count.visible} / {count.total}
        </span>
      )}
    </div>
  );
}
