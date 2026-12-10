/**
 * Edit holdings (030): one row per holding behind an inventory line —
 * where it sits, its quantity (and quality for crafting materials),
 * inline. A row goes dirty as you type and grows a Save button; a
 * delete icon is always there (confirm popup). "Save all" in the
 * footer wakes up once anything is dirty. Never more than that: no
 * moves (Logistics), no identity edits, no item quality (a crafted
 * part's quality is a fact).
 */
import { useEffect, useRef, useState } from 'react';
import { useDeleteHolding, useSetHolding } from '@/lib/api/materials';
import { useWriteOff } from '@/lib/api/history';
import { LostDialog } from '@/components/LostDialog/LostDialog';
import { BoxesPanel } from './BoxesPanel';
import { formatQty } from '@/lib/quantity';
import styles from './EditHoldingsDialog.module.scss';

export interface EditableHolding {
  id: number;
  /** column 1: "Helix II q822", "Iron", "Ranta Dung" */
  item: string;
  /** column 2: "Everus Harbor" — or the ship, for an equipped unit */
  place: string;
  quantity: number;
  quality: number | null;
  unit: 'scu' | 'count';
  /** where this unit is equipped, when it is: a ship, or the locker (035) */
  equippedOn?: string;
  /** the Stash set that lists this line (051) — a reminder, not a lock */
  inSet?: string;
}

interface Draft {
  qty: string;
  q: string;
}

const draftOf = (h: EditableHolding): Draft => ({
  qty: String(h.quantity),
  q: h.quality === null ? '' : String(h.quality),
});

function parse(h: EditableHolding, d: Draft, allowQuality: boolean) {
  const qty = Number(d.qty);
  const q = d.q.trim() === '' ? null : Number(d.q);
  const qtyOk = d.qty.trim() !== '' && Number.isFinite(qty) && qty > 0;
  const qOk = !allowQuality || q === null || (Number.isInteger(q) && q >= 0 && q <= 1000);
  const dirty = qty !== h.quantity || (allowQuality && q !== h.quality);
  return { qty, q, valid: qtyOk && qOk, dirty };
}

