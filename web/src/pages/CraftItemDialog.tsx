/**
 * Perform a craft (feature: the Stash's intake). Confirms the
 * configured slot qualities, asks WHERE the craft happens — crafting
 * is location-specific (the game's rule): only materials deposited at
 * that location exist for the fabricator, and the product lands
 * there too. The deduct switch exists because items traded for or
 * crafted BEFORE Bosun tracked them must be addable without touching
 * stock.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useCraftItem } from '@/lib/api/stash';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { planCraftDeductions, type CraftIngredient } from '@/lib/stash';
import type { HoldingRow } from '@/types/materials';
import type { LocationRow } from '@/types/crafting';
import styles from './CraftItemDialog.module.scss';

export interface CraftSlotLine extends CraftIngredient {
  subjectName: string;
  unit: 'scu' | 'count';
}

export function CraftItemDialog({
  itemName,
  itemUuid,
  productQuality,
  slots,
  holdings,
  itemByCommodity,
  storageLocations,
  recordedBuild,
  onClose,
}: {
  itemName: string;
  itemUuid: string;
  productQuality: number;
  slots: CraftSlotLine[];
  holdings: HoldingRow[];
  itemByCommodity: Map<string, string>;
  storageLocations: LocationRow[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const craft = useCraftItem();
  const [deduct, setDeduct] = useState(true);
  const [locationQuery, setLocationQuery] = useState('');
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // no location yet = the cross-location preview; the craft itself
  // only ever counts LOCAL stock
  const plans = useMemo(
    () => planCraftDeductions(slots, holdings, itemByCommodity, location?.uuid ?? null),
    [slots, holdings, itemByCommodity, location],
  );
  const planByOrdinal = new Map(plans.map((p) => [p.ordinal, p]));
  const allStocked = plans.every((p) => p.enough);

  const locationHits = location
    ? []
    : fuzzyFilter(locationQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE);

  const fmt = (n: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(n)} SCU` : `× ${formatQty(n)}`;

  const canCraft =
    location !== null && (!deduct || allStocked) && !craft.isPending;

  const submit = () => {
    if (!location) return;
    setError(null);
    craft.mutate(
      {
        itemUuid,
        quality: productQuality,
        locationUuid: location.uuid,
        recordedBuild,
        slotQualities: slots.map((s) => ({ slotOrdinal: s.ordinal, quality: s.quality })),
        deductions: deduct ? plans.flatMap((p) => p.takes) : [],
      },
      { onSuccess: onClose, onError: (e) => setError(e.message) },
    );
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
          <h3 className={styles.title}>
            Craft {itemName} <span className={styles.product}>q{productQuality}</span>
          </h3>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {slots.map((s) => {
          const plan = planByOrdinal.get(s.ordinal)!;
          return (
            <div key={s.ordinal} className={styles.slotRow}>
              <span className={styles.slotName}>{s.subjectName}</span>
              <span className={styles.slotQty}>{fmt(s.required, s.unit)}</span>
              <span className={styles.slotQ}>q{s.quality}</span>
              <span
                className={plan.enough ? styles.haveOk : styles.haveShort}
                title={
                  location
                    ? `at ${location.name}`
                    : 'across all locations — pick where you craft'
                }
              >
                {plan.enough
                  ? `have ${fmt(plan.available, s.unit)}`
                  : `have ${fmt(plan.available, s.unit)} of ${fmt(s.required, s.unit)}`}
              </span>
            </div>
          );
        })}

        <div className={styles.locationRow}>
          <span className={styles.label}>Craft at</span>
          {location ? (
            <button
              className={styles.picked}
              onClick={() => {
                setLocation(null);
                setLocationQuery('');
              }}
            >
              {location.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder="Storage location…"
              query={locationQuery}
              onQuery={setLocationQuery}
              hits={locationHits}
              keyOf={(l) => l.uuid}
              onPick={setLocation}
              renderHit={(l) => (
                <>
                  {l.name}
                  <span className={styles.meta}>
                    {[l.classification, l.parent_name].filter(Boolean).join(' · ')}
                  </span>
                </>
              )}
            />
          )}
        </div>

        <label className={styles.deductRow}>
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={deduct}
            onChange={(e) => setDeduct(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          Deduct materials from inventory
        </label>

        <footer className={styles.foot}>
          {error && <span className={styles.error}>{error}</span>}
          {!error && location && deduct && !allStocked && (
            <span className={styles.warn}>
              missing materials here at the configured qualities — haul them
              in, craft elsewhere, or flip the switch to add without deducting
            </span>
          )}
          <button className={styles.craftBtn} disabled={!canCraft} onClick={submit}>
            {craft.isPending ? 'Crafting…' : 'Craft'}
          </button>
        </footer>
      </div>
    </div>
  );
}
