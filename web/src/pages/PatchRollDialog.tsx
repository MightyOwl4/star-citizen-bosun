/**
 * The patch-roll wizard (016, tightened 2026-08-13). A minor SC
 * version wipes part of the player's possessions and consolidates the
 * rest at the chosen home location; this dialog mirrors that in one
 * confirmed transaction (roll_patch). The target patch is NOT a
 * choice — the roll always moves the profile to the LIVE version the
 * feed reported; the only entry point is the patch banner. Defaults
 * follow game reality — materials lost, gems and items survive — but
 * every group is a checkbox, because the game's edges are buggy and
 * Bosun records what actually happened.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useGameVersion } from '@/app/gameVersion';
import { useSettings } from '@/app/settings';
import { useItems, useLocations } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { useTransits } from '@/lib/api/logistics';
import { useRollPatch, type RollPatchReceipt } from '@/lib/api/patch';
import { planPatchRoll } from '@/lib/patchRoll';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import type { LocationRow } from '@/types/crafting';
import styles from './PatchRollDialog.module.scss';

export function PatchRollDialog({
  fromPatch,
  toPatch,
  onClose,
}: {
  /** the patch the profile tracks today */
  fromPatch: string;
  /** the LIVE version the feed reported — the roll's fixed target */
  toPatch: string;
  onClose: () => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [] } = useHoldings();
  const { data: transits = [] } = useTransits();
  const { setPref } = useSettings();
  const roll = useRollPatch();

  const [locationQuery, setLocationQuery] = useState('');
  const [home, setHome] = useState<LocationRow | null>(null);
  const [deleteMaterials, setDeleteMaterials] = useState(true);
  const [deleteGems, setDeleteGems] = useState(false);
  const [resetWishlist, setResetWishlist] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<RollPatchReceipt | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const storageLocations = useMemo(
    () => locations.filter((l) => l.has_storage && !l.name.includes('PLACEHOLDER')),
    [locations],
  );
  const locationHits = home
    ? []
    : fuzzyFilter(locationQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE);

  // gems: item records pointing at a commodity — stock exists under
  // BOTH uuids (material rows via bulk-add, item rows via loot/craft)
  const gems = useMemo(() => {
    const gemItems = items.filter((i) => i.commodity_uuid);
    return {
      itemUuids: gemItems.map((i) => i.uuid),
      materialUuids: [...new Set(gemItems.map((i) => i.commodity_uuid!))],
    };
  }, [items]);
  const gemUuids = useMemo(
    () => new Set([...gems.itemUuids, ...gems.materialUuids]),
    [gems],
  );
  const plan = useMemo(
    () =>
      home
        ? planPatchRoll(holdings, gemUuids, home.uuid, { deleteMaterials, deleteGems })
        : null,
    [holdings, gemUuids, home, deleteMaterials, deleteGems],
  );
  const activeTransits = transits.filter((t) => t.status === 'in_transit').length;

  const submit = async () => {
    if (!home) return;
    setBusy(true);
    setError(null);
    try {
      const result = await roll.mutateAsync({
        homeLocationUuid: home.uuid,
        deleteMaterials,
        deleteGems,
        gemItemUuids: gems.itemUuids,
        gemMaterialUuids: gems.materialUuids,
        resetWishlist,
      });
      // the profile now tracks the rolled patch — the banner retires
      setPref('currentPatch', toPatch);
      setReceipt(result);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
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
          <h3 className={styles.title}>Roll the patch</h3>
          <button className={styles.close} title="close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </header>

        {receipt ? (
          <>
            <p className={styles.note}>
              Rolled to <span className={styles.mono}>{toPatch}</span>. The ledger now
              matches the game:
            </p>
            <ul className={styles.receipt}>
              <li>{receipt.deleted_materials} material holdings deleted</li>
              {receipt.deleted_gems > 0 && <li>{receipt.deleted_gems} gem holdings deleted</li>}
              <li>
                {receipt.moved} holdings moved to {home?.name}
                {receipt.merged > 0 && `, ${receipt.merged} merged into them`}
              </li>
              {receipt.wishlist_reset > 0 && (
                <li>{receipt.wishlist_reset} wishlist entries reopened</li>
              )}
            </ul>
            {deleteGems === false && (
              <p className={styles.hint}>
                Gems kept their recorded qualities — spot-check them in game, re-rolls
                happen.
              </p>
            )}
            <footer className={styles.foot}>
              <button className={styles.primaryBtn} onClick={onClose}>
                Done
              </button>
            </footer>
          </>
        ) : (
          <>
            <p className={styles.note}>
              A minor SC version wipes consumables and ores and consolidates every
              survivor at your chosen home location. Nothing changes until you confirm.
            </p>

            <div className={styles.row}>
              <span className={styles.label}>Patch</span>
              <span className={styles.mono}>{fromPatch}</span>
              <span className={styles.arrow}>→</span>
              <span className={styles.mono}>{toPatch}</span>
            </div>

            <div className={styles.row}>
              <span className={styles.label}>Home location</span>
              {home ? (
                <button
                  className={styles.picked}
                  disabled={busy}
                  onClick={() => {
                    setHome(null);
                    setLocationQuery('');
                  }}
                >
                  {home.name} ✕
                </button>
              ) : (
                <Autocomplete
                  placeholder="Your primary residence (major city)…"
                  query={locationQuery}
                  onQuery={setLocationQuery}
                  hits={locationHits}
                  keyOf={(l) => l.uuid}
                  onPick={(l) => setHome(l)}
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

            <fieldset className={styles.checklist} disabled={busy}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={deleteMaterials}
                  onChange={(e) => setDeleteMaterials(e.target.checked)}
                />
                materials are lost{' '}
                <span className={styles.meta}>ores and refined — the patch takes them</span>
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={deleteGems}
                  onChange={(e) => setDeleteGems(e.target.checked)}
                />
                gems too{' '}
                <span className={styles.meta}>
                  they normally survive — but re-rolls and losses happen
                </span>
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked disabled />
                items survive and move home{' '}
                <span className={styles.meta}>crafted &amp; shop items, per LTP</span>
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={resetWishlist}
                  onChange={(e) => setResetWishlist(e.target.checked)}
                />
                reset wishlist craft progress{' '}
                <span className={styles.meta}>the race restarts; plans stay</span>
              </label>
            </fieldset>

            {plan && (
              <p className={styles.preview}>
                this roll: {plan.deletedMaterials + plan.deletedGems} deleted ·{' '}
                {plan.moved} move to {home!.name}
                {plan.merged > 0 && ` · ${plan.merged} merge`}
                {plan.staying > 0 && ` · ${plan.staying} already there`}
              </p>
            )}
            {activeTransits > 0 && (
              <p className={styles.warn}>
                {activeTransits} transit{activeTransits > 1 ? 's' : ''} in progress —
                the roll doesn&apos;t touch them; resolve them in Logistics.
              </p>
            )}

            <footer className={styles.foot}>
              {error ? (
                <span className={styles.error}>{error}</span>
              ) : (
                <span className={styles.note}>
                  every change lands in the holdings audit log
                </span>
              )}
              <button
                className={styles.primaryBtn}
                disabled={!home || busy}
                onClick={submit}
              >
                {busy ? 'Rolling…' : `Roll to ${toPatch}`}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
