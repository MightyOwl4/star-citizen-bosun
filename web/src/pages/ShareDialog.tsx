/**
 * Share dialog (027d): the ship's public link. One link per ship —
 * create it once and it stays stable; revoke kills it for everyone,
 * and a later share mints a fresh slug.
 */
import { useEffect, useState } from 'react';
import { shareUrl, useCreateShare, useRevokeShare, useShipShare } from '@/lib/api/share';
import base from './AddShipDialog.module.scss';
import styles from './ShareDialog.module.scss';

export function ShareDialog({ shipId, onClose }: { shipId: string; onClose: () => void }) {
  const { data: share, isPending } = useShipShare(shipId);
  const create = useCreateShare();
  const revoke = useRevokeShare();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const url = share ? shareUrl(share.slug) : null;
  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const copy = () => {
    if (!url) return;
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Share this ship</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          Anyone with the link sees this ship read-only — model, title, base
          stats and loadout. Nothing else from your account. The link stays
          the same until you revoke it; revoking kills it for everyone.
        </p>
        {isPending ? null : url ? (
          <>
            <div className={styles.linkRow}>
              <input className={styles.linkInput} readOnly value={url} onFocus={(e) => e.target.select()} />
              <button className={base.submit} onClick={copy}>
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <footer className={base.foot}>
              {error && <span className={base.error}>{error}</span>}
              <button
                className={styles.revokeBtn}
                disabled={revoke.isPending}
                onClick={() => void act(() => revoke.mutateAsync(shipId))}
              >
                {revoke.isPending ? 'Working…' : 'Revoke link'}
              </button>
            </footer>
          </>
        ) : (
          <footer className={base.foot}>
            {error && <span className={base.error}>{error}</span>}
            <button
              className={base.submit}
              disabled={create.isPending}
              onClick={() => void act(() => create.mutateAsync(shipId))}
            >
              {create.isPending ? 'Working…' : 'Create public link'}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
