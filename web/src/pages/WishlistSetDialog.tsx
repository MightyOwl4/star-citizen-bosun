/**
 * Wishlist-the-set dialog (2026-09-15): one confirmed step turns a
 * saved preset on one armor piece into wishlist entries for every
 * piece of the set. Each sibling gets its own copy of the preset
 * (values carried 1:1 by ordinal; insert-or-replace by name makes
 * re-runs idempotent) — crafting stays per piece, as the fabricator
 * demands.
 */
import { useEffect, useMemo, useState } from 'react';
import { useAddWishlistEntry, useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { useSavePreset, type CraftPreset, type PresetValue } from '@/lib/api/presets';
import { BODY_SLOTS } from '@/lib/locker';
import type { BlueprintRow, ItemRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './WishlistSetDialog.module.scss';

export interface SetPieceRow {
  bp: BlueprintRow;
  item: ItemRow;
  /** carried preset values; null = slots differ, the preset can't carry */
  values: ReadonlyMap<number, PresetValue> | null;
  /** the piece the preset lives on — used as-is, never cloned */
  isSource: boolean;
}

const PIECE_LABEL = new Map(BODY_SLOTS.map((s) => [s.itemType, s.label]));

export function WishlistSetDialog({
  preset,
  pieces,
  onClose,
}: {
  preset: CraftPreset;
  pieces: SetPieceRow[];
  onClose: () => void;
}) {
  const { data: wishlist } = useWishlist();
  const { data: allPresets } = useAllPresets();
  const savePreset = useSavePreset();
  const addEntry = useAddWishlistEntry();
  // user toggles override the defaults; the defaults stay live so a
  // mid-flow failure re-defaults the already-added pieces to unchecked
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const loading = wishlist === undefined || allPresets === undefined;
  const listed = useMemo(
    // "already wishlisted" = an OPEN wish under a same-named preset —
    // the preset name is the story: the same story needs no second
    // entry, while a fulfilled leftover or a differently-named wish
    // must not block pre-selection
    () => {
      const nameById = new Map((allPresets ?? []).map((p) => [p.id, p.name]));
      return new Set(
        (wishlist?.entries ?? [])
          .filter((e) => e.count - e.crafted_count > 0)
          .filter((e) => e.preset_id !== null && nameById.get(e.preset_id) === preset.name)
          .map((e) => e.blueprint_uuid),
      );
    },
    [wishlist, allPresets, preset.name],
  );
  const checkedOf = (r: SetPieceRow): boolean =>
    r.values !== null && (overrides.get(r.bp.uuid) ?? !listed.has(r.bp.uuid));
  const picked = pieces.filter(checkedOf);

  const confirm = async () => {
    setError(null);
    setBusy(true);
    // one birth certificate for the batch — delete-the-set keys off it
    const setGroup = crypto.randomUUID();
    try {
      for (const r of picked) {
        try {
          const presetId = r.isSource
            ? preset.id
            : await savePreset.mutateAsync({
                itemUuid: r.item.uuid,
                name: preset.name,
                mode: preset.mode,
                values: [...r.values!.entries()],
              });
          await addEntry.mutateAsync({ blueprintUuid: r.bp.uuid, presetId, setGroup });
        } catch (e) {
          setError(`${r.item.name}: ${(e as Error).message} — pieces before it made the list`);
          return;
        }
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Wishlist the whole set</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          Each selected piece gets its own copy of “{preset.name}” and a wishlist entry.
          Crafting stays per piece.
        </p>
        <ul className={styles.list}>
          {pieces.map((r) => {
            const disabled = r.values === null;
            return (
              <li key={r.bp.uuid}>
                <label className={disabled ? styles.rowDisabled : styles.row}>
                  <input
                    type="checkbox"
                    className={styles.check}
                    disabled={disabled || busy}
                    checked={checkedOf(r)}
                    onChange={(e) =>
                      setOverrides((m) => new Map(m).set(r.bp.uuid, e.target.checked))
                    }
                  />
                  <span className={styles.pieceLabel}>
                    {PIECE_LABEL.get(r.item.type ?? '') ?? 'piece'}
                  </span>
                  <span className={styles.pieceName}>{r.item.name}</span>
                  {r.isSource && <span className={styles.note}>this piece</span>}
                  {!loading && listed.has(r.bp.uuid) && (
                    <span className={styles.note}>already wishlisted</span>
                  )}
                  {disabled && (
                    <span className={styles.noteWarn}>slots differ — preset can’t carry</span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          <button
            className={base.submit}
            disabled={busy || loading || picked.length === 0}
            onClick={() => void confirm()}
          >
            {busy
              ? 'Working…'
              : `Wishlist ${picked.length} piece${picked.length === 1 ? '' : 's'}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
