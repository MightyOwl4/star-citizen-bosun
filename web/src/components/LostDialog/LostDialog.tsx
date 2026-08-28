/**
 * Declare lost (031): the honest verb for a unit the game took — a
 * write-off with a note, distinct from a delete (a correction) and from
 * a sell (money changed hands). One dialog serves a holding (quantity
 * + note) and a whole ship's linked parts (note only).
 */
import { useEffect, useState } from 'react';
import styles from './LostDialog.module.scss';

export function LostDialog({
  title,
  lines,
  maxQuantity,
  defaultNote = '',
  pending = false,
  error = null,
  onConfirm,
  onClose,
}: {
  title: string;
  /** what goes: "Helix II q822 · aboard MOLE" or one line per part */
  lines: string[];
  /** offered when part of a stack can be lost; omit for a whole-ship write-off */
  maxQuantity?: number;
  defaultNote?: string;
  pending?: boolean;
  error?: string | null;
  onConfirm: (quantity: number, note: string) => void;
  onClose: () => void;
}) {
  const [qty, setQty] = useState(String(maxQuantity ?? 1));
  const [note, setNote] = useState(defaultNote);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const n = Number(qty);
  const qtyOk = maxQuantity === undefined || (Number.isInteger(n) && n >= 1 && n <= maxQuantity);

  return (
    <div className={styles.overlay} onClick={pending ? undefined : onClose}>
      <div className={styles.dialog} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <strong className={styles.title}>{title}</strong>
        <ul className={styles.lines}>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        <p className={styles.text}>
          Written off as <b>lost</b> — gone from the ledger, kept in History with your note. Not a
          correction and not a sale: if it turns up again, add it back.
        </p>
        {maxQuantity !== undefined && maxQuantity > 1 && (
          <label className={styles.field}>
            <span>How many</span>
            <input
              className={styles.qty}
              type="number"
              inputMode="numeric"
              min={1}
              max={maxQuantity}
              step={1}
              value={qty}
              aria-label="quantity lost"
              disabled={pending}
              onChange={(e) => setQty(e.target.value)}
            />
            <span className={styles.of}>of {maxQuantity}</span>
          </label>
        )}
        <label className={styles.field}>
          <span>Note</span>
          <input
            className={styles.note}
            type="text"
            maxLength={200}
            placeholder="where / how — optional"
            value={note}
            aria-label="note"
            disabled={pending}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && <p className={styles.error}>{error}</p>}
        <footer className={styles.foot}>
          <button className={styles.keep} disabled={pending} onClick={onClose}>
            Keep
          </button>
          <button
            className={styles.danger}
            disabled={pending || !qtyOk}
            onClick={() => onConfirm(maxQuantity === undefined ? 1 : n, note)}
          >
            {pending ? 'Writing off…' : 'Declare lost'}
          </button>
        </footer>
      </div>
    </div>
  );
}
