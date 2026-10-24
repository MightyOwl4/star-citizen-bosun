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
import { formatQty, round3 } from '@/lib/quantity';
import {
  allocateWishlist,
  FAB_BATCH_LIMIT,
  maxCraftable,
  planCraftBatch,
  type AllocEntry,
  type StockRow,
} from '@/lib/wishlistAllocation';

/** reserved lines → display tiers, one per quality, best first */
function foldReserved(reserved: readonly { quality: number; qty: number }[]) {
  const perQ = new Map<number, number>();
  for (const r of reserved) perQ.set(r.quality, round3((perQ.get(r.quality) ?? 0) + r.qty));
  return [...perQ.entries()]
    .map(([quality, qty]) => ({ quality, qty }))
    .sort((a, b) => b.quality - a.quality);
}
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
  // open on the best place: the location whose stock crafts the most,
  // so the dialog shows the wishlist's max-achievable straight away
  const [location, setLocation] = useState<LocationRow | null>(() => {
    let best: LocationRow | null = null;
    let bestN = 0;
    for (const [uuid, rows] of stockByLocation) {
      const n = maxCraftable(entry, rows);
      if (n > bestN) {
        const loc = storageLocations.find((l) => l.uuid === uuid);
        if (loc) {
          best = loc;
          bestN = n;
        }
      }
    }
    return best;
  });
  // operator picks (036): slot ordinal → the ONE exact quality that
  // slot may consume ("don't burn the q960"); absent = the calculated
  // mix, today's default. Reset on location change — different stock.
  const [picks, setPicks] = useState<ReadonlyMap<number, number>>(new Map());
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
  // same Σ blend the wishlist chevrons show — and knows whether the
  // mix actually BLENDS, because a pure single-quality "mix" is just
  // that quality's chip wearing a second hat
  const mixBySlot = useMemo(() => {
    if (!location) return new Map<number, { q: number; single: boolean }>();
    const size = Math.min(Math.max(effectiveCount, 1), maxCraftable(frozen.entry, locStock));
    const base = planCraftBatch(frozen.entry, locStock, size);
    const qualityOf = new Map(locStock.map((r) => [r.id, r.quality]));
    const out = new Map<number, { q: number; sources: Set<number | null> }>();
    for (const u of base) {
      for (const s of u.slots) {
        const rec = out.get(s.ordinal) ?? { q: s.quality, sources: new Set<number | null>() };
        for (const t of s.takes) rec.sources.add(qualityOf.get(t.holdingId) ?? null);
        out.set(s.ordinal, rec);
      }
    }
    return new Map(
      [...out].map(([ordinal, r]) => [ordinal, { q: r.q, single: r.sources.size <= 1 }]),
    );
  }, [frozen, location, locStock, effectiveCount]);
  // what the location holds per slot — the chooser's quality chips.
  // A pile too small to fill even ONE unit is never offered as an
  // exact pick (crumbs are what the mix is for); it would only zero
  // the plan and falsely blank the other slots.
  const availBySlot = useMemo(() => {
    const by = new Map<number, { quality: number; qty: number }[]>();
    for (const def of frozen.entry.slots) {
      const perQ = new Map<number, number>();
      for (const r of locStock) {
        if (r.subjectUuid !== def.subjectUuid || r.quality === null) continue;
        perQ.set(r.quality, round3((perQ.get(r.quality) ?? 0) + r.quantity));
      }
      by.set(
        def.ordinal,
        [...perQ.entries()]
          .map(([quality, qty]) => ({ quality, qty }))
          .filter(({ qty }) => qty + 1e-9 >= def.qtyPerUnit)
          .sort((a, b) => b.quality - a.quality),
      );
    }
    return by;
  }, [frozen, locStock]);
  // when the all-or-nothing batch plan comes back empty, diagnose
  // per slot at ×1 so the other rows keep their honest numbers
  // instead of a blanket "nothing usable here"
  const diag = useMemo(() => {
    if (!location || plan.length > 0) return null;
    const [a] = allocateWishlist([{ ...frozen.entry, count: 1 }], locStock, picks);
    return new Map(a.slots.map((s) => [s.ordinal, s]));
  }, [frozen, location, locStock, picks, plan.length]);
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
          tier.qty = round3(tier.qty + take);
          tier.units += 1;
        } else {
          rec.tiers.push({ quality: s.quality, qty: round3(take), units: 1 });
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

        <div className={styles.locationRow}>
          <span className={styles.label}>Location</span>
          <LocationPicker
            locations={storageLocations}
            picked={location}
            placeholder="Storage location…"
            disabled={busy}
            onPick={(l) => {
              setLocation(l);
              // picks are per-location stock — a new place starts clean
              setPicks(new Map());
              if (l !== null) setCount(-1); // resync to the new location's plan below
            }}
          />
        </div>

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
              // the mix chip earns its place only when the mix BLENDS;
              // a choice exists with 2+ pickable qualities or a real mix
              const mix = mixBySlot.get(def.ordinal);
              const showMix = mix !== undefined && !mix.single;
              const choosable = avail.length >= 2 || showMix;
              return (
                <Fragment key={def.ordinal}>
                  {gi > 0 && <span className={styles.rule} />}
                  {ing ? (
                    ing.tiers.map((t, i) => (
                      <Fragment key={t.quality}>
                        {i > 0 && <span className={styles.rule} />}
                        <span className={styles.slotName}>{i === 0 ? ing.name : ''}</span>
                        <span className={styles.slotQ}>q{t.quality}</span>
                        <span className={styles.slotQtyNum}>{formatQty(t.qty)}</span>
                        <span className={styles.slotUnit}>
                          {ing.unit === 'scu' ? 'SCU' : 'pcs'}
                        </span>
                      </Fragment>
                    ))
                  ) : (
                    // the batch plan is all-or-nothing; when it comes
                    // back empty, show this slot's ×1 diagnosis — its
                    // real reservable tiers, dimmed, plus what's short
                    (() => {
                      const d = diag?.get(def.ordinal);
                      const tiers = d ? foldReserved(d.reserved) : [];
                      const short = d !== undefined && d.missing > 0;
                      return (
                        <>
                          {tiers.map((t, i) => (
                            <Fragment key={t.quality}>
                              {i > 0 && <span className={styles.rule} />}
                              <span className={styles.slotName}>{i === 0 ? def.name : ''}</span>
                              <span className={styles.slotQDim}>q{t.quality}</span>
                              <span className={styles.slotQtyDim}>{formatQty(t.qty)}</span>
                              <span className={styles.slotUnit}>
                                {def.unit === 'scu' ? 'SCU' : 'pcs'}
                              </span>
                            </Fragment>
                          ))}
                          {(tiers.length === 0 || short) && (
                            <>
                              {tiers.length > 0 && <span className={styles.rule} />}
                              <span className={styles.slotName}>
                                {tiers.length === 0 ? def.name : ''}
                              </span>
                              <span className={styles.slotQDim}>
                                {tiers.length === 0 && pick !== undefined ? `q${pick}` : '—'}
                              </span>
                              <span className={styles.shortNote}>
                                {location === null || !short
                                  ? ''
                                  : pick !== undefined
                                    ? 'not enough at this quality here'
                                    : `short ${formatQty(d.missing)} ${def.unit === 'scu' ? 'SCU' : 'pcs'}`}
                              </span>
                              <span className={styles.slotUnit} />
                            </>
                          )}
                        </>
                      );
                    })()
                  )}
                  {choosable && (
                    <span className={styles.pickRow}>
                      {showMix && (
                        <button
                          className={pick === undefined ? styles.pickChipActive : styles.pickChip}
                          disabled={busy}
                          title="the calculated best mix — the wishlist's Σ blend"
                          onClick={() =>
                            setPicks(new Map([...picks].filter(([o]) => o !== def.ordinal)))
                          }
                        >
                          mix Σq{mix.q}
                        </button>
                      )}
                      {avail.map(({ quality, qty }) => {
                        // with no pick set, a pure single-quality mix
                        // means its quality chip is the effective choice
                        const active =
                          pick === quality ||
                          (pick === undefined && mix?.single === true && mix.q === quality);
                        return (
                          <button
                            key={quality}
                            className={active ? styles.pickChipActive : styles.pickChip}
                            disabled={busy}
                            title={`use ONLY q${quality} for this slot — click again to release`}
                            onClick={() =>
                              // clicking the selected chip releases the pick
                              setPicks(
                                pick === quality
                                  ? new Map([...picks].filter(([o]) => o !== def.ordinal))
                                  : new Map([...picks, [def.ordinal, quality]]),
                              )
                            }
                          >
                            q{quality}
                            <small className={styles.pickQty}>{formatQty(qty)}</small>
                          </button>
                        );
                      })}
                    </span>
                  )}
                </Fragment>
              );
            })}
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
