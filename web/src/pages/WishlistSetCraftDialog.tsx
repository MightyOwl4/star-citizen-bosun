/**
 * Craft a wishlist set (048): one suit or several (every open piece,
 * up to what each still wants and the fab's six), at one location,
 * UNIFORMLY — each slot filled from ONE exact quality that
 * covers the combined need, the same in every piece — or not at all.
 * The dialog is the validator: per slot it offers the qualities that
 * cover the whole set, or says why none does. craft_set() (00095)
 * re-checks the rule and runs the crafts in one transaction.
 * The per-piece dialog is untouched; blends live there.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useCraftSet } from '@/lib/api/wishlist';
import { formatQty } from '@/lib/quantity';
import type { AllocEntry, StockRow } from '@/lib/wishlistAllocation';
import { bestSetStart, maxSetUnits, uniformSetPlan } from '@/lib/wishlistSet';
import type { LocationRow } from '@/types/crafting';
import styles from './WishlistCraftDialog.module.scss';
import own from './WishlistSetCraftDialog.module.scss';

export interface SetCraftPiece {
  entry: AllocEntry;
  itemUuid: string;
  itemName: string;
}

export function WishlistSetCraftDialog({
  name,
  pieces,
  craftedCount,
  stockByLocation,
  storageLocations,
  recordedBuild,
  onClose,
}: {
  /** the preset name the set was wished under */
  name: string;
  /** the OPEN pieces — the same number of each is crafted */
  pieces: SetCraftPiece[];
  /** pieces of the set already fulfilled (skipped, said so) */
  craftedCount: number;
  stockByLocation: ReadonlyMap<string, StockRow[]>;
  storageLocations: LocationRow[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const craft = useCraftSet();
  // freeze at mount: the craft invalidates holdings and the wishlist,
  // which would replan under the confirmed dialog
  const [frozen] = useState({ pieces, stockByLocation });
  const entries = useMemo(() => frozen.pieces.map((p) => p.entry), [frozen]);
  // opens on the most suits some location crafts as wished
  const [start] = useState(() => bestSetStart(pieces.map((p) => p.entry), stockByLocation));
  const maxUnits = maxSetUnits(entries);
  const [units, setUnits] = useState(start.units);
  const [location, setLocation] = useState<LocationRow | null>(
    () => storageLocations.find((l) => l.uuid === start.location) ?? null,
  );
  // operator picks: slot ordinal → the one quality; reset per location
  const [picks, setPicks] = useState<ReadonlyMap<number, number>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const busy = craft.isPending;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const plan = useMemo(
    () => (location ? uniformSetPlan(entries, frozen.stockByLocation.get(location.uuid) ?? [], picks, units) : null),
    [entries, frozen, location, picks, units],
  );
  const unitLabel = (u: 'scu' | 'count') => (u === 'scu' ? 'SCU' : 'pcs');

  const submit = async () => {
    if (!location || !plan?.crafts) return;
    setError(null);
    try {
      await craft.mutateAsync({
        locationUuid: location.uuid,
        recordedBuild,
        crafts: plan.crafts.map((c) => ({
          itemUuid: frozen.pieces.find((p) => p.entry.id === c.entryId)!.itemUuid,
          quality: c.productQuality,
          slotQualities: c.slots.map((s) => ({
            slotOrdinal: s.ordinal,
            quality: s.quality,
            materialUuid: s.subjectUuid,
          })),
          deductions: c.deductions,
          wishlistEntryId: c.entryId,
        })),
      });
      onClose();
    } catch (e) {
      // whole or not at all: nothing was crafted
      setError(`nothing crafted — ${(e as Error).message}`);
    }
  };

  const why = !location
    ? 'pick where you craft'
    : plan?.structureProblem
      ? plan.structureProblem
      : plan && plan.crafts === null
        ? plan.slots.some((s) => s.pick === null)
          ? 'not uniform here — a slot has no single quality for the whole set'
          : 'the picked qualities do not cover every slot together'
        : null;

  return (
    <div className={styles.overlay} onClick={busy ? undefined : onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <h3 className={styles.title}>Craft the set{name ? ` · ${name}` : ''}</h3>
          <span className={own.units}>
            <button
              className={own.unitBtn}
              title="one suit fewer"
              disabled={busy || units <= 1}
              onClick={() => {
                setUnits(units - 1);
                setPicks(new Map()); // the piles that cover change with the need
              }}
            >
              −
            </button>
            ×{units}
            <button
              className={own.unitBtn}
              title={
                units >= maxUnits
                  ? `${maxUnits} is the most one run crafts — what every open piece still wants, six at most`
                  : 'one suit more'
              }
              disabled={busy || units >= maxUnits}
              onClick={() => {
                setUnits(units + 1);
                setPicks(new Map());
              }}
            >
              +
            </button>
          </span>
          <span className={styles.max}>
            {frozen.pieces.length} pieces, {units} of each
            {craftedCount > 0 && ` · ${craftedCount} already crafted, skipped`}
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
              setPicks(new Map()); // picks are per-location stock
              setError(null);
            }}
          />
        </div>

        <p className={own.rule}>
          Every piece gets the same material at the same single quality in each slot — no
          blending. Mixed stock is for the per-piece craft.
        </p>

        {plan && plan.structureProblem === null && (
          <div className={styles.slotGrid}>
            {plan.slots.map((s, gi) => (
              <Fragment key={s.ordinal}>
                {gi > 0 && <span className={styles.rule} />}
                <span className={styles.slotName}>{s.name}</span>
                <span className={s.pick === null ? styles.slotQDim : styles.slotQ}>
                  {s.pick === null ? '—' : `q${s.pick}`}
                </span>
                <span className={styles.slotQtyNum}>{formatQty(s.need)}</span>
                <span className={styles.slotUnit}>{unitLabel(s.unit)}</span>
                {s.candidates.length > 0 ? (
                  <span className={styles.pickRow}>
                    {s.candidates.map((c) => (
                      <button
                        key={c.quality}
                        className={s.pick === c.quality ? styles.pickChipActive : styles.pickChip}
                        disabled={busy}
                        title={
                          c.meetsWish
                            ? `fill this slot of every piece with q${c.quality}`
                            : `q${c.quality} is outside what the pieces wish for this slot — your call`
                        }
                        onClick={() => setPicks(new Map([...picks, [s.ordinal, c.quality]]))}
                      >
                        q{c.quality}
                        <small className={styles.pickQty}>{formatQty(c.qty)}</small>
                        {!c.meetsWish && <small className={own.offWish}>off wish</small>}
                      </button>
                    ))}
                    {s.pick === null && (
                      <span className={own.hint}>nothing here matches the wish — pick one to go ahead</span>
                    )}
                  </span>
                ) : (
                  <span className={own.short}>
                    no single quality covers {formatQty(s.need)} {unitLabel(s.unit)} here
                    {s.largest && ` — largest pile q${s.largest.quality} × ${formatQty(s.largest.qty)}`}
                  </span>
                )}
              </Fragment>
            ))}
          </div>
        )}

        <ul className={own.pieces}>
          {frozen.pieces.map((p) => {
            const c = plan?.crafts?.find((x) => x.entryId === p.entry.id);
            return (
              <li key={p.entry.id} className={own.piece}>
                <span className={own.pieceName}>{p.itemName}</span>
                <span className={c ? styles.slotQ : styles.slotQDim}>{c ? `q${c.productQuality}` : '—'}</span>
              </li>
            );
          })}
        </ul>

        <footer className={styles.foot}>
          {error ? (
            <span className={styles.error}>{error}</span>
          ) : (
            <span className={styles.note}>{why ?? 'materials are deducted from inventory — all pieces or none'}</span>
          )}
          <button className={styles.craftBtn} disabled={busy || !plan?.crafts} onClick={() => void submit()}>
            {busy
              ? 'Crafting…'
              : units === 1
                ? `Craft ${frozen.pieces.length} pieces`
                : `Craft ${units} × ${frozen.pieces.length} pieces`}
          </button>
        </footer>
      </div>
    </div>
  );
}
