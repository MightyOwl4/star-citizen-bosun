/**
 * Stow-as-kit dialog (035): name the kit and pick where it lives —
 * confirming moves every worn piece there and files them under the
 * new kit.
 */
import { useEffect, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import type { LocationRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';

export function StowKitDialog({
  locations,
  initialName = '',
  busy,
  onConfirm,
  onClose,
}: {
  locations: LocationRow[];
  /** the worn outfit's name, when it has one — the kit inherits it */
  initialName?: string;
  busy: boolean;
  onConfirm: (name: string, locationUuid: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const confirm = async () => {
    if (!location) return;
    setError(null);
    try {
      await onConfirm(name, location.uuid);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Stow worn as a kit</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          Every worn piece moves to the picked location and the kit remembers the whole set —
          equip it later to dress back up in one step.
        </p>
        <input
          className={styles.search}
          placeholder="kit name — “bunker heavy”…"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <LocationPicker
          locations={locations}
          picked={location}
          onPick={setLocation}
          placeholder="Storage location…"
        />
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          <button
            className={base.submit}
            disabled={busy || !location || !name.trim()}
            onClick={() => void confirm()}
          >
            {busy ? 'Working…' : 'Stow'}
          </button>
        </footer>
      </div>
    </div>
  );
}
