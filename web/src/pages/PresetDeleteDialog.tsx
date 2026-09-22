/**
 * Preset deletion with consent (00060): a preset that is the live
 * target of open wishes cannot just vanish — that silently retargets
 * the wish (the Defiance-core q962 → T3 corruption). The DB trigger
 * refuses such deletes; this dialog spells out the blast radius and,
 * on confirm, deletes the wishes first, then the preset. Wishes born
 * from the set fan-out offer taking the whole set down in one go.
 */
import { useEffect, useMemo, useState } from 'react';
import { useRemoveWishlistEntry, useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { useDeletePreset, type CraftPreset } from '@/lib/api/presets';
import type { BlueprintRow, ItemRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './PresetDeleteDialog.module.scss';

export function PresetDeleteDialog({
  preset,
  blueprints,
  itemsByUuid,
  onDeleted,
  onClose,
}: {
  preset: CraftPreset;
  blueprints: BlueprintRow[];
  itemsByUuid: Map<string, ItemRow>;
  /** the preset is gone — the page unlinks it from the configurator */
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { data: wishlist } = useWishlist();
  const { data: allPresets } = useAllPresets();
  const removeEntry = useRemoveWishlistEntry();
  const deletePreset = useDeletePreset();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // useWishlist already excludes archived rows; open = still uncrafted
  const open = useMemo(
    () => (wishlist?.entries ?? []).filter((e) => e.crafted_count < e.count),
    [wishlist],
  );
  const refs = useMemo(() => open.filter((e) => e.preset_id === preset.id), [open, preset.id]);
  const groups = useMemo(
    () => new Set(refs.map((e) => e.set_group).filter((g): g is string => g !== null)),
    [refs],
  );
  const setEntries = useMemo(
    () => open.filter((e) => e.set_group !== null && groups.has(e.set_group)),
    [open, groups],
  );
  // set presets deletable together: every open wish of theirs is in
  // the set — anything shared with an outside wish stays (the trigger
  // would refuse it anyway)
  const setPresets = useMemo(() => {
    const inSet = new Set(setEntries.map((e) => e.id));
    const ids = new Set(setEntries.map((e) => e.preset_id).filter((p): p is number => p !== null));
    return (allPresets ?? []).filter(
      (p) =>
        ids.has(p.id) &&
        open.filter((e) => e.preset_id === p.id).every((e) => inSet.has(e.id)),
    );
  }, [setEntries, allPresets, open]);

  const nameOf = (blueprintUuid: string): string => {
    const bp = blueprints.find((b) => b.uuid === blueprintUuid);
    return (bp && itemsByUuid.get(bp.output_item_uuid)?.name) ?? '(unknown item)';
  };
  const loading = wishlist === undefined || allPresets === undefined;

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      onDeleted();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const deleteOne = () =>
    run(async () => {
      for (const e of refs) await removeEntry.mutateAsync(e.id);
      await deletePreset.mutateAsync({ itemUuid: preset.item_uuid, presetId: preset.id });
    });
  const deleteSet = () =>
    run(async () => {
      for (const e of setEntries) await removeEntry.mutateAsync(e.id);
      for (const p of setPresets) {
        await deletePreset.mutateAsync({ itemUuid: p.item_uuid, presetId: p.id });
      }
    });

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Delete “{preset.name}”?</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          {refs.length === 0
            ? 'No open wishes target this preset.'
            : `This preset is the live target of ${refs.length} open wish${
                refs.length === 1 ? '' : 'es'
              } — deleting it would silently change what gets crafted, so the wish${
                refs.length === 1 ? ' goes' : 'es go'
              } with it:`}
        </p>
        <ul className={styles.list}>
          {refs.map((e) => (
            <li key={e.id} className={styles.row}>
              <span className={styles.wishName}>{nameOf(e.blueprint_uuid)}</span>
              {e.crafted_count > 0 && (
                <span className={styles.note}>
                  {e.crafted_count}/{e.count} crafted
                </span>
              )}
              {e.set_group !== null && <span className={styles.note}>part of a set</span>}
            </li>
          ))}
        </ul>
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          <button className={styles.dangerBtn} disabled={busy || loading} onClick={() => void deleteOne()}>
            {busy
              ? 'Working…'
              : refs.length === 0
                ? 'Delete preset'
                : `Delete preset + ${refs.length} wish${refs.length === 1 ? '' : 'es'}`}
          </button>
          {groups.size > 0 && (
            <button
              className={styles.dangerBtn}
              disabled={busy || loading}
              title="every wish added together with these, and their presets"
              onClick={() => void deleteSet()}
            >
              {`Delete the whole set — ${setEntries.length} wishes, ${setPresets.length} presets`}
            </button>
          )}
          <button className={styles.keepBtn} disabled={busy} onClick={onClose}>
            Keep
          </button>
        </footer>
      </div>
    </div>
  );
}
