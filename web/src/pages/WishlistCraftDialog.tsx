/**
 * Craft from a wishlist entry (the Stash intake, batch form). The
 * wishlist is a running target, but crafting is precise: only units
 * whose every slot fills WHOLLY at one exact quality are offered
 * (planEntryCrafts), best qualities first — regardless of the wished
 * count. Materials are ALWAYS deducted here (user call 2026-08-09);
 * items acquired outside the pipeline enter via the Stash's Add loot
 * or the configurator's craft dialog with its deduct switch.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useCraftItem } from '@/lib/api/stash';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty, round2 } from '@/lib/quantity';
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

  // the batch is uniform more often than not — aggregate the selected
  // units per ingredient, one row per quality tier drawn from
  const { ingredients, productMix } = useMemo(() => {
    interface Tier { quality: number; qty: number; units: number }
    const byOrdinal = new Map<number, { ordinal: number; name: string; unit: 'scu' | 'count'; tiers: Tier[] }>();
    const productMix = new Map<number, number>();
    for (const u of plan.slice(0, count)) {
      productMix.set(u.productQuality, (productMix.get(u.productQuality) ?? 0) + 1);
      for (const s of u.slots) {
        const rec = byOrdinal.get(s.ordinal) ??
          { ordinal: s.ordinal, name: s.name, unit: s.unit, tiers: [] };
        const take = s.takes.reduce((a, t) => a + t.take, 0);
        const tier = rec.tiers.find((t) => t.quality === s.quality);
        if (tier) {
          tier.qty = round2(tier.qty + take);
          tier.units += 1;
        } else {
          rec.tiers.push({ quality: s.quality, qty: round2(take), units: 1 });
        }
        byOrdinal.set(s.ordinal, rec);
      }
    }
    for (const rec of byOrdinal.values()) rec.tiers.sort((a, b) => b.quality - a.quality);
    return {
      ingredients: [...byOrdinal.values()].sort((a, b) => a.ordinal - b.ordinal),
      productMix,
    };
  }, [plan, count]);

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

        <p className={styles.products}>
          products:{' '}
          {[...productMix.entries()].map(([q, n]) => `q${q} ×${n}`).join(' · ')}
        </p>

        <div className={styles.slotGrid}>
          {ingredients.flatMap((ing, gi) =>
            ing.tiers.map((t, i) => (
              <Fragment key={`${ing.ordinal}|${t.quality}`}>
                {(gi > 0 || i > 0) && <span className={styles.rule} />}
                <span className={styles.slotName}>{i === 0 ? ing.name : ''}</span>
                <span className={styles.slotQ}>q{t.quality}</span>
                <span className={styles.slotQtyNum}>{formatQty(t.qty)}</span>
                <span className={styles.slotUnit}>{ing.unit === 'scu' ? 'SCU' : 'pcs'}</span>
                <span className={styles.slotUnits} title="units drawing this tier">
                  ×{t.units}
                </span>
              </Fragment>
            )),
          )}
        </div>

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
