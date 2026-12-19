/**
 * Share dialog (027d/e): the ship's public link. One link per ship —
 * create it once and it stays stable; it shows a frozen snapshot that
 * the owner refreshes on purpose (same link). Stopping a share keeps
 * the link as a tombstone (model only) and sharing again revives it.
 */
import { useEffect, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { HandleNote } from '@/components/HandleNote/HandleNote';
import { shareUrl, useShareShip, useShipShare, useStopSharing } from '@/lib/api/share';
import base from './AddShipDialog.module.scss';
import styles from './ShareDialog.module.scss';

export function ShareDialog({ shipId, onClose }: { shipId: string; onClose: () => void }) {
  const { data: share, isPending } = useShipShare(shipId);
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const shareShip = useShareShip();
  const stop = useStopSharing();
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
  const stopped = share?.revoked_at !== null && share?.revoked_at !== undefined;
  const snapshotAt = share
    ? new Date(share.snapshot_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : null;
  const takeSnapshot = () =>
    versionId === null ? Promise.resolve() : shareShip.mutateAsync({ shipId, versionId });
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
          stats and loadout as they are the moment you share. Nothing else
          from your account. Later edits stay private until you update the
          snapshot. Stop sharing and the link only says which model used
          to live here; share again and the same link comes back.
        </p>
        <p className={styles.guide}>
          <HandleNote lead="The page says who shared it: your handle," />
        </p>
        {isPending ? null : url && !stopped ? (
          <>
            <div className={styles.linkRow}>
              <input className={styles.linkInput} readOnly value={url} onFocus={(e) => e.target.select()} />
              <button className={base.submit} onClick={copy}>
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <p className={styles.snapshot}>snapshot from {snapshotAt}</p>
            <footer className={base.foot}>
              {error && <span className={base.error}>{error}</span>}
              <button
                className={styles.revokeBtn}
                disabled={stop.isPending}
                onClick={() => void act(() => stop.mutateAsync(shipId))}
              >
                {stop.isPending ? 'Working…' : 'Stop sharing'}
              </button>
              <button
                className={base.submit}
                disabled={shareShip.isPending || versionId === null}
                onClick={() => void act(takeSnapshot)}
              >
                {shareShip.isPending ? 'Working…' : 'Update snapshot'}
              </button>
            </footer>
          </>
        ) : url ? (
          <>
            <p className={styles.snapshot}>not shared — {url} shows the model only</p>
            <footer className={base.foot}>
              {error && <span className={base.error}>{error}</span>}
              <button
                className={base.submit}
                disabled={shareShip.isPending || versionId === null}
                onClick={() => void act(takeSnapshot)}
              >
                {shareShip.isPending ? 'Working…' : 'Share again'}
              </button>
            </footer>
          </>
        ) : (
          <footer className={base.foot}>
            {error && <span className={base.error}>{error}</span>}
            <button
              className={base.submit}
              disabled={shareShip.isPending || versionId === null}
              onClick={() => void act(takeSnapshot)}
            >
              {shareShip.isPending ? 'Working…' : 'Create public link'}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
