/**
 * Craft from a wishlist entry (the Stash intake, batch form). The
 * wishlist is a running target, but crafting is a concrete batch AND
 * location-specific (the game's rule): pick a location and the plan
 * reallocates against only the materials deposited there — mats
 * elsewhere count as non-existent. Each slot blends batch-wide, so
 * changing the count replans the whole batch (the fabricator's
 * model). The craft_item() DB guard is the final enforcement, so
 * the dialog opens freely. Materials
 * are ALWAYS deducted here (user call 2026-08-09); items acquired
 * outside the pipeline enter via the Stash's Add loot or the
 * configurator's craft dialog with its deduct switch.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useCraftItem } from '@/lib/api/stash';
import { formatQty, round2 } from '@/lib/quantity';
import {
  FAB_BATCH_LIMIT,
  maxCraftable,
  planCraftBatch,
  type AllocEntry,
  type StockRow,
} from '@/lib/wishlistAllocation';
import type { LocationRow } from '@/types/crafting';
import styles from './WishlistCraftDialog.module.scss';

export function WishlistCraftDialog({
  entryId,
  itemName,
  itemUuid,
  entry,
  stockByLocation,
  storageLocations,
  recordedBuild,
  onClose,
}: {
  /** the wishlist entry being fulfilled — each craft +1s its progress */
  entryId: number;
  itemName: string;
  itemUuid: string;
  entry: AllocEntry;
  /** holdings-as-stock grouped by location; the plan reallocates
   * against ONE location's stock when it's picked */
  stockByLocation: ReadonlyMap<string, StockRow[]>;
  storageLocations: LocationRow[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const craft = useCraftItem();
  // freeze the inputs at mount: each successful craft invalidates
  // holdings, which would replan the live props mid-batch under the
  // running loop — the snapshot is what the user confirmed
  const [frozen] = useState({ entry, stockByLocation });
  const [location, setLocation] = useState<LocationRow | null>(null);
  // operator picks (036): slot ordinal → the ONE exact quality that
  // slot may consume ("don't burn the q960"); absent = the calculated
  // mix, today's default. Reset on location change — different stock.
  const [picks, setPicks] = useState<ReadonlyMap<number, number>>(new Map());
  const [choosing, setChoosing] = useState<number | null>(null);
  const locStock = useMemo(
    () => (location ? (frozen.stockByLocation.get(location.uuid) ?? []) : []),
    [frozen, location],
  );
  // mats elsewhere count as non-existent — reallocate per location
  const craftable = useMemo(
    () => (location ? maxCraftable(frozen.entry, locStock, picks) : 0),
    [frozen, location, locStock, picks],
  );
  // -1 = "full" (follow the location's craftable); clamps below
  const [count, setCount] = useState(-1);
  const effectiveCount = count < 0 || count > craftable ? craftable : count;
  // averaging is batch-wide (the fabricator's model): the blend depends
  // on the batch size, so the plan replans per count — never slices
  const plan = useMemo(
    () => (location ? planCraftBatch(frozen.entry, locStock, effectiveCount, picks) : []),
    [frozen, location, locStock, effectiveCount, picks],
  );
  // the unconstrained plan: labels the chooser's "mix" chip with the
  // same Σ blend the wishlist chevrons show
  const mixQBySlot = useMemo(() => {
    if (!location) return new Map<number, number>();
    const size = Math.min(Math.max(effectiveCount, 1), maxCraftable(frozen.entry, locStock));
    const base = planCraftBatch(frozen.entry, locStock, size);
    return new Map(base[0]?.slots.map((s) => [s.ordinal, s.quality]) ?? []);
  }, [frozen, location, locStock, effectiveCount]);
  // what the location holds per slot — the chooser's quality chips
  const availBySlot = useMemo(() => {
    const by = new Map<number, { quality: number; qty: number }[]>();
    for (const def of frozen.entry.slots) {
      const perQ = new Map<number, number>();
      for (const r of locStock) {
        if (r.subjectUuid !== def.subjectUuid || r.quality === null) continue;
        perQ.set(r.quality, round2((perQ.get(r.quality) ?? 0) + r.quantity));
      }
      by.set(
        def.ordinal,
        [...perQ.entries()]
          .map(([quality, qty]) => ({ quality, qty }))
          .sort((a, b) => b.quality - a.quality),
      );
    }
    return by;
  }, [frozen, locStock]);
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

  // the batch is uniform (batch-wide averaging) — aggregate the units
  // per ingredient; the tier rows collapse to one blend per slot
  const { ingredients, productMix } = useMemo(() => {
    interface Tier { quality: number; qty: number; units: number }
    const byOrdinal = new Map<number, { ordinal: number; name: string; unit: 'scu' | 'count'; tiers: Tier[] }>();
    const productMix = new Map<number, number>();
    for (const u of plan) {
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
  }, [plan]);

  const submit = async () => {
    if (!location || effectiveCount === 0) return;
    setBusy(true);
    setError(null);
    // sequential: each unit is one atomic craft_item() transaction —
    // a mid-batch failure keeps the units already crafted and reports
    // where it stopped
    for (let i = 0; i < effectiveCount; i++) {
      const u = plan[i];
      try {
        await craft.mutateAsync({
          itemUuid,
          quality: u.productQuality,
          locationUuid: location.uuid,
          recordedBuild,
          // the material per slot comes from the entry's allocation (the
          // unit plan only carries takes) — the craft log derives the recipe from it
          slotQualities: u.slots.map((s) => ({
            slotOrdinal: s.ordinal,
            quality: s.quality,
            materialUuid: entry.slots.find((x) => x.ordinal === s.ordinal)?.subjectUuid,
          })),
          deductions: u.slots.flatMap((s) => s.takes),
          wishlistEntryId: entryId,
        });
        setDone(i + 1);
      } catch (e) {
        // the remaining plan is stale after a partial batch — report
        // and close-only; reopening replans against fresh stock
        setError(`crafted ${i} of ${effectiveCount} — ${(e as Error).message}`);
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
              disabled={busy || effectiveCount <= 1}
              onClick={() => setCount(effectiveCount - 1)}
            >
              −
            </button>
            ×{effectiveCount}
            <button
              className={styles.counterBtn}
              disabled={busy || effectiveCount >= craftable}
              onClick={() => setCount(effectiveCount + 1)}
            >
              +
            </button>
          </span>
          <span className={styles.max}>
            {location
              ? `${craftable} craftable at ${location.name}` +
                (craftable === FAB_BATCH_LIMIT && frozen.entry.count > FAB_BATCH_LIMIT
                  ? ' (fab queue cap)'
                  : '')
              : 'pick where you craft'}
          </span>
          <button className={styles.close} title="close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </header>

        <p className={styles.products}>
          products:{' '}
          {productMix.size > 0
            ? [...productMix.entries()].map(([q, n]) => `q${q} ×${n}`).join(' · ')
            : '—'}
        </p>

        <div className={styles.slotGrid}>
          {[...frozen.entry.slots]
            .sort((a, b) => a.ordinal - b.ordinal)
            .map((def, gi) => {
              const ing = ingredients.find((x) => x.ordinal === def.ordinal);
              const pick = picks.get(def.ordinal);
              const avail = availBySlot.get(def.ordinal) ?? [];
              const open = choosing === def.ordinal;
              return (
                <Fragment key={def.ordinal}>
                  {gi > 0 && <span className={styles.rule} />}
                  {ing ? (
                    ing.tiers.map((t, i) => (
                      <Fragment key={t.quality}>
                        {i > 0 && <span className={styles.rule} />}
                        <span className={styles.slotName}>{i === 0 ? ing.name : ''}</span>
                        {i === 0 ? (
                          <button
                            className={pick !== undefined ? styles.slotQPicked : styles.slotQBtn}
                            disabled={busy || location === null}
                            title="choose which quality this slot consumes"
                            onClick={() => setChoosing(open ? null : def.ordinal)}
                          >
                            q{t.quality} ▾
                          </button>
                        ) : (
                          <span className={styles.slotQ}>q{t.quality}</span>
                        )}
                        <span className={styles.slotQtyNum}>{formatQty(t.qty)}</span>
                        <span className={styles.slotUnit}>
                          {ing.unit === 'scu' ? 'SCU' : 'pcs'}
                        </span>
                      </Fragment>
                    ))
                  ) : (
                    // the pick over-constrains this location's stock —
                    // say so instead of blanking the grid
                    <>
                      <span className={styles.slotName}>{def.name}</span>
                      <button
                        className={pick !== undefined ? styles.slotQPicked : styles.slotQBtn}
                        disabled={busy || location === null}
                        onClick={() => setChoosing(open ? null : def.ordinal)}
                      >
                        {pick !== undefined ? `q${pick} ▾` : '— ▾'}
                      </button>
                      <span className={styles.shortNote}>
                        {location === null
                          ? ''
                          : pick !== undefined
                            ? 'not enough at this quality here'
                            : 'nothing usable here'}
                      </span>
                      <span className={styles.slotUnit} />
                    </>
                  )}
                  {open && (
                    <span className={styles.pickRow}>
                      <button
                        className={pick === undefined ? styles.pickChipActive : styles.pickChip}
                        disabled={busy}
                        title="the calculated best mix — the wishlist's Σ blend"
                        onClick={() => {
                          setPicks(new Map([...picks].filter(([o]) => o !== def.ordinal)));
                          setChoosing(null);
                        }}
                      >
                        mix{mixQBySlot.has(def.ordinal) ? ` Σq${mixQBySlot.get(def.ordinal)}` : ''}
                      </button>
                      {avail.map(({ quality, qty }) => (
                        <button
                          key={quality}
                          className={pick === quality ? styles.pickChipActive : styles.pickChip}
                          disabled={busy}
                          title={`use ONLY q${quality} for this slot`}
                          onClick={() => {
                            setPicks(new Map([...picks, [def.ordinal, quality]]));
                            setChoosing(null);
                          }}
                        >
                          q{quality}
                          <small className={styles.pickQty}>{formatQty(qty)}</small>
                        </button>
                      ))}
                    </span>
                  )}
                </Fragment>
              );
            })}
        </div>

        <div className={styles.locationRow}>
          <span className={styles.label}>Stash to</span>
          <LocationPicker
            locations={storageLocations}
            picked={location}
            placeholder="Storage location…"
            disabled={busy}
            onPick={(l) => {
              setLocation(l);
              // picks are per-location stock — a new place starts clean
              setPicks(new Map());
              setChoosing(null);
              if (l !== null) setCount(-1); // resync to the new location's plan below
            }}
          />
        </div>

        <footer className={styles.foot}>
          {error ? (
            <span className={styles.error}>{error}</span>
          ) : (
            <span className={styles.note}>
              materials are deducted from inventory
              {busy && ` — crafting ${done + 1} of ${effectiveCount}…`}
            </span>
          )}
          {error === null && (
            <button
              className={styles.craftBtn}
              disabled={location === null || effectiveCount === 0 || busy}
              onClick={submit}
            >
              {busy ? 'Crafting…' : `Craft ×${effectiveCount}`}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
