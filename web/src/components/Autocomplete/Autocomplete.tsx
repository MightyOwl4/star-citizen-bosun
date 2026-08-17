import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Autocomplete.module.scss';

/**
 * Text input with a suggestion dropdown. Owns only the open/closed
 * state — query text and hit computation stay with the caller. The
 * list dismisses on outside click, Escape, and pick. Keyboard:
 * ArrowDown/ArrowUp move the active hit, Enter picks it (or the top
 * hit when none is highlighted), Escape closes.
 *
 * The list PORTALS to document.body with a fixed position anchored to
 * the input: dialogs wrap their rows in overflow scrollers, and an
 * in-place absolute dropdown gets clipped at the container edge (the
 * 5th add-holdings row had no visible suggestions). It re-anchors on
 * scroll/resize and flips above the input when the viewport below is
 * tight.
 */
export function Autocomplete<T>({
  placeholder,
  query,
  onQuery,
  hits,
  keyOf,
  renderHit,
  onPick,
  dividerAfter = null,
}: {
  placeholder: string;
  query: string;
  onQuery: (q: string) => void;
  hits: T[];
  keyOf: (hit: T) => string;
  renderHit: (hit: T) => ReactNode;
  onPick: (hit: T) => void;
  /** hit index after which a section divider renders (019: recents
   * above, everything else below); null = no divider. Purely visual —
   * keyboard navigation walks straight through it. */
  dividerAfter?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    width: number;
    up: boolean;
  } | null>(null);

  const showing = open && hits.length > 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      if (listRef.current?.contains(t)) return; // portal lives outside root
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // anchor the portal to the input; follow container scrolls and
  // window resizes while showing
  useLayoutEffect(() => {
    if (!showing) {
      setAnchor(null);
      return;
    }
    const place = () => {
      const r = rootRef.current?.getBoundingClientRect();
      if (!r) return;
      const up = window.innerHeight - r.bottom < 240 && r.top > 240;
      setAnchor({ left: r.left, top: up ? r.top : r.bottom, width: r.width, up });
    };
    place();
    window.addEventListener('resize', place);
    // capture-phase: scrolls of ANY ancestor (dialog scrollers included)
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [showing]);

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
      {showing &&
        anchor &&
        createPortal(
          <ul
            className={styles.dropdown}
            ref={listRef}
            style={{
              position: 'fixed',
              left: anchor.left,
              width: anchor.width,
              ...(anchor.up
                ? { bottom: window.innerHeight - anchor.top + 2, top: 'auto' }
                : { top: anchor.top + 2 }),
            }}
          >
            {hits.map((h, i) => (
              <li
                key={keyOf(h)}
                className={i === dividerAfter ? styles.dividerAfter : undefined}
              >
                <button
                  className={i === active ? styles.activeHit : undefined}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(h)}
                >
                  {renderHit(h)}
                </button>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
