/**
 * Craft a wishlist set (048): one suit or several, picked beside the craft button (every open piece,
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
import { useCreateStashSet, useStashSets } from '@/lib/api/stashSets';
import { adoptCraftedSet, suggestSetName } from '@/lib/stashSets';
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
  // 051: the suit leaves a Stash set behind
  const { data: stashSets } = useStashSets();
  const createSet = useCreateStashSet();
  // freeze at mount: the craft invalidates holdings and the wishlist,
  // which would replan under the confirmed dialog
  const [frozen] = useState({ pieces, stockByLocation });
  const entries = useMemo(() => frozen.pieces.map((p) => p.entry), [frozen]);
  // opens on the most suits a run may craft, at the place that covers most of them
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
      const crafts = plan.crafts.map((c) => ({
        itemUuid: frozen.pieces.find((p) => p.entry.id === c.entryId)!.itemUuid,
        quality: c.productQuality,
        slotQualities: c.slots.map((s) => ({
          slotOrdinal: s.ordinal,
          quality: s.quality,
          materialUuid: s.subjectUuid,
        })),
        deductions: c.deductions,
        wishlistEntryId: c.entryId,
      }));
      await craft.mutateAsync({ locationUuid: location.uuid, recordedBuild, crafts });
      // 051: the crafted lines become a Stash set, unless they are one
      // already (the same suit again) or another set lists one of them.
      // The craft never depends on it: a set can be made by hand.
      // named after what the pieces' names share (the preset name is a
      // quality label, not a suit)
      const adopt = stashSets
        ? adoptCraftedSet(stashSets, crafts, suggestSetName(frozen.pieces.map((p) => p.itemName)))
        : null;
      if (adopt) {
        try {
          await createSet.mutateAsync(adopt);
        } catch {
          // the suit is crafted either way
        }
      }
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
          <label
            className={own.suits}
            title={
              maxUnits === 1
                ? 'one suit is the most this run crafts — what every open piece still wants'
                : `up to ${maxUnits} in one run — what every open piece still wants, six at most`
            }
          >
            Suits
            <select
              className={own.suitSelect}
              aria-label="suits to craft"
              value={units}
              disabled={busy || maxUnits === 1}
              onChange={(e) => {
                setUnits(Number(e.target.value));
                setPicks(new Map()); // the piles that cover change with the need
              }}
            >
              {Array.from({ length: maxUnits }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button className={styles.craftBtn} disabled={busy || !plan?.crafts} onClick={() => void submit()}>
            {busy ? 'Crafting…' : 'Craft'}
          </button>
        </footer>
      </div>
    </div>
  );
}
