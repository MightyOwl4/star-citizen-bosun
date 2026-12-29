/**
 * Ship page (feature 027): the hero shot, the header, base stats on
 * the left, the loadout on the right. A port takes a Stash holding
 * (the unit moves aboard and stays linked) or a loose catalog item.
 * Rename and remove live here, not on the cards; removal waits until
 * nothing is aboard.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItemPortsFor,
  useItems,
  useLocations,
  useSlotModifiers,
  useVehiclePorts,
  useVehicles,
  useVehicleStats,
} from '@/lib/api/crafting';
import { useHoldingSlotQualities } from '@/lib/api/stash';
import { craftedProps, type CraftedProp } from '@/lib/craftedProps';
import { craftedWithoutMix, loadoutLinkBroken } from '@/lib/invariants';
import { reportInvariant } from '@/lib/report';
import { TierMark } from '@/components/TierMark/TierMark';
import { useHoldings } from '@/lib/api/materials';
import {
  shipDisplayName,
  useEquipPort,
  useFleet,
  useFleetLoadouts,
  useLoadout,
  useRemoveShip,
  useRenameShip,
  useUnequipPort,
} from '@/lib/api/fleet';
import { heroImageCandidates } from '@/lib/heroImage';
import { useLockerKits, useLockerSlots, wornKitOf } from '@/lib/api/locker';
import { shipStatLines } from '@/lib/shipStats';
import { buildPlaceNames } from '@/lib/locationNames';
import { manufacturerShort } from '@/lib/manufacturers';
import { aboardHoldings, childViews, linksByHolding, loadoutView, type EquipSource, type PortGroup, type SlotView } from '@/lib/loadout';
import { ComponentIcon, KIND_LABEL } from '@/components/ComponentIcon/ComponentIcon';
import { ComponentPill } from '@/components/ComponentPill/ComponentPill';
import { storageLocationsOf } from '@/lib/locationPicker';
import type { ItemPortRow } from '@/types/crafting';
import type { Slot } from '@/lib/loadout';
import { EquipDialog } from './EquipDialog';
import { ShareDialog } from './ShareDialog';
import { LoadInSpviewer } from '@/components/LoadInSpviewer/LoadInSpviewer';
import { buildHandover } from '@/lib/handover';
import { UnequipDialog } from './UnequipDialog';
import base from './AddShipDialog.module.scss';
import { LostDialog } from '@/components/LostDialog/LostDialog';
import { useWriteOffShip } from '@/lib/api/history';
import styles from './ShipPage.module.scss';

const GROUP_LABEL: Record<PortGroup, string> = {
  core: 'Core', nav: 'Navigation', defence: 'Defence', offence: 'Weapons', utility: 'Utility', other: 'Other',
};

export function ShipPage() {
  const { shipId = '' } = useParams<{ shipId: string }>();
  const navigate = useNavigate();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: fleet = [], isPending: fleetPending } = useFleet();
  const ship = fleet.find((s) => s.id === shipId) ?? null;
  const { data: vehicles = [] } = useVehicles(versionId);
  const vehicle = useMemo(
    () => vehicles.find((v) => v.uuid === ship?.vehicle_uuid),
    [vehicles, ship?.vehicle_uuid],
  );
  const { data: ports = [] } = useVehiclePorts(versionId, vehicle?.uuid ?? null);
  const { data: vstats = [] } = useVehicleStats(versionId, vehicle?.uuid ?? null);
  const { data: items = [] } = useItems(versionId);
  const { data: holdings = [], isSuccess: holdingsOk, isFetching: holdingsFetching } = useHoldings();
  const { data: locations = [] } = useLocations(versionId);
  const { data: loadout = [], isFetching: loadoutFetching } = useLoadout(ship?.id ?? null);
  // every ship's links — the equip dialog must not offer a unit that
  // is already equipped on another ship, or worn in the Locker (035)
  const { data: allLoadouts = [] } = useFleetLoadouts();
  const { data: lockerSlots = [] } = useLockerSlots();
  const { data: lockerKits = [] } = useLockerKits();
  const wornKitId = wornKitOf(lockerKits)?.id;
  // crafted stash parts show their live properties after the name
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
  const { data: slotQualities = [], isSuccess: slotQOk, isFetching: slotQFetching } = useHoldingSlotQualities();
  const { data: blueprintSlots = [] } = useBlueprintSlots(versionId);
  const rename = useRenameShip();
  const remove = useRemoveShip();
  const writeOffShip = useWriteOffShip();
  const equip = useEquipPort();
  const unequip = useUnequipPort();

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  // module slots live on the item equipped on a port — fetch ports for
  // every item that could be on one (stock + loadout)
  const holderUuids = useMemo(
    () => [
      ...ports.map((p) => p.equipped_item_uuid).filter((u): u is string => u !== null),
      ...loadout.map((l) => l.item_uuid).filter((u): u is string => u !== null),
    ],
    [ports, loadout],
  );
  const { data: itemPorts = [] } = useItemPortsFor(versionId, holderUuids);
  const itemPortsByItem = useMemo(() => {
    const by = new Map<string, ItemPortRow[]>();
    for (const ip of itemPorts) by.set(ip.item_uuid, [...(by.get(ip.item_uuid) ?? []), ip]);
    return by;
  }, [itemPorts]);
  const views = useMemo(
    () => loadoutView(ports, loadout, itemsByUuid, itemPortsByItem),
    [ports, loadout, itemsByUuid, itemPortsByItem],
  );
  const propNames = useMemo(
    () => new Map(properties.map((p) => [p.key, p.name ?? p.key])),
    [properties],
  );
  const slotQByHolding = useMemo(() => {
    const by = new Map<number, Map<number, number>>();
    for (const r of slotQualities) {
      const rec = by.get(r.holding_id) ?? new Map<number, number>();
      rec.set(r.slot_ordinal, r.quality);
      by.set(r.holding_id, rec);
    }
    return by;
  }, [slotQualities]);
  // the crafted properties per slot key — stash parts only
  const craftedByKey = useMemo(() => {
    const by = new Map<string, CraftedProp[]>();
    for (const v of views) {
      const e = v.equipped;
      if (!e || e.source !== 'stash' || !e.item) continue;
      const mix = e.holdingId !== null ? slotQByHolding.get(e.holdingId) : undefined;
      const props = craftedProps(e.item.uuid, e.item.type, e.quality, mix, blueprints, modifiers, propNames);
      if (props.length > 0) by.set(v.slot.key, props);
    }
    return by;
  }, [views, slotQByHolding, blueprints, modifiers, propNames]);
  // invariants (028): reported once, never changing what renders.
  // Judged only between refetches: an equip re-keys the unit (00050)
  // and the loadout, the holdings and the slot mixes come back one
  // at a time — a loadout read against the holdings of a moment ago
  // is a "missing" link and a mix-less craft for that moment, not a
  // breach (2026-11-17 and -28, every equip)
  useEffect(() => {
    if (!holdingsOk || !slotQOk || blueprints.length === 0) return;
    if (holdingsFetching || loadoutFetching || slotQFetching) return;
    const holdingsById = new Map(holdings.map((h) => [h.id, h]));
    const slotted = new Set(modifiers.map((m) => m.blueprint_uuid));
    const bpByOutput = new Map(blueprints.map((b) => [b.output_item_uuid, b]));
    for (const l of loadout) {
      if (l.item_uuid === null) continue; // an empty port links nothing
      const link = loadoutLinkBroken({
        shipId, slotKey: l.slot_key, holdingId: l.holding_id, holding: holdingsById.get(l.holding_id ?? -1),
      });
      if (link) reportInvariant(link.name, { key: link.key, ...link.ctx });
      if (l.holding_id === null) continue;
      const bp = bpByOutput.get(l.item_uuid!);
      const mix = craftedWithoutMix({
        holdingId: l.holding_id,
        itemUuid: l.item_uuid,
        hasSlots: bp !== undefined && slotted.has(bp.uuid),
        mixSize: slotQByHolding.get(l.holding_id)?.size ?? 0,
      });
      if (mix) reportInvariant(mix.name, { key: mix.key, ...mix.ctx });
    }
  }, [
    holdingsOk, slotQOk, holdingsFetching, loadoutFetching, slotQFetching,
    holdings, loadout, blueprints, modifiers, slotQByHolding, shipId,
  ]);
  const aboard = useMemo(() => aboardHoldings(shipId, holdings), [shipId, holdings]);
  const storageLocations = useMemo(() => storageLocationsOf(locations), [locations]);
  // "aboard <ship>" for units parked on other ships, "worn" for gear
  // on the character — never "(unknown location)"
  const placeNames = useMemo(() => {
    const vehiclesByUuid = new Map(vehicles.map((v) => [v.uuid, v]));
    const names = buildPlaceNames(locations, fleet, vehiclesByUuid, wornKitId);
    return new Map([...names].map(([k, v]) => [k, v.kind === 'ship' ? `aboard ${v.name}` : v.name]));
  }, [locations, fleet, vehicles, wornKitId]);

  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');
  const [equipPort, setEquipPort] = useState<SlotView | null>(null);
  const [unequipPort, setUnequipPort] = useState<SlotView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [losing, setLosing] = useState(false);
  const shipName = ship ? shipDisplayName(ship, vehicle) : '';

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;
  if (fleetPending) return <p className={styles.hint}>loading…</p>;
  if (!ship) {
    return (
      <p className={styles.hint}>
        No such ship in your fleet. <button className={styles.linkBtn} onClick={() => navigate('/fleet')}>Back to Fleet</button>
      </p>
    );
  }

  // only what can be changed concerns us; the glyph says the type, a
  // thin divider says the group, indentation says "inside that one"
  const rows = views;

  // the stats that are the HULL's (user order, 2026-08-23); anything
  // that depends on equipment or insurance is not shown — see the note
  const baseStats = shipStatLines(vehicle, vstats);

  const commitRename = () => {
    rename.mutate({ id: ship.id, name: title });
    setRenaming(false);
  };

  const onRemove = async () => {
    setError(null);
    if (aboard.length > 0) {
      setBlocked(true);
      return;
    }
    try {
      await remove.mutateAsync(ship.id);
      navigate('/fleet');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        {vehicle?.image_url ? (
          <HeroImage candidates={heroImageCandidates(vehicle.image_url)} />
        ) : (
          <div className={styles.heroEmpty} />
        )}
        <div className={styles.heroFade} />
      </div>

      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 className={styles.model}>
            {vehicle?.name ?? '(vehicle not in this dataset)'}
            {renaming ? (
              <input
                className={styles.titleInput}
                autoFocus
                placeholder="title — only to tell two of the same hull apart"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenaming(false);
                }}
              />
            ) : (
              ship.name.trim() && <span className={styles.title}>{ship.name}</span>
            )}
          </h2>
          {vehicle && (
            <p className={styles.meta} title={vehicle.manufacturer_name ?? undefined}>
              {[
                manufacturerShort(vehicle.manufacturer_code, vehicle.manufacturer_name),
                vehicle.role,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <button
            className={styles.shareBtn}
            title="Share — a public read-only link to this ship"
            aria-label="Share"
            onClick={() => setSharing(true)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
              <circle cx="6" cy="12" r="2.7" />
              <circle cx="17.5" cy="5" r="2.7" />
              <circle cx="17.5" cy="19" r="2.7" />
              <path d="M8.4,10.6 L15.1,6.4" />
              <path d="M8.4,13.4 L15.1,17.6" />
            </svg>
          </button>
          <LoadInSpviewer
            className={styles.ghostBtn}
            build={() => {
              // the craft level of each stash part, by the slot it sits on
              const mixBySlotKey = new Map<string, ReadonlyMap<number, number>>();
              for (const v of views) {
                const mix = v.equipped?.holdingId != null ? slotQByHolding.get(v.equipped.holdingId) : undefined;
                if (mix) mixBySlotKey.set(v.slot.key, mix);
              }
              return buildHandover({
                ship: { id: ship.id, name: ship.name },
                vehicle: vehicle ?? null,
                views,
                ports,
                mixBySlotKey,
                blueprints,
                blueprintSlots,
              });
            }}
          />
          <button
            className={styles.ghostBtn}
            onClick={() => {
              setTitle(ship.name);
              setRenaming(true);
            }}
          >
            {ship.name.trim() ? 'Edit title' : 'Add title'}
          </button>
          {aboard.length > 0 && (
            <button
              className={styles.dangerBtn}
              disabled={writeOffShip.isPending}
              title="the ship went down with your parts aboard — write them off as lost; the hull stays (insurance)"
              onClick={() => setLosing(true)}
            >
              Declare lost…
            </button>
          )}
          <button
            className={styles.dangerBtn}
            disabled={remove.isPending}
            title="remove this ship from your fleet"
            onClick={() => void onRemove()}
          >
            Remove ship
          </button>
        </div>
      </header>
      {error && <p className={styles.error}>{error}</p>}
      {losing && (
        <LostDialog
          title={`Declare lost — ${shipName}`}
          lines={aboard.map((h) => {
            const name = itemsByUuid.get(h.item_uuid ?? '')?.name ?? '(unknown item)';
            return `${name}${h.quality !== null ? ` q${h.quality}` : ''} × ${h.quantity}`;
          })}
          defaultNote={`with ${shipName}`}
          pending={writeOffShip.isPending}
          error={error}
          onConfirm={(_qty, note) => {
            setError(null);
            writeOffShip.mutate(
              { shipId: ship.id, note },
              { onSuccess: () => setLosing(false), onError: (e) => setError((e as Error).message) },
            );
          }}
          onClose={() => setLosing(false)}
        />
      )}
      {blocked && (
        <div className={base.overlay} onClick={() => setBlocked(false)}>
          <div className={base.dialog} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className={base.head}>
              <h3 className={base.title}>Can&rsquo;t remove yet</h3>
              <button className={base.close} title="close" onClick={() => setBlocked(false)}>
                ✕
              </button>
            </header>
            <p className={styles.note}>
              {aboard.length} part{aboard.length === 1 ? '' : 's'} from your stash {aboard.length === 1 ? 'is' : 'are'} still
              aboard. Unequip {aboard.length === 1 ? 'it' : 'them'} to a location first — the
              ship goes, the parts stay yours.
            </p>
            <footer className={base.foot}>
              <button className={base.submit} onClick={() => setBlocked(false)}>
                OK
              </button>
            </footer>
          </div>
        </div>
      )}

      <div className={styles.columns}>
        <section className={styles.panel}>
          <h3 className={styles.sectionTitle}>Base stats</h3>
          <dl className={styles.stats}>
            {baseStats.map(([k, v]) => (
              <div key={k} className={styles.stat}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.infoNote} role="note">
            <span className={styles.infoMark} aria-hidden>
              i
            </span>
            <span>
              Bosun is not a loadout configurator and shows no payload-adjusted stats — for
              those, use the{' '}
              <a href="https://www.spviewer.eu/" target="_blank" rel="noreferrer">
                SC Ships Performances Viewer
              </a>{' '}
              or{' '}
              <a href="https://www.erkul.games/" target="_blank" rel="noreferrer">
                Erkul&rsquo;s DPS calculator
              </a>
              .
            </span>
          </p>
        </section>

        <section className={styles.panel}>
          <h3 className={styles.sectionTitle}>Components</h3>
          {ports.length === 0 && <p className={styles.hint}>no hardpoint data for this hull</p>}
          {ports.length > 0 && rows.length === 0 && (
            <p className={styles.hint}>nothing on this hull can be changed</p>
          )}
          {rows.map((v, i) => {
            // navigation and defence are components too — only weapons and
            // utility get their own label under the Components heading
            const labelOf = (g: PortGroup): string | null =>
              g === 'offence' || g === 'utility' ? GROUP_LABEL[g] : null;
            const group = v.slot.group;
            const newGroup = i > 0 && labelOf(group) !== null && labelOf(rows[i - 1].slot.group) !== labelOf(group);
            const linkedChildren = childViews(rows, v.slot.key).filter((c) => c.equipped?.holdingId !== null && c.equipped?.holdingId !== undefined);
            return (
              <div key={v.slot.key}>
                {newGroup && <h4 className={styles.groupLabel}>{labelOf(group)}</h4>}
                <SlotRow
                  view={v}
                  crafted={craftedByKey.get(v.slot.key) ?? []}
                  blocked={linkedChildren.length > 0 ? 'unequip its stash modules first' : null}
                  onEquip={() => setEquipPort(v)}
                  onUnequip={() => setUnequipPort(v)}
                />
              </div>
            );
          })}
        </section>
      </div>

      {sharing && <ShareDialog shipId={ship.id} onClose={() => setSharing(false)} />}
      {equipPort && (
        <EquipDialog
          placeId={ship.id}
          view={equipPort}
          holdings={holdings}
          items={items}
          itemsByUuid={itemsByUuid}
          locationNames={placeNames}
          // claims are fleet ports and WORN rows; a stowed kit's link
          // is a preference, not a claim (046)
          linksByHolding={linksByHolding([
            ...allLoadouts, ...lockerSlots.filter((s) => s.kit_id === wornKitId),
          ])}
          busy={equip.isPending}
          swapsLinked
          onPick={async (pick) => {
            if (pick.restoreStock) {
              await equip.mutateAsync({
                shipId: ship.id, slotKey: equipPort.slot.key, itemUuid: '', restoreStock: true,
              });
              setEquipPort(null);
              return;
            }
            await equip.mutateAsync({
              shipId: ship.id,
              slotKey: equipPort.slot.key,
              itemUuid: pick.item!.uuid,
              fromHoldingId: pick.holding?.id,
            });
            setEquipPort(null);
          }}
          onClose={() => setEquipPort(null)}
        />
      )}
      {unequipPort && unequipPort.equipped && (
        <UnequipDialog
          view={unequipPort}
          locations={storageLocations}
          busy={unequip.isPending}
          onConfirm={async (destination) => {
            await unequip.mutateAsync({
              shipId: ship.id,
              slotKey: unequipPort.slot.key,
              holdingId: unequipPort.equipped!.holdingId,
              destination,
            });
            setUnequipPort(null);
          }}
          onClose={() => setUnequipPort(null)}
        />
      )}
    </div>
  );
}

/** tries each candidate in turn — a missing pre-rendered width is a 404 */
export function HeroImage({ candidates }: { candidates: string[] }) {
  const [i, setI] = useState(0);
  const src = candidates[Math.min(i, candidates.length - 1)];
  return (
    <img
      key={src}
      className={styles.heroImg}
      src={src}
      alt=""
      onError={() => {
        if (i < candidates.length - 1) setI(i + 1);
      }}
    />
  );
}

