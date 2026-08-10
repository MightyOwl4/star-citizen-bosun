/**
 * Craft from a wishlist entry (the Stash intake, batch form). The
 * wishlist is a running target, but crafting is precise: only units
 * whose every slot fills WHOLLY at one exact quality are offered
 * (planEntryCrafts), best qualities first — regardless of the wished
 * count. Materials are ALWAYS deducted here (user call 2026-08-09);
 * items acquired outside the pipeline enter via the Stash's Add loot
 * or the configurator's craft dialog with its deduct switch.
 */
import { useEffect, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useCraftItem } from '@/lib/api/stash';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import type { CraftUnit } from '@/lib/wishlistAllocation';
import type { LocationRow } from '@/types/crafting';
import styles from './WishlistCraftDialog.module.scss';

export function WishlistCraftDialog({
  entryId,
  itemName,
  itemUuid,
  units,
  storageLocations,
  recordedBuild,
  onClose,
}: {
  /** the wishlist entry being fulfilled — each craft +1s its progress */
  entryId: number;
  itemName: string;
  itemUuid: string;
  /** precise-craftable units, best qualities first */
  units: CraftUnit[];
  storageLocations: LocationRow[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const craft = useCraftItem();
  // freeze the plan at mount: each successful craft invalidates
  // holdings, which would replan the live prop mid-batch under the
  // running loop — the snapshot is what the user confirmed
  const [plan] = useState(units);
  const [count, setCount] = useState(plan.length);
  const [locationQuery, setLocationQuery] = useState('');
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const locationHits = location
    ? []
    : fuzzyFilter(locationQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE);

  const fmt = (n: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(n)} SCU` : `× ${formatQty(n)}`;

  const submit = async () => {
    if (!location) return;
    setBusy(true);
    setError(null);
    // sequential: each unit is one atomic craft_item() transaction —
    // a mid-batch failure keeps the units already crafted and reports
    // where it stopped
    for (let i = 0; i < count; i++) {
      const u = plan[i];
      try {
        await craft.mutateAsync({
          itemUuid,
          quality: u.productQuality,
          locationUuid: location.uuid,
          recordedBuild,
          slotQualities: u.slots.map((s) => ({ slotOrdinal: s.ordinal, quality: s.quality })),
          deductions: u.slots.flatMap((s) => s.takes),
          wishlistEntryId: entryId,
        });
        setDone(i + 1);
      } catch (e) {
        // the remaining plan is stale after a partial batch — report
        // and close-only; reopening replans against fresh stock
        setError(`crafted ${i} of ${count} — ${(e as Error).message}`);
        setBusy(false);
        return;
      }
    }
    onClose();
  };

  return (
    <div className={styles.overlay} onClick={busy ? undefined : onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.head}>
          <h3 className={styles.title}>Craft {itemName}</h3>
          <span className={styles.counter}>
            <button
              className={styles.counterBtn}
              disabled={busy || count <= 1}
              onClick={() => setCount(count - 1)}
            >
              −
            </button>
            ×{count}
            <button
              className={styles.counterBtn}
              disabled={busy || count >= plan.length}
              onClick={() => setCount(count + 1)}
            >
              +
            </button>
          </span>
          <span className={styles.max}>
            {plan.length} craftable at exact qualities
          </span>
          <button className={styles.close} title="close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </header>

        {plan.slice(0, count).map((u, i) => (
          <div key={i} className={styles.unitRow}>
            <span className={styles.unitQ}>q{u.productQuality}</span>
            <span className={styles.unitMix}>
              {u.slots
                .map((s) => `${s.name} ${fmt(s.takes.reduce((a, t) => a + t.take, 0), s.unit)} @ q${s.quality}`)
                .join(' · ')}
            </span>
          </div>
        ))}

        <div className={styles.locationRow}>
          <span className={styles.label}>Stash to</span>
          {location ? (
            <button
              className={styles.picked}
              disabled={busy}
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

        <footer className={styles.foot}>
          {error ? (
            <span className={styles.error}>{error}</span>
          ) : (
            <span className={styles.note}>
              materials are deducted from inventory
              {busy && ` — crafting ${done + 1} of ${count}…`}
            </span>
          )}
          {error === null && (
            <button
              className={styles.craftBtn}
              disabled={location === null || busy}
              onClick={submit}
            >
              {busy ? 'Crafting…' : `Craft ×${count}`}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
