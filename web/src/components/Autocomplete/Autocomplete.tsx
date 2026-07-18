import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Autocomplete.module.scss';

/**
 * Text input with a suggestion dropdown. Owns only the open/closed
 * state — query text and hit computation stay with the caller. The
 * list dismisses on outside click, Escape, and pick.
 */
export function Autocomplete<T>({
  placeholder,
  query,
  onQuery,
  hits,
  keyOf,
  renderHit,
  onPick,
}: {
  placeholder: string;
  query: string;
  onQuery: (q: string) => void;
  hits: T[];
  keyOf: (hit: T) => string;
  renderHit: (hit: T) => ReactNode;
  onPick: (hit: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className={styles.root} ref={rootRef}>
      <input
        className={styles.input}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && hits.length > 0 && (
        <ul className={styles.dropdown}>
          {hits.map((h) => (
            <li key={keyOf(h)}>
              <button
                onClick={() => {
                  onPick(h);
                  setOpen(false);
                }}
              >
                {renderHit(h)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
