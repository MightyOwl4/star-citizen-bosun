/**
 * Add-ship dialog (feature 013): pick a flyable catalog hull (025:
 * flight-ready only, reward variants hidden), optional title. Duplicates are normal — two Cutlasses
 * is a fleet, not a mistake.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useAddShip } from '@/lib/api/fleet';
import { isFlyableHull } from '@/lib/fleetImport';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import type { VehicleRow } from '@/types/crafting';
import styles from './AddShipDialog.module.scss';

export function AddShipDialog({
  vehicles,
  recordedBuild,
  onClose,
}: {
  vehicles: VehicleRow[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const add = useAddShip();
  const [query, setQuery] = useState('');
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // flyable hulls only (025): no concept rows, no reward variants
  const pickable = useMemo(
    () => vehicles.filter(isFlyableHull).sort((a, b) => a.name.localeCompare(b.name)),
    [vehicles],
  );

  const why = busy ? null : vehicle === null ? 'pick a ship model' : null;

  const submit = async () => {
    if (!vehicle) return;
    setBusy(true);
    setError(null);
    try {
      await add.mutateAsync({ vehicleUuid: vehicle.uuid, name, recordedBuild });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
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
          <h3 className={styles.title}>Add ship</h3>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.fieldRow}>
          <span className={styles.label}>Model</span>
          {vehicle ? (
            <button
              className={styles.picked}
              onClick={() => {
                setVehicle(null);
                setQuery('');
              }}
            >
              {vehicle.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder="Ship model…"
              query={query}
              onQuery={setQuery}
              hits={fuzzyFilter(query, pickable, (v) => v.name, 8, WORD_START_SCORE)}
              keyOf={(v) => v.uuid}
              onPick={setVehicle}
              renderHit={(v) => (
                <>
                  {v.name}
                  <span className={styles.meta}>
                    {[
                      v.manufacturer_name,
                      v.role,
                      v.production_status !== 'flight-ready' ? v.production_status : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              )}
            />
          )}
        </div>
        <div className={styles.fieldRow}>
          <span className={styles.label}>Title</span>
          <input
            className={styles.nameInput}
            placeholder="optional — only needed to tell two of the same hull apart"
            title="Shown beside the model name. Leave blank unless you own more than one of this ship and want to tell them apart."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <footer className={styles.foot}>
          <span className={styles.footLeft}>
            <span className={styles.tip}>
              hauling never needs a registered ship — this is for equipment
            </span>
            {why && <span className={styles.why}>{why}</span>}
          </span>
          {error && <span className={styles.error}>{error}</span>}
          <button
            className={styles.submit}
            disabled={why !== null || busy}
            onClick={() => void submit()}
          >
            {busy ? 'Adding…' : 'Add ship'}
          </button>
        </footer>
      </div>
    </div>
  );
}
