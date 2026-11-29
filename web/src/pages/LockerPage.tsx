/**
 * Locker (035): the Fleet twin for the character. Left — the WORN
 * loadout: six body slots, each worn piece opening its manageable
 * mounts, a stowed gun its rails. Right — named kits stored at
 * locations: equip one whole, stow what you wear into an empty one.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItemPortsFor, useItems, useLocations, useVehicles } from '@/lib/api/crafting';
import { useFleet, useFleetLoadouts } from '@/lib/api/fleet';
import { useHoldings } from '@/lib/api/materials';
import {
  useCreateKit,
  useDeleteKit,
  useEquipGearSlot,
  useEquipKit,
  useLockerKits,
  useLockerSlots,
  useRenameKit,
  useStowWorn,
  useUnequipGearSlot,
  wornKitOf,
  type LockerKitRow,
} from '@/lib/api/locker';
import { loadoutLinkBroken } from '@/lib/invariants';
import { childViews, linksByHolding, type SlotView } from '@/lib/loadout';
import { lockerView, portHolderUuids } from '@/lib/locker';
import { buildPlaceNames } from '@/lib/locationNames';
import { storageLocationsOf } from '@/lib/locationPicker';
import { reportInvariant } from '@/lib/report';
import { tradableItems } from '@/lib/stash';
import { ComponentIcon } from '@/components/ComponentIcon/ComponentIcon';
import { Loading } from '@/components/Loading/Loading';
import { EquipDialog } from './EquipDialog';
import { StowKitDialog } from './StowKitDialog';
import { UnequipDialog } from './UnequipDialog';
import styles from './LockerPage.module.scss';

/**
 * One attachment point as a game-style tile (the mobiGlas gun panel
 * borrow, 2026-09-07): the slot name inside while empty, the item's
 * shot once something is mounted; click to change, ✕ to unequip.
 */
function RailTile({
  view,
  onEquip,
  onUnequip,
}: {
  view: SlotView;
  onEquip: () => void;
  onUnequip: () => void;
}) {
  const { slot, equipped } = view;
  const item = equipped?.item ?? null;
  return (
    <span className={styles.railTile}>
      <button
        className={styles.railBody}
        title={equipped ? `${slot.name} — ${equipped.name}` : `${slot.name} — empty, click to mount`}
        onClick={onEquip}
      >
        {equipped ? (
          <>
            {item?.image_url && (
              <img className={styles.railPhoto} src={item.image_url} alt="" loading="lazy" />
            )}
            <span className={styles.railName}>{equipped.name}</span>
          </>
        ) : (
          <span className={styles.railLabel}>{slot.name}</span>
        )}
      </button>
      {equipped && (
        <button className={styles.railClear} title={`unequip ${equipped.name}`} onClick={onUnequip}>
          ✕
        </button>
      )}
    </span>
  );
}

/**
 * An armor piece as a card (2026-09-08): armor lines up in a row so
 * the wiki shots get real estate — big cover photo, slot label, the
 * piece's name and source, actions at the foot.
 */
function ArmorCard({
  view,
  blocked,
  onEquip,
  onUnequip,
}: {
  view: SlotView;
  blocked: string | null;
  onEquip: () => void;
  onUnequip: () => void;
}) {
  const { slot, equipped } = view;
  const item = equipped?.item ?? null;
  return (
    <div className={styles.armorCard}>
      <span className={styles.armorPhoto}>
        {item?.image_url ? (
          <img className={styles.photo} src={item.image_url} alt="" loading="lazy" />
        ) : (
          <ComponentIcon kind={slot.kind} size={30} className={styles.photoIcon} />
        )}
      </span>
      <span className={styles.gearSlotLabel}>{slot.name}</span>
      {equipped ? (
        <span className={styles.gearName}>
          <span className={styles.gearItemName} title={equipped.name}>
            {equipped.name}
          </span>
          {equipped.quality !== null && <span className={styles.gearQ}>q{equipped.quality}</span>}
          <span
            className={equipped.source === 'stash' ? styles.srcStash : styles.srcLoose}
            title={
              equipped.source === 'stash'
                ? 'a unit from your stash is worn and linked'
                : 'a loose pick — nothing tracked'
            }
          >
            {equipped.source}
          </span>
        </span>
      ) : (
        <span className={styles.gearEmpty}>empty</span>
      )}
      <span className={styles.armorActions}>
        <button className={styles.ghostBtn} onClick={onEquip}>
          Change…
        </button>
        {equipped && (
          <button
            className={styles.ghostBtn}
            disabled={blocked !== null}
            title={blocked ?? undefined}
            onClick={onUnequip}
          >
            Unequip
          </button>
        )}
      </span>
    </div>
  );
}

