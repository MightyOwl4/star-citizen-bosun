/**
 * Manual item entry (feature 012, the loot path): any catalog item,
 * quality defaulting to the unknown-provenance 500, count, storage
 * location. Crafted output has its own flow on the blueprint page.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { shipDisplayName, type FleetShip } from '@/lib/api/fleet';
import { useUpsertHolding } from '@/lib/api/materials';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatAuec } from '@/lib/auec';
import type { ItemRow, LocationRow, VehicleRow } from '@/types/crafting';
import styles from './AddItemDialog.module.scss';

/** A "where": a storage location, or one of the player's ships (013 —
 * ships hold equipment; the ship's fleet id is the storage key). */
interface PlaceOption {
  uuid: string;
  name: string;
  meta: string;
  /** set only for fleet ships — flips the insurance reminder on */
  shipVehicle?: VehicleRow | undefined;
  isShip?: boolean;
}

export function AddItemDialog({
  items,
  storageLocations,
  ships = [],
  recordedBuild,
  onClose,
}: {
  items: ItemRow[];
  storageLocations: LocationRow[];
  ships?: Array<{ ship: FleetShip; vehicle: VehicleRow | undefined }>;
  recordedBuild: string;
  onClose: () => void;
}) {
  const upsert = useUpsertHolding();
  const [itemQuery, setItemQuery] = useState('');
  const [item, setItem] = useState<ItemRow | null>(null);
  const [quality, setQuality] = useState('500');
  const [count, setCount] = useState('1');
  const [locQuery, setLocQuery] = useState('');
  const [loc, setLoc] = useState<PlaceOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const places: PlaceOption[] = useMemo(
    () => [
      ...storageLocations.map((l) => ({
        uuid: l.uuid,
        name: l.name,
        meta: [l.classification, l.parent_name].filter(Boolean).join(' · '),
      })),
      ...ships.map(({ ship, vehicle }) => ({
        uuid: ship.id,
        name: shipDisplayName(ship, vehicle),
        meta: ['your ship', vehicle?.name].filter(Boolean).join(' · '),
        shipVehicle: vehicle,
        isShip: true,
      })),
    ],
    [storageLocations, ships],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const q = quality === '' ? null : Number(quality);
  const n = Number(count);
  // why the button is disabled — the form has no mandatory-field marks
  const why = busy
    ? null
    : item === null
      ? 'pick an item'
      : loc === null
        ? 'pick a location'
        : q === null || q < 0 || q > 1000
          ? 'quality must be 0–1000'
          : count === '' || !Number.isInteger(n) || n < 1
            ? 'count must be at least 1'
            : null;
  const canSubmit = why === null && !busy;

  const submit = async () => {
    if (!item || !loc || q === null) return;
    setBusy(true);
    setError(null);
    try {
      await upsert.mutateAsync({
        material_uuid: null,
        item_uuid: item.uuid,
        location_uuid: loc.uuid,
        quality: q,
        quantity: n,
        unit: 'count',
        recorded_build: recordedBuild,
      });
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
          <h3 className={styles.title}>Add items</h3>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.fieldRow}>
          <span className={styles.label}>Item</span>
          {item ? (
            <button
              className={styles.picked}
              onClick={() => {
                setItem(null);
                setItemQuery('');
              }}
            >
              {item.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder="Item name…"
              query={itemQuery}
              onQuery={setItemQuery}
              hits={fuzzyFilter(itemQuery, items, (i) => i.name, 8, WORD_START_SCORE)}
              keyOf={(i) => i.uuid}
              onPick={setItem}
              renderHit={(i) => (
                <>
                  {i.name}
                  <span className={styles.meta}>
                    {[i.type_label, i.sub_type_label].filter(Boolean).join(' · ')}
                  </span>
                </>
              )}
            />
          )}
        </div>
        <div className={styles.fieldRow}>
          <span className={styles.label}>Quality</span>
          <input
            className={styles.qInput}
            inputMode="numeric"
            value={quality}
            onChange={(e) => setQuality(e.target.value.replace(/\D/g, ''))}
          />
          <span className={styles.label}>Count</span>
          <input
            className={styles.qInput}
            inputMode="numeric"
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        <div className={styles.fieldRow}>
          <span className={styles.label}>Where</span>
          {loc ? (
            <button
              className={styles.picked}
              onClick={() => {
                setLoc(null);
                setLocQuery('');
              }}
            >
              {loc.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder={ships.length > 0 ? 'Storage location or your ship…' : 'Storage location…'}
              query={locQuery}
              onQuery={setLocQuery}
              hits={fuzzyFilter(locQuery, places, (p) => p.name, 8, WORD_START_SCORE)}
              keyOf={(p) => p.uuid}
              onPick={setLoc}
              renderHit={(p) => (
                <>
                  {p.name}
                  <span className={styles.meta}>{p.meta}</span>
                </>
              )}
            />
          )}
        </div>
        {loc?.isShip && (
          <p className={styles.insuranceNote}>
            ⚠ changing equipped components touches insurance — a claim brings
            the ship back with STOCK components
            {loc.shipVehicle?.insurance_claim_time != null && (
              <>
                {' '}
                (claim ~{Math.round(loc.shipVehicle.insurance_claim_time)} min
                {loc.shipVehicle.insurance_expedite_time != null &&
                  ` · expedite ~${Math.round(loc.shipVehicle.insurance_expedite_time)} min`}
                {loc.shipVehicle.insurance_expedite_cost != null &&
                  ` for ${formatAuec(Math.round(loc.shipVehicle.insurance_expedite_cost))} aUEC`}
                )
              </>
            )}
          </p>
        )}

        <footer className={styles.foot}>
          <span className={styles.footLeft}>
            <span className={styles.tip}>
              tip: unknown provenance? leave quality at 500 — the loot default
            </span>
            {why && <span className={styles.why}>{why}</span>}
          </span>
          {error && <span className={styles.error}>{error}</span>}
          <button className={styles.submit} disabled={!canSubmit} onClick={() => void submit()}>
            {busy ? 'Adding…' : 'Add'}
          </button>
        </footer>
      </div>
    </div>
  );
}
