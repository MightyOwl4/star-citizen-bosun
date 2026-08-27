/**
 * One holding, editable in place (030): quantity — and quality for
 * crafting materials — with Save, and ✕ behind a confirm popup.
 * Never more than that: no moves (Logistics), no identity edits
 * (delete and re-add), no item quality (a crafted part's quality is
 * a fact). A holding equipped on a ship says so: deleting it leaves
 * the port empty.
 */
import { useState } from 'react';
import { useDeleteHolding, useSetHolding } from '@/lib/api/materials';
import { formatQty } from '@/lib/quantity';
import styles from './HoldingEditor.module.scss';

export interface EditableHolding {
  id: number;
  quantity: number;
  quality: number | null;
  unit: 'scu' | 'count';
}

export function HoldingEditor({
  holding,
  label,
  allowQuality = false,
  equippedOn,
}: {
  holding: EditableHolding;
  /** what to call the row in the confirm popup ("Iron q874 at Everus Harbor") */
  label: string;
  /** crafting materials only */
  allowQuality?: boolean;
  /** the ship this unit is equipped on, when it is */
  equippedOn?: string;
}) {
  const set = useSetHolding();
  const del = useDeleteHolding();
  const [qty, setQty] = useState(String(holding.quantity));
  const [q, setQ] = useState(holding.quality === null ? '' : String(holding.quality));
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qtyNum = Number(qty);
  const qNum = q.trim() === '' ? null : Number(q);
  const qtyOk = Number.isFinite(qtyNum) && qtyNum > 0;
  const qOk = !allowQuality || qNum === null || (Number.isInteger(qNum) && qNum >= 0 && qNum <= 1000);
  const changed =
    qtyOk && (qtyNum !== holding.quantity || (allowQuality && qNum !== holding.quality));
  const busy = set.isPending || del.isPending;

  const save = () => {
    setError(null);
    set.mutate(
      { id: holding.id, quantity: qtyNum, quality: allowQuality ? qNum : undefined },
      { onError: (e) => setError((e as Error).message) },
    );
  };
  const remove = () => {
    setError(null);
    del.mutate(holding.id, { onError: (e) => setError((e as Error).message) });
    setConfirm(false);
  };

  return (
    <span className={styles.editor}>
      <input
        className={styles.field}
        type="number"
        inputMode="decimal"
        min={holding.unit === 'scu' ? 0.01 : 1}
        step={holding.unit === 'scu' ? 0.01 : 1}
        value={qty}
        aria-label="quantity"
        onChange={(e) => setQty(e.target.value)}
        disabled={busy}
      />
      <span className={styles.unit}>{holding.unit === 'scu' ? 'SCU' : '×'}</span>
      {allowQuality && (
        <>
          <span className={styles.unit}>q</span>
          <input
            className={styles.fieldQ}
            type="number"
            inputMode="numeric"
            min={0}
            max={1000}
            step={1}
            value={q}
            aria-label="quality"
            placeholder="—"
            onChange={(e) => setQ(e.target.value)}
            disabled={busy}
          />
        </>
      )}
      <button className={styles.save} disabled={!changed || !qOk || busy} onClick={save}>
        {set.isPending ? '…' : 'Save'}
      </button>
      <button className={styles.del} title="delete this holding" disabled={busy} onClick={() => setConfirm(true)}>
        ✕
      </button>
      {equippedOn && (
        <span className={styles.note} title="this unit sits on a ship's port">
          on {equippedOn}
        </span>
      )}
      {error && <span className={styles.error}>{error}</span>}

      {confirm && (
        <span className={styles.overlay} onClick={() => setConfirm(false)}>
          <span className={styles.dialog} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <strong className={styles.dialogTitle}>Delete this holding?</strong>
            <span className={styles.dialogText}>
              {label} — {formatQty(holding.quantity)} {holding.unit === 'scu' ? 'SCU' : 'unit(s)'} gone from the
              ledger.{' '}
              {equippedOn
                ? `It is equipped on ${equippedOn}: the port will be left empty.`
                : 'This does not touch the game — only what Bosun believes you hold.'}
            </span>
            <span className={styles.dialogFoot}>
              <button className={styles.keep} onClick={() => setConfirm(false)}>
                Keep
              </button>
              <button className={styles.danger} disabled={busy} onClick={remove}>
                Delete
              </button>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