/**
 * One gear point, photo-led (prototype 2026-09-07): the wiki's item
 * shot when there is one, the kind glyph otherwise; the loadout-named
 * slot label, the equipped name with quality and source, actions.
 */
function GearRow({
  view,
  label,
  blocked,
  onEquip,
  onUnequip,
  children,
}: {
  view: SlotView;
  /** loadout name ("Weapon 1") overriding the slot's plumbing name */
  label?: string;
  blocked: string | null;
  onEquip: () => void;
  onUnequip: () => void;
  /** the rail-tile strip, rendered inside the card under the name */
  children?: ReactNode;
}) {
  const { slot, equipped } = view;
  const item = equipped?.item ?? null;
  return (
    <div className={styles.gearRow}>
      {/* the slot's folder-tab label, top-right corner */}
      <span className={styles.slotTab}>{label ?? slot.name}</span>
      <span className={styles.photoBox}>
        {item?.image_url ? (
          <img className={styles.photo} src={item.image_url} alt="" loading="lazy" />
        ) : (
          <ComponentIcon kind={slot.kind} size={26} className={styles.photoIcon} />
        )}
      </span>
      <span className={styles.gearMain}>
        {equipped ? (
          <span className={styles.gearName}>
            <span className={styles.gearItemName}>{equipped.name}</span>
            {equipped.quality !== null && (
              <span className={styles.gearQ}>q{equipped.quality}</span>
            )}
            <span
              className={equipped.source === 'stash' ? styles.srcStash : styles.srcLoose}
              title={
                equipped.source === 'stash'
                  ? 'a unit from your stash is worn and linked'
                  : 'a loose pick — nothing tracked'
              }
            >
              {equipped.source}
            </span>
          </span>
        ) : (
          <span className={styles.gearEmpty}>empty</span>
        )}
        {children}
      </span>
      <span className={styles.gearActions}>
        <button className={styles.ghostBtn} onClick={onEquip}>
          Change…
        </button>
        {equipped && (
          <button
            className={styles.ghostBtn}
            disabled={blocked !== null}
            title={blocked ?? undefined}
            onClick={onUnequip}
          >
            Unequip
          </button>
        )}
      </span>
    </div>
  );
}

