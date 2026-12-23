/**
 * The patch-roll wizard (016, tightened 2026-08-13; any-version
 * 2026-10-12). An SC version bump — point releases included — may
 * wipe part of the player's possessions and consolidate the rest at
 * the chosen home location; this dialog mirrors that in one confirmed
 * transaction (roll_patch). The target version is NOT a choice — the
 * roll always moves the profile to the LIVE version the feed
 * reported; entry points are the patch banner and Settings › Patch
 * day. Every group is a checkbox because wipes vary by patch (4.10
 * took the ore, 4.10.2 left it but ate crafted guns) — Bosun records
 * what actually happened. "Leave as is" adopts the version without
 * touching a single row, for patches that changed nothing.
 */
import { useEffect, useMemo, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useGameVersion } from '@/app/gameVersion';
import { useSettings } from '@/app/settings';
import { useItems, useLocations } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { useFleet } from '@/lib/api/fleet';
import { useLockerKits, wornKitOf } from '@/lib/api/locker';
import { useTransits } from '@/lib/api/logistics';
import { useRollPatch, type RollPatchReceipt } from '@/lib/api/patch';
import { planPatchRoll } from '@/lib/patchRoll';
import { storageLocationsOf } from '@/lib/locationPicker';
import { residencesOf } from '@/lib/residences';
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
  const { data: fleet = [] } = useFleet();
  const { data: lockerKits = [] } = useLockerKits();
  const { setPref } = useSettings();
  const roll = useRollPatch();

  const [home, setHome] = useState<LocationRow | null>(null);
  // unchecked by default since 4.10.2 proved point patches can spare
  // the ore — the operator ticks what the patch actually took
  const [deleteMaterials, setDeleteMaterials] = useState(false);
  const [deleteGems, setDeleteGems] = useState(false);
  const [resetWishlist, setResetWishlist] = useState(false);
  const [partsStayAboard, setPartsStayAboard] = useState(true);
  // exclusive with the reset: archiving closes the race, resetting restarts it
  const [archiveFulfilled, setArchiveFulfilled] = useState(true);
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

  // the game frames the choice: only primary residences are offered
  const residences = useMemo(
    () => residencesOf(storageLocationsOf(locations)),
    [locations],
  );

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
  // kept places: every hull, and the worn kit (a worn unit lives there)
  const aboardIds = useMemo(() => {
    const ids = new Set(fleet.map((s) => s.id));
    const worn = wornKitOf(lockerKits)?.id;
    if (worn) ids.add(worn);
    return ids;
  }, [fleet, lockerKits]);
  const plan = useMemo(
    () =>
      home
        ? planPatchRoll(holdings, gemUuids, home.uuid, {
            deleteMaterials, deleteGems, partsStayAboard, aboardIds,
          })
        : null,
    [holdings, gemUuids, home, deleteMaterials, deleteGems, partsStayAboard, aboardIds],
  );
  const aboardCount = useMemo(
    () => holdings.filter((h) => h.location_uuid !== null && aboardIds.has(h.location_uuid)).length,
    [holdings, aboardIds],
  );
  const activeTransits = transits.filter((t) => t.status === 'in_transit').length;

  // the opt-out: the profile adopts the version, no row is touched —
  // for patches that left this player's possessions alone
  const leaveAsIs = () => {
    setPref('currentPatch', toPatch);
    onClose();
  };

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
        partsStayAboard,
        archiveFulfilled: archiveFulfilled && !resetWishlist,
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
              {receipt.aboard_kept > 0 && <li>{receipt.aboard_kept} parts left aboard their ships</li>}
              {receipt.unequipped > 0 && (
                <li>{receipt.unequipped} ports reverted to stock — the parts moved home</li>
              )}
              {(receipt.kits_moved ?? 0) > 0 && (
                <li>
                  {receipt.kits_moved} stowed {receipt.kits_moved === 1 ? 'kit' : 'kits'} moved to{' '}
                  {home?.name} with {receipt.kits_moved === 1 ? 'its' : 'their'} gear
                </li>
              )}
              {receipt.gear_unlinked > 0 && (
                <li>{receipt.gear_unlinked} locker links released — the gear moved home</li>
              )}
              {receipt.wishlist_reset > 0 && (
                <li>{receipt.wishlist_reset} wishlist entries reopened</li>
              )}
              {receipt.archived > 0 && <li>{receipt.archived} fulfilled wishes archived to the craft log</li>}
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
              A patch may wipe part of your possessions and consolidates every
              survivor at your chosen home location. Every step below is optional —
              nothing changes until you confirm.
            </p>

            <div className={styles.row}>
              <span className={styles.label}>Patch</span>
              {fromPatch !== toPatch ? (
                <>
                  <span className={styles.mono}>{fromPatch}</span>
                  <span className={styles.arrow}>→</span>
                  <span className={styles.mono}>{toPatch}</span>
                </>
              ) : (
                <span className={styles.mono}>{toPatch}</span>
              )}
            </div>

            <div className={styles.row}>
              <span className={styles.label}>Home location</span>
              <LocationPicker
                locations={residences}
                picked={home}
                onPick={setHome}
                placeholder="Your primary residence…"
                disabled={busy}
              />
            </div>

            <fieldset className={styles.checklist} disabled={busy}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={deleteMaterials}
                  onChange={(e) => setDeleteMaterials(e.target.checked)}
                />
                materials are lost{' '}
                <span className={styles.meta}>
                  ores and refined — 4.10 took them, 4.10.2 didn&apos;t; tick if yours vanished
                </span>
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
              {aboardCount > 0 && (
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={partsStayAboard}
                    onChange={(e) => setPartsStayAboard(e.target.checked)}
                  />
                  parts aboard ships and worn gear stay put{' '}
                  <span className={styles.meta}>
                    {aboardCount} equipped or worn — 4.10 kept them on the hull and on the
                    body; untick if yours turned up in the home inventory (ports revert to
                    stock, locker links release)
                  </span>
                </label>
              )}
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={archiveFulfilled && !resetWishlist}
                  disabled={resetWishlist}
                  onChange={(e) => setArchiveFulfilled(e.target.checked)}
                />
                archive fulfilled wishes{' '}
                <span className={styles.meta}>they leave the wishlist; their crafts stay in the log</span>
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={resetWishlist}
                  onChange={(e) => setResetWishlist(e.target.checked)}
                />
                reset wishlist craft progress{' '}
                <span className={styles.meta}>the race restarts; plans stay — only if crafted gear was wiped</span>
              </label>
            </fieldset>

            {plan && (
              <p className={styles.preview}>
                this roll: {plan.deletedMaterials + plan.deletedGems} deleted ·{' '}
                {plan.moved} move to {home!.name}
                {plan.merged > 0 && ` · ${plan.merged} merge`}
                {plan.staying > 0 && ` · ${plan.staying} already there`}
                {plan.aboardKept > 0 && ` · ${plan.aboardKept} stay aboard or worn`}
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
              {fromPatch !== toPatch && (
                <button className={styles.leaveBtn} disabled={busy} onClick={leaveAsIs}>
                  Leave as is
                </button>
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
