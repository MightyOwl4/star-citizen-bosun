/**
 * The by-box selector (043): the one door through which a dialog
 * chooses WHICH boxes leave a holding (spec rule 6 — no dialog grows a
 * boxes column; a boxed row shows the box icon, the icon opens this,
 * this updates the row). The holding's boxes as the 042 glyph strip,
 * a stepper per stack, a tick per partial, the selection's sum as the
 * footer. `BoxPicker` is the icon + popover around it.
 */
import { useEffect, useId, useState } from 'react';
import { BoxGlyph, BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { describeBox, mergeBoxes, sumBoxes, type BoxSpec } from '@/lib/boxes';
import { formatQty } from '@/lib/quantity';
import styles from './BoxSelector.module.scss';

const keyOf = (b: Pick<BoxSpec, 'capacity' | 'fill'>) => `${b.capacity}:${Math.round(b.fill * 1000)}`;

export function BoxSelector({
  boxes,
  value,
  onChange,
}: {
  /** the holding's boxes */
  boxes: readonly BoxSpec[];
  /** the boxes chosen so far (a subset, counts included) */
  value: readonly BoxSpec[];
  onChange: (next: BoxSpec[]) => void;
}) {
  const lines = mergeBoxes(boxes, []);
  const chosen = new Map(mergeBoxes(value, []).map((b) => [keyOf(b), b.count]));
  const setCount = (line: BoxSpec, count: number) => {
    const n = Math.max(0, Math.min(line.count, count));
    const next = lines
      .map((l) => ({ ...l, count: keyOf(l) === keyOf(line) ? n : (chosen.get(keyOf(l)) ?? 0) }))
      .filter((l) => l.count > 0);
    onChange(next);
  };
  const total = sumBoxes(value);
  const count = value.reduce((acc, b) => acc + b.count, 0);
  return (
    <div className={styles.selector} role="group" aria-label="pick boxes">
      <ul className={styles.lines}>
        {lines.map((line) => {
          const n = chosen.get(keyOf(line)) ?? 0;
          return (
            <li key={keyOf(line)} className={styles.line}>
              <span className={styles.glyph}>
                <BoxGlyph capacity={line.capacity} />
              </span>
              <span className={styles.label}>{describeBox(line)}</span>
              {line.count > 1 ? (
                <span className={styles.stepper}>
                  <button type="button" aria-label={`one less ${line.capacity} SCU box`} disabled={n <= 0} onClick={() => setCount(line, n - 1)}>
                    −
                  </button>
                  <span className={styles.count} aria-label={`${n} of ${line.count} chosen`}>
                    {n}/{line.count}
                  </span>
                  <button type="button" aria-label={`one more ${line.capacity} SCU box`} disabled={n >= line.count} onClick={() => setCount(line, n + 1)}>
                    +
                  </button>
                </span>
              ) : (
                <label className={styles.tick}>
                  <input type="checkbox" checked={n > 0} onChange={(e) => setCount(line, e.target.checked ? 1 : 0)} />
                  take
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <div className={styles.foot}>
        <span className={styles.sum}>
          {count === 0
            ? 'nothing chosen'
            : `${count} box${count === 1 ? '' : 'es'} · ${formatQty(total)} SCU`}
        </span>
        <button type="button" onClick={() => onChange(lines)}>
          all
        </button>
        <button type="button" onClick={() => onChange([])} disabled={count === 0}>
          none
        </button>
      </div>
    </div>
  );
}

/**
 * The box icon that opens the selector in a popover: the holding's
 * largest box drawn at letter height. A chosen selection shows as a
 * small strip beside it so the row reads "by box" at a glance.
 */
export function BoxPicker({
  boxes,
  value,
  onChange,
  disabled = false,
}: {
  boxes: readonly BoxSpec[];
  value: readonly BoxSpec[];
  onChange: (next: BoxSpec[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  const largest = Math.max(...boxes.map((b) => b.capacity));
  return (
    <span className={styles.picker}>
      <button
        type="button"
        className={value.length > 0 ? styles.iconOn : styles.icon}
        aria-label="pick boxes"
        aria-expanded={open}
        aria-controls={id}
        title={value.length > 0 ? `by box: ${value.map(describeBox).join(', ')}` : 'load whole boxes — pick which'}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <BoxGlyph capacity={largest} />
      </button>
      {value.length > 0 && (
        <span className={styles.chosen}>
          <BoxesStrip boxes={value} />
        </span>
      )}
      {open && (
        <>
          <div className={styles.backdrop} onClick={() => setOpen(false)} aria-hidden />
          <div id={id} className={styles.popover} role="dialog" aria-label="which boxes leave">
            <BoxSelector boxes={boxes} value={value} onChange={onChange} />
            <button type="button" className={styles.done} onClick={() => setOpen(false)}>
              done
            </button>
          </div>
        </>
      )}
    </span>
  );
}