export function LockerPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [], isPending: itemsPending } = useItems(versionId);
  const { data: locations = [], isPending: locsPending } = useLocations(versionId);
  const { data: vehicles = [] } = useVehicles(versionId);
  const { data: fleet = [] } = useFleet();
  const {
    data: holdings = [], isPending: holdingsPending, isFetching: holdingsFetching,
  } = useHoldings();
  const { data: kits = [], isPending: kitsPending } = useLockerKits();
  const {
    data: lockerSlots = [], isPending: slotsPending, isFetching: slotsFetching,
  } = useLockerSlots();
  const { data: allLoadouts = [] } = useFleetLoadouts();

  const wornKit = wornKitOf(kits);
  const wornRows = useMemo(
    () => lockerSlots.filter((s) => s.kit_id === wornKit?.id),
    [lockerSlots, wornKit?.id],
  );
  const holderUuids = useMemo(() => portHolderUuids(wornRows), [wornRows]);
  const { data: itemPorts = [] } = useItemPortsFor(versionId, holderUuids);

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const itemPortsByItem = useMemo(() => {
    const by = new Map<string, typeof itemPorts>();
    for (const p of itemPorts) by.set(p.item_uuid, [...(by.get(p.item_uuid) ?? []), p]);
    return by;
  }, [itemPorts]);
  const views = useMemo(
    () => lockerView(wornRows, itemsByUuid, itemPortsByItem),
    [wornRows, itemsByUuid, itemPortsByItem],
  );
  const gearLibrary = useMemo(() => tradableItems(items), [items]);
  const storageLocations = useMemo(() => storageLocationsOf(locations), [locations]);
  const placeNames = useMemo(() => {
    const names = buildPlaceNames(
      locations, fleet, new Map(vehicles.map((v) => [v.uuid, v])), wornKit?.id,
    );
    return new Map([...names].map(([k, v]) => [k, v.kind === 'ship' ? `aboard ${v.name}` : v.name]));
  }, [locations, fleet, vehicles, wornKit?.id]);
  const links = useMemo(
    () => linksByHolding([...allLoadouts, ...lockerSlots]),
    [allLoadouts, lockerSlots],
  );

  const equip = useEquipGearSlot();
  const unequip = useUnequipGearSlot();
  const createKit = useCreateKit();
  const stowWorn = useStowWorn();
  const equipKit = useEquipKit();
  const renameKit = useRenameKit();
  const deleteKit = useDeleteKit();

  const [equipSlot, setEquipSlot] = useState<SlotView | null>(null);
  const [unequipSlot, setUnequipSlot] = useState<SlotView | null>(null);
  const [stowing, setStowing] = useState(false);
  // the worn outfit takes a name in place — no stowing required
  const [wornNaming, setWornNaming] = useState(false);
  const [wornNameText, setWornNameText] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPending = itemsPending || locsPending || holdingsPending || kitsPending || slotsPending;

  // a worn row must link a unit that actually sits at worn (028) —
  // judged between refetches only: wearing a unit re-keys it (00050)
  // and the slots come back before the holdings do
  useEffect(() => {
    if (isPending || holdingsFetching || slotsFetching || !wornKit) return;
    const byId = new Map(holdings.map((h) => [h.id, h]));
    for (const r of wornRows) {
      const breach = loadoutLinkBroken({
        shipId: wornKit.id,
        slotKey: r.slot_key,
        holdingId: r.holding_id,
        holding: r.holding_id !== null ? byId.get(r.holding_id) : undefined,
      });
      if (breach) reportInvariant(breach.name, { key: breach.key, ...breach.ctx });
    }
  }, [isPending, holdingsFetching, slotsFetching, wornKit, wornRows, holdings]);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;
  if (isPending) {
    return (
      <div className={styles.page}>
        <Loading label="loading the locker …" />
      </div>
    );
  }

  /** a piece whose mounts hold stash-linked gear must be emptied first */
  const blockedBy = (view: SlotView): string | null =>
    childViews(views, view.slot.key).some((c) => c.equipped?.holdingId != null)
      ? 'linked gear sits on it — unequip that first'
      : null;
  const openEquip = (v: SlotView) => {
    const blocked = blockedBy(v);
    if (blocked) {
      setError(`${v.slot.name}: ${blocked}`);
      return;
    }
    setError(null);
    setEquipSlot(v);
  };
  const openUnequip = (v: SlotView) => {
    setError(null);
    setUnequipSlot(v);
  };

  // the grouped worn view: armor pieces, every weapon point in one
  // place (rails riding under their gun), gadgets last. The providing
  // piece is plumbing nobody cares about — points get loadout names,
  // mains first (the sidearm mostly carries a medgun these days)
  const armorViews = views.filter((v) => v.slot.depth === 0);
  const weaponRows = (() => {
    let mains = 0;
    return views
      .filter((v) => v.slot.depth === 1 && v.slot.kind === 'gun')
      .sort((a, b) => Number(a.slot.name !== 'stowed weapon') - Number(b.slot.name !== 'stowed weapon'))
      .map((view) => ({
        view,
        label: view.slot.name === 'stowed weapon' ? `Weapon ${++mains}` : 'Sidearm',
      }));
  })();
  // the utility slots (knife/rangefinder/second multitool) lead, the
  // mining-gadget loop trails — the game's own panel order
  const utilityRows = (() => {
    let utils = 0;
    return views
      .filter((v) => v.slot.itemType === 'Gadget' || v.slot.name === 'utility')
      .sort((a, b) => Number(a.slot.itemType === 'Gadget') - Number(b.slot.itemType === 'Gadget'))
      .map((view) => ({
        view,
        label: view.slot.itemType === 'Gadget' ? 'Gadget' : `Utility ${++utils}`,
      }));
  })();
  const railsOf = (gunKey: string) =>
    views.filter((v) => v.slot.depth === 2 && v.slot.key.startsWith(`${gunKey}/`));

  const namedKits = kits.filter((k) => k.location_uuid !== null);
  const kitCount = (kit: LockerKitRow) => lockerSlots.filter((s) => s.kit_id === kit.id).length;
  const worn = wornRows.length;

  return (
    <div className={styles.page}>
      <p className={styles.earlyWarn}>
        <strong>Under active development</strong> — the Locker is an early,
        unpolished section: slots and rules still shift as the game data
        teaches us its manners.
      </p>
      <div className={styles.grid}>
        <section className={styles.panel}>
          <div className={styles.wornHead}>
            <h3 className={styles.panelTitle}>Worn</h3>
            {wornKit && wornNaming ? (
              <input
                className={styles.wornNameInput}
                value={wornNameText}
                autoFocus
                placeholder="outfit name — “bunker heavy”… (empty clears)"
                onChange={(e) => setWornNameText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    renameKit.mutate({ id: wornKit.id, name: wornNameText });
                    setWornNaming(false);
                  }
                  if (e.key === 'Escape') setWornNaming(false);
                }}
                onBlur={() => setWornNaming(false)}
              />
            ) : wornKit && (wornKit.name !== '' || worn > 0) ? (
              <button
                className={wornKit.name ? styles.wornName : styles.wornNameGhost}
                title="name what you wear — no stowing needed; stowing it later carries the name over"
                onClick={() => {
                  setWornNameText(wornKit.name);
                  setWornNaming(true);
                }}
              >
                {wornKit.name ? `“${wornKit.name}”` : 'name this outfit…'}
              </button>
            ) : null}
          </div>
          <p className={styles.hint}>
            what your character carries — equipping from Stash moves the unit onto you
          </p>
          {error && <p className={styles.error}>{error}</p>}
          {/* grouped view (user, 2026-09-07): the armor you wear, then
              every weapon point gathered in one place, then gadgets —
              instead of mounts scattered under their pieces */}
          <h4 className={styles.groupLabel}>Armor</h4>
          <div className={styles.armorGrid}>
            {armorViews.map((v) => (
              <ArmorCard
                key={v.slot.key}
                view={v}
                blocked={blockedBy(v)}
                onEquip={() => openEquip(v)}
                onUnequip={() => openUnequip(v)}
              />
            ))}
          </div>
          <h4 className={styles.groupLabel}>Weapons</h4>
          <div className={styles.gearList}>
            {weaponRows.length === 0 && (
              <p className={styles.hint}>weapon points appear as you wear armor</p>
            )}
            {weaponRows.map(({ view: v, label }) => (
              <GearRow
                key={v.slot.key}
                view={v}
                label={label}
                blocked={blockedBy(v)}
                onEquip={() => openEquip(v)}
                onUnequip={() => openUnequip(v)}
              >
                {railsOf(v.slot.key).length > 0 && (
                  <span className={styles.railStrip}>
                    {railsOf(v.slot.key).map((rail) => (
                      <RailTile
                        key={rail.slot.key}
                        view={rail}
                        onEquip={() => openEquip(rail)}
                        onUnequip={() => openUnequip(rail)}
                      />
                    ))}
                  </span>
                )}
              </GearRow>
            ))}
          </div>
          {utilityRows.length > 0 && (
            <>
              <h4 className={styles.groupLabel}>Utility</h4>
              <div className={styles.gearList}>
                {utilityRows.map(({ view: v, label }) => (
                  <GearRow
                    key={v.slot.key}
                    view={v}
                    label={label}
                    blocked={blockedBy(v)}
                    onEquip={() => openEquip(v)}
                    onUnequip={() => openUnequip(v)}
                  >
                    {/* a multitool here opens its head slot */}
                    {railsOf(v.slot.key).length > 0 && (
                      <span className={styles.railStrip}>
                        {railsOf(v.slot.key).map((rail) => (
                          <RailTile
                            key={rail.slot.key}
                            view={rail}
                            onEquip={() => openEquip(rail)}
                            onUnequip={() => openUnequip(rail)}
                          />
                        ))}
                      </span>
                    )}
                  </GearRow>
                ))}
              </div>
            </>
          )}
        </section>

        <section className={styles.panel}>
          <h3 className={styles.panelTitle}>Kits</h3>
          <p className={styles.hint}>named gear sets stored at a location, equipped as one</p>
          <div className={styles.kitList}>
            {namedKits.length === 0 && <p className={styles.hint}>no kits yet</p>}
            {namedKits.map((kit) => (
              <div key={kit.id} className={styles.kitCard}>
                {renamingId === kit.id ? (
                  <span className={styles.kitHead}>
                    <input
                      className={styles.nameInput}
                      value={renameText}
                      autoFocus
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && renameText.trim()) {
                          renameKit.mutate({ id: kit.id, name: renameText });
                          setRenamingId(null);
                        }
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                    />
                  </span>
                ) : (
                  <span className={styles.kitHead}>
                    <strong className={styles.kitName}>{kit.name || '(unnamed kit)'}</strong>
                    <span className={styles.kitMeta}>
                      {placeNames.get(kit.location_uuid!) ?? '(unknown location)'} ·{' '}
                      {kitCount(kit) === 0
                        ? 'empty'
                        : `${kitCount(kit)} piece${kitCount(kit) === 1 ? '' : 's'}`}
                    </span>
                  </span>
                )}
                <span className={styles.kitActions}>
                  {deletingId === kit.id ? (
                    <>
                      <button
                        className={styles.ghostBtn}
                        onClick={() => {
                          deleteKit.mutate(kit.id);
                          setDeletingId(null);
                        }}
                      >
                        sure — delete
                      </button>
                      <button className={styles.ghostBtn} onClick={() => setDeletingId(null)}>
                        keep
                      </button>
                    </>
                  ) : (
                    <>
                      {kitCount(kit) > 0 && (
                        <button
                          className={styles.ghostBtn}
                          disabled={equipKit.isPending}
                          title="wear this kit; what you wear now lands loose at its location"
                          onClick={() => {
                            setError(null);
                            equipKit.mutate(kit.id, {
                              // the worn outfit now IS this kit — take its name
                              onSuccess: () => {
                                if (wornKit) renameKit.mutate({ id: wornKit.id, name: kit.name });
                              },
                              onError: (e) => setError(e.message),
                            });
                          }}
                        >
                          Equip
                        </button>
                      )}
                      {kitCount(kit) === 0 && worn > 0 && (
                        <button
                          className={styles.ghostBtn}
                          disabled={stowWorn.isPending}
                          title="your worn gear moves into this kit, at its location"
                          onClick={() => {
                            setError(null);
                            stowWorn.mutate(kit.id, {
                              // the set moved into a kit with its own name
                              onSuccess: () => {
                                if (wornKit?.name) renameKit.mutate({ id: wornKit.id, name: '' });
                              },
                              onError: (e) => setError(e.message),
                            });
                          }}
                        >
                          Stow worn here
                        </button>
                      )}
                      <button
                        className={styles.ghostBtn}
                        onClick={() => {
                          setRenamingId(kit.id);
                          setRenameText(kit.name);
                        }}
                      >
                        Rename
                      </button>
                      <button className={styles.ghostBtn} onClick={() => setDeletingId(kit.id)}>
                        Delete
                      </button>
                    </>
                  )}
                </span>
              </div>
            ))}
            {worn > 0 && (
              <button className={styles.stowBtn} onClick={() => setStowing(true)}>
                Stow worn as a new kit…
              </button>
            )}
          </div>
        </section>
      </div>

      {stowing && (
        <StowKitDialog
          locations={storageLocations}
          initialName={wornKit?.name ?? ''}
          busy={createKit.isPending || stowWorn.isPending}
          onConfirm={async (name, locationUuid) => {
            const kitId = await createKit.mutateAsync({ name, locationUuid });
            await stowWorn.mutateAsync(kitId);
            // the name traveled into the kit — worn is bare again
            if (wornKit?.name) await renameKit.mutateAsync({ id: wornKit.id, name: '' });
            setStowing(false);
          }}
          onClose={() => setStowing(false)}
        />
      )}
      {equipSlot && (
        <EquipDialog
          placeId={wornKit?.id ?? ''}
          view={equipSlot}
          holdings={holdings}
          items={gearLibrary}
          itemsByUuid={itemsByUuid}
          locationNames={placeNames}
          linksByHolding={links}
          busy={equip.isPending}
          aboardLabel="already worn"
          noun="slot"
          tip="stash picks move the unit onto your character and link it; library picks are loose — nothing tracked"
          onPick={async (pick) => {
            await equip.mutateAsync({
              slotKey: equipSlot.slot.key,
              itemUuid: pick.item!.uuid,
              quality: pick.holding?.quality ?? null,
              fromHoldingId: pick.holding?.id,
              alreadyWorn: pick.aboard === true,
            });
            setEquipSlot(null);
          }}
          onClose={() => setEquipSlot(null)}
        />
      )}
      {unequipSlot && unequipSlot.equipped && wornKit && (
        <UnequipDialog
          view={unequipSlot}
          locations={storageLocations}
          busy={unequip.isPending}
          guideLinked="This piece is from your stash. Where does it go? The unit moves there and the slot is left empty."
          guideLoose="Loose pick — clearing it changes nothing in your stash. The slot is left empty."
          onConfirm={async (destination) => {
            await unequip.mutateAsync({
              wornKitId: wornKit.id,
              slotKey: unequipSlot.slot.key,
              holdingId: unequipSlot.equipped!.holdingId,
              destination,
            });
            setUnequipSlot(null);
          }}
          onClose={() => setUnequipSlot(null)}
        />
      )}
    </div>
  );
}
