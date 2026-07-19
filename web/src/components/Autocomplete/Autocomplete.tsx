import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Autocomplete.module.scss';

/**
 * Text input with a suggestion dropdown. Owns only the open/closed
 * state — query text and hit computation stay with the caller. The
 * list dismisses on outside click, Escape, and pick. Keyboard:
 * ArrowDown/ArrowUp move the active hit, Enter picks it (or the top
 * hit when none is highlighted), Escape closes.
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
  const [active, setActive] = useState(-1);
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

  // hits change under the highlight as the user types — keep it valid
  useEffect(() => {
    setActive((a) => (a >= hits.length ? hits.length - 1 : a));
  }, [hits.length]);

  const pick = (h: T) => {
    onPick(h);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className={styles.root} ref={rootRef}>
      <input
        className={styles.input}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            setActive(-1);
            return;
          }
          if (!open || hits.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => (a + 1) % hits.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => (a <= 0 ? hits.length - 1 : a - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(hits[active >= 0 ? active : 0]);
          }
        }}
      />
      {open && hits.length > 0 && (
        <ul className={styles.dropdown}>
          {hits.map((h, i) => (
            <li key={keyOf(h)}>
              <button
                className={i === active ? styles.activeHit : undefined}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(h)}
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