export function SlotRow({
  view,
  crafted,
  blocked,
  onEquip,
  onUnequip,
  readOnly = false,
}: {
  view: SlotView;
  /** the stash part's live craft properties, in priority order */
  crafted: CraftedProp[];
  /** why unequip is unavailable right now */
  blocked: string | null;
  onEquip?: () => void;
  onUnequip?: () => void;
  /** the public shared view: no actions, visitor-voiced tags */
  readOnly?: boolean;
}) {
  const { slot, equipped } = view;
  const size = sizeLabel(slot);
  if (slot.container) {
    // a listed mount: orientation only — its guns follow, indented
    return (
      <div className={styles.mountRow} title={slot.name}>
        <ComponentIcon kind="mount" size={18} className={styles.portIcon} />
        <span className={styles.mountName}>{humanName(slot.stockName ?? slot.name)}</span>
        {size && <span className={styles.portSize}>{size}</span>}
      </div>
    );
  }
  const item = equipped?.item ?? null;
  return (
    <div className={styles.portRow}>
      {/* c1: the pill, as on the cards · size */}
      <span className={styles.cellPill} title={KIND_LABEL[slot.kind]}>
        <ComponentPill
          kind={slot.kind}
          source={equipped?.source ?? 'empty'}
          quality={equipped?.quality ?? null}
          name={equipped?.name ?? 'empty'}
        />
        {size && <span className={styles.portSize}>{size}</span>}
      </span>
      {/* c2: class, c3: grade */}
      <span className={styles.cellClass} title={item?.classifier ?? undefined}>
        {classAbbrev(item?.classifier ?? null)}
      </span>
      <span className={styles.cellGrade} title={item?.grade ? `grade ${item.grade}` : undefined}>
        {item?.grade ?? ''}
      </span>
      {/* c4: the part */}
      <span className={styles.portItem}>
        {equipped ? (
          <>
            <span className={styles.itemName}>{equipped.name}</span>
            {equipped.source !== 'stock' && (
              <span
                className={styles[`src_${equipped.source}`]}
                title={readOnly ? undefined : sourceTitle(equipped.source)}
              >
                {readOnly ? (equipped.source === 'stash' ? 'crafted' : 'library') : equipped.source}
              </span>
            )}

            {crafted.length > 0 && (
                <span className={styles.craftProps}>
                {crafted.map((p) => (
                    <span key={p.key} className={styles.craftProp} title={p.name}>
                    <TierMark tier={p.tier} />
                      {p.value}
                  </span>
                ))}
              </span>
            )}
          </>
        ) : (
          <span className={styles.empty}>empty</span>
        )}
      </span>
      {!readOnly && (
        <span className={styles.portActions}>
          {slot.locked ? (
            <span className={styles.locked} title="fixed by the game — this hull cannot swap it">
              fixed
            </span>
          ) : (
            <button className={styles.smallBtn} onClick={onEquip}>
              Change…
            </button>
          )}
          {equipped && equipped.source !== 'stock' && (
            <button
              className={styles.smallBtn}
              disabled={blocked !== null}
              title={blocked ?? undefined}
              onClick={onUnequip}
            >
              Unequip
            </button>
          )}
        </span>
      )}
    </div>
  );
}