export function EditHoldingsDialog({
  title,
  holdings,
  allowQuality = false,
  qualityOptions,
  allowLost = false,
  allowBoxes = false,
  onClose,
}: {
  title: string;
  holdings: EditableHolding[];
  /** crafting materials only */
  allowQuality?: boolean;
  /** the material's known quality constants (tier ladder + q500 / q0
   * specials): quality is quantized, so the field is a picker — a value
   * off the band stays selectable only as what it already is */
  qualityOptions?: number[];
  /** items only (031): a unit the game took is declared lost, not deleted */
  allowLost?: boolean;
  /** materials only (042): SCU lines get a Boxes disclosure — the
   * container rows behind the quantity, and "Set total from boxes" */
  allowBoxes?: boolean;
  onClose: () => void;
}) {
  const set = useSetHolding();
  const del = useDeleteHolding();
  const writeOff = useWriteOff();
  const [lost, setLost] = useState<EditableHolding | null>(null);
  const [drafts, setDrafts] = useState<Map<number, Draft>>(() => new Map(holdings.map((h) => [h.id, draftOf(h)])));
  const [confirm, setConfirm] = useState<EditableHolding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  // rows come and go under us (a merge, a delete) and change underneath
  // us (a write-off): keep a draft the user has typed in, re-seed one
  // that still mirrors the holding as it was, seed the newcomers
  const seen = useRef(new Map<number, Draft>());
  useEffect(() => {
    setDrafts((prev) => {
      const next = new Map<number, Draft>();
      for (const h of holdings) {
        const fresh = draftOf(h);
        const was = seen.current.get(h.id);
        const d = prev.get(h.id);
        const untouched = !d || !was || (d.qty === was.qty && d.q === was.q);
        next.set(h.id, untouched ? fresh : d);
      }
      seen.current = new Map(holdings.map((h) => [h.id, draftOf(h)]));
      return next;
    });
  }, [holdings]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirm && !lost) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, confirm, lost]);

  const rows = holdings.map((h) => {
    const d = drafts.get(h.id) ?? draftOf(h);
    return { h, d, ...parse(h, d, allowQuality) };
  });
  const dirtyRows = rows.filter((r) => r.dirty);
  const canSaveAll = dirtyRows.length > 0 && dirtyRows.every((r) => r.valid);
  const busy = set.isPending || del.isPending || writeOff.isPending || savingAll;

  const setDraft = (id: number, patch: Partial<Draft>) =>
    setDrafts((prev) => {
      const next = new Map(prev);
      next.set(id, { ...(prev.get(id) ?? { qty: '', q: '' }), ...patch });
      return next;
    });

  const saveOne = async (r: (typeof rows)[number]) => {
    await set.mutateAsync({ id: r.h.id, quantity: r.qty, quality: allowQuality ? r.q : undefined });
  };
  const save = async (r: (typeof rows)[number]) => {
    setError(null);
    try {
      await saveOne(r);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const saveAll = async () => {
    setError(null);
    setSavingAll(true);
    try {
      // sequential: a quality merge can fold two of these rows together
      for (const r of dirtyRows) await saveOne(r);
    } catch (e) {
      setError((e as Error).message);
    }
    setSavingAll(false);
  };
  const remove = (h: EditableHolding) => {
    setError(null);
    del.mutate(h.id, { onError: (e) => setError((e as Error).message) });
    setConfirm(null);
  };

  return (
    <div className={styles.overlay} onClick={busy ? undefined : onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <h4 className={styles.title}>
            {title}
            <span className={styles.meta}> · edit holdings</span>
          </h4>
          <button className={styles.close} title="close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          {allowQuality
            ? 'Quality picks from the material’s known constants; one already held at that location folds the two rows into one.'
            : 'Quality is a fact of the item; moves happen in Logistics.'}
          {allowLost && ' Lost… writes a unit off as lost (kept in History); delete is for corrections.'}
          {holdings.some((h) => h.equippedOn) && ' Deleting an equipped unit leaves its slot empty.'}
          {holdings.some((h) => h.inSet) &&
            ` A piece of the set “${holdings.find((h) => h.inSet)!.inSet}”: fewer of it here can leave a set incomplete.`}
        </p>

        {holdings.length === 0 ? (
          <p className={styles.empty}>nothing held</p>
        ) : (
          <ul className={styles.rows}>
            <li className={styles.headRow} aria-hidden>
              <span>Item</span>
              <span>Location</span>
              <span>{allowQuality ? 'Quantity · quality' : 'Quantity'}</span>
              <span />
            </li>
            {rows.map((r) => (
              <li key={r.h.id} className={r.dirty ? styles.rowDirty : styles.row}>
                <span className={styles.item}>{r.h.item}</span>
                <span className={styles.place} title={r.h.equippedOn ? 'equipped — where it sits IS its location' : undefined}>
                  {r.h.place}
                </span>
                <span className={styles.fields}>
                  <input
                    className={styles.field}
                    type="number"
                    inputMode="decimal"
                    min={r.h.unit === 'scu' ? 0.001 : 1}
                    step={r.h.unit === 'scu' ? 0.001 : 1}
                    value={r.d.qty}
                    aria-label={`quantity at ${r.h.place}`}
                    disabled={busy}
                    onChange={(e) => setDraft(r.h.id, { qty: e.target.value })}
                  />
                  <span className={styles.unit}>{r.h.unit === 'scu' ? 'SCU' : '×'}</span>
                  {allowQuality ? (
                    <>
                      <span className={styles.unit}>q</span>
                      {qualityOptions ? (
                        <select
                          className={styles.fieldQ}
                          value={r.d.q}
                          aria-label={`quality at ${r.h.place}`}
                          disabled={busy}
                          onChange={(e) => setDraft(r.h.id, { q: e.target.value })}
                        >
                          {/* a banded material always has a quality: no "unset" choice;
                              a row recorded without one keeps that only as what it is */}
                          {r.h.quality === null && <option value="">—</option>}
                          {r.h.quality !== null && !qualityOptions.includes(r.h.quality) && (
                            <option value={String(r.h.quality)}>{r.h.quality} (off band)</option>
                          )}
                          {qualityOptions.map((q) => (
                            <option key={q} value={String(q)}>
                              {q}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className={styles.fieldQ}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={1000}
                          step={1}
                          value={r.d.q}
                          placeholder="—"
                          aria-label={`quality at ${r.h.place}`}
                          disabled={busy}
                          onChange={(e) => setDraft(r.h.id, { q: e.target.value })}
                        />
                      )}
                    </>
                  ) : (
                    r.h.quality !== null && <span className={styles.q}>q{r.h.quality}</span>
                  )}
                </span>
                <span className={styles.actions}>
                  {allowLost && !r.dirty && (
                    <button
                      className={styles.lost}
                      title="declare lost — the game took it"
                      aria-label={`lost ${r.h.place}`}
                      disabled={busy}
                      onClick={() => setLost(r.h)}
                    >
                      Lost…
                    </button>
                  )}
                  {r.dirty && (
                    <button className={styles.save} disabled={!r.valid || busy} onClick={() => void save(r)}>
                      <SaveIcon /> Save
                    </button>
                  )}
                  <button
                    className={styles.del}
                    title="delete this holding"
                    aria-label={`delete ${r.h.place}`}
                    disabled={busy}
                    onClick={() => setConfirm(r.h)}
                  >
                    <TrashIcon />
                  </button>
                </span>
                {allowBoxes && r.h.unit === 'scu' && (
                  <BoxesPanel
                    holdingId={r.h.id}
                    place={r.h.place}
                    quantity={r.h.quantity}
                    disabled={busy}
                    onError={setError}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <footer className={styles.foot}>
          {error ? <span className={styles.error}>{error}</span> : <span />}
          <button className={styles.saveAll} disabled={!canSaveAll || busy} onClick={() => void saveAll()}>
            <SaveIcon /> {savingAll ? 'Saving…' : `Save all${dirtyRows.length > 0 ? ` (${dirtyRows.length})` : ''}`}
          </button>
        </footer>

        {lost && (
          <LostDialog
            title={`Declare lost — ${lost.item}`}
            lines={[`${lost.item} · ${lost.place}`]}
            maxQuantity={lost.quantity}
            defaultNote={lost.equippedOn ? `with ${lost.equippedOn}` : ''}
            pending={writeOff.isPending}
            error={error}
            onConfirm={(quantity, note) => {
              setError(null);
              writeOff.mutate(
                { id: lost.id, quantity, note },
                { onSuccess: () => setLost(null), onError: (e) => setError((e as Error).message) },
              );
            }}
            onClose={() => setLost(null)}
          />
        )}
        {confirm && (
          <div className={styles.confirmOverlay} onClick={() => setConfirm(null)}>
            <div className={styles.confirm} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <strong className={styles.confirmTitle}>Delete this holding?</strong>
              <span className={styles.confirmText}>
                {title} at {confirm.place} — {formatQty(confirm.quantity)}{' '}
                {confirm.unit === 'scu' ? 'SCU' : 'unit(s)'} gone from the ledger.{' '}
                {confirm.equippedOn
                  ? `It is equipped (${confirm.equippedOn}): the slot will be left empty.`
                  : 'This does not touch the game — only what Bosun believes you hold.'}
              </span>
              <span className={styles.confirmFoot}>
                <button className={styles.keep} onClick={() => setConfirm(null)}>
                  Keep
                </button>
                <button className={styles.danger} disabled={busy} onClick={() => remove(confirm)}>
                  Delete
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SaveIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={8} strokeLinejoin="round" strokeLinecap="round">
        <path d="M18,18 H70 L82,30 V82 H18 Z" />
        <path d="M32,18 V40 H64 V18" />
        <path d="M30,82 V58 H70 V82" />
      </g>
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={8} strokeLinejoin="round" strokeLinecap="round">
        <path d="M22,30 H78 M40,30 V20 H60 V30 M28,30 L33,84 H67 L72,30" />
        <path d="M44,44 V72 M56,44 V72" />
      </g>
    </svg>
  );
}
