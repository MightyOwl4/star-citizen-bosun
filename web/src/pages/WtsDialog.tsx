/**
 * The Discord sell-post composer: the visible trade stock rendered as
 * paste-ready WTS text. Reserved amounts are never advertised (the
 * wishlist has spoken for them) and unspecified-quality stock is
 * unlistable — what you paste is what you can actually hand over.
 */
import { useEffect, useMemo, useState } from 'react';
import { buildWtsText, type WtsRow } from '@/lib/wts';
import styles from './WtsDialog.module.scss';

export function WtsDialog({
  rows,
  text: fixedText,
  onClose,
  pool = false,
}: {
  rows: WtsRow[];
  /** 050: the post as given (a stash lens writes its own lines — gear
   * has no tier grid to compose from); `rows` is ignored then */
  text?: string;
  onClose: () => void;
  /** org pool mode: the rows are member pledges-of-view, already free
   * stock — the footer speaks pool, not personal reservations */
  pool?: boolean;
}) {
  const [bold, setBold] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const text = useMemo(() => fixedText ?? buildWtsText(rows, { bold }), [fixedText, rows, bold]);

  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.head}>
          <h3 className={styles.title}>Discord sell post</h3>
          {fixedText === undefined && (
            <label className={styles.boldToggle}>
              <input
                type="checkbox"
                checked={bold}
                onChange={(e) => setBold(e.target.checked)}
              />
              bold qualities (Discord markdown)
            </label>
          )}
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <textarea
          className={styles.text}
          readOnly
          rows={Math.min(14, Math.max(4, text.split('\n').length + 1))}
          value={text}
        />

        <footer className={styles.foot}>
          <span className={styles.note}>
            {fixedText !== undefined
              ? 'mounted and worn gear left out'
              : pool
              ? "members' pledged and wishlist-reserved stock never reaches the pool; unspecified-quality lines left out"
              : 'wishlist-reserved and unspecified-quality stock left out'}
          </span>
          <button className={styles.copyBtn} disabled={text === ''} onClick={copy}>
            {copied ? 'Copied ✓' : 'Copy'}
          </button>
        </footer>
      </div>
    </div>
  );
}
