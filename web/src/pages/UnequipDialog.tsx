/**
 * Unequip dialog (027): a stash-linked part needs a destination — the
 * unit moves there; a loose part just clears.
 */
import { useEffect, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import type { SlotView } from '@/lib/loadout';
import type { LocationRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';

export function UnequipDialog({
  view,
  locations,
  busy,
  onConfirm,
  onClose,
  guideLinked = 'This part is from your stash. Where does it go? The unit moves there and the port is left empty.',
  guideLoose = 'Loose part — clearing it changes nothing in your stash. The port is left empty; the equip dialog can put the stock part back.',
}: {
  view: SlotView;
  locations: LocationRow[];
  busy: boolean;
  onConfirm: (destination: string | undefined) => Promise<void>;
  onClose: () => void;
  guideLinked?: string;
  guideLoose?: string;
}) {
  const linked = view.equipped?.holdingId !== null && view.equipped?.holdingId !== undefined;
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
    setError(null);
    try {
      await onConfirm(linked ? location?.uuid : undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Unequip · {view.equipped?.name}</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        {linked ? (
          <>
            <p className={styles.guide}>{guideLinked}</p>
            <LocationPicker
              locations={locations}
              picked={location}
              onPick={setLocation}
              placeholder="Storage location…"
            />
          </>
        ) : (
          <p className={styles.guide}>{guideLoose}</p>
        )}
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          <button
            className={base.submit}
            disabled={busy || (linked && !location)}
            onClick={() => void confirm()}
          >
            {busy ? 'Working…' : 'Unequip'}
          </button>
        </footer>
      </div>
    </div>
  );
}