function sourceTitle(source: EquipSource): string {
  switch (source) {
    case 'stash':
      return 'from your stash — the unit is aboard and linked';
    case 'loose':
      return 'loose — configured from the game library, nothing in your stash';
    default:
      return 'stock component';
  }
}

/** Military → mil, Civilian → civ, Industrial → ind, Competition → cmp, Stealth → stl */
function classAbbrev(classifier: string | null): string {
  if (!classifier) return '';
  const map: Record<string, string> = {
    military: 'mil', civilian: 'civ', industrial: 'ind', competition: 'cmp', stealth: 'stl',
  };
  return map[classifier.toLowerCase()] ?? classifier.slice(0, 3).toLowerCase();
}

/** "hardpoint_remoteturret_left" → "Remoteturret left"; stock names pass through */
function humanName(raw: string): string {
  const s = raw.replace(/^hardpoint_/, '').replace(/_/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : raw;
}

function sizeLabel(slot: Slot): string | null {
  if (slot.sizeMin === null && slot.sizeMax === null) return null;
  if (slot.sizeMin === slot.sizeMax || slot.sizeMax === null) return `S${slot.sizeMin}`;
  if (slot.sizeMin === null) return `S${slot.sizeMax}`;
  return `S${slot.sizeMin}–${slot.sizeMax}`;
}


