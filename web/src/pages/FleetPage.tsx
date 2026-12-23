/**
 * Fleet (feature 013, stage 1): the player's ships as cards — catalog
 * vehicle + custom name — and the equipment aboard (item entries whose
 * location is the ship's uuid). The erkul-like loadout planner is a
 * later stage; ports/stats are already banked server-side for it.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useItemPortsFor, useItems, useVehiclePortsFor, useVehicles } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { shareUrl, useShipShares, type ShipShareRow } from '@/lib/api/share';
import { useFleet, useFleetLoadouts, useReorderFleet, type FleetShip, type FleetLoadoutRow } from '@/lib/api/fleet';
import { FilterBar } from '@/components/FilterBar/FilterBar';
import { Loading } from '@/components/Loading/Loading';
import { facetMatches, facetOptions, type FacetDef } from '@/lib/facets';
import { professionOf } from '@/lib/fleetImport';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { manufacturerShort } from '@/lib/manufacturers';
import { useUrlTableState } from '@/lib/urlTableState';
import { ComponentPill } from '@/components/ComponentPill/ComponentPill';
import { loadoutView, PORT_GROUP_ORDER, type PortGroup } from '@/lib/loadout';
import type { ItemPortRow, VehiclePortRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, VehicleRow } from '@/types/crafting';
import { AddShipDialog } from './AddShipDialog';
import { ImportFleetDialog } from './ImportFleetDialog';
import styles from './FleetPage.module.scss';

interface FleetRow {
  ship: FleetShip;
  vehicle: VehicleRow | undefined;
  /** model + title, for the name filter */
  text: string;
  profession: string;
}

const FACETS: Array<FacetDef<FleetRow>> = [
  { key: 'prof', all: 'all professions', get: (r) => r.profession },
];

export function FleetPage() {
  const navigate = useNavigate();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const vehiclesQ = useVehicles(versionId);
  const itemsQ = useItems(versionId);
  const fleetQ = useFleet();
  const holdingsQ = useHoldings();
  const loadoutsQ = useFleetLoadouts();
  // the cards carry the lens-style link icon for a ship with a live share
  const sharesQ = useShipShares();
  const shareByShip = useMemo(
    () =>
      new Map(
        (sharesQ.data ?? []).filter((s) => s.revoked_at === null).map((s) => [s.ship_id, s]),
      ),
    [sharesQ.data],
  );
  const vehicles = vehiclesQ.data ?? [];
  const items = itemsQ.data ?? [];
  const fleet = fleetQ.data ?? [];
  const holdings = holdingsQ.data ?? [];
  const loadouts = loadoutsQ.data ?? [];
  const portsQ = useVehiclePortsFor(versionId, fleet.map((s) => s.vehicle_uuid));
  const ports = portsQ.data ?? [];
  const portsByVehicle = useMemo(() => {
    const by = new Map<string, VehiclePortRow[]>();
    for (const p of ports) {
      const list = by.get(p.vehicle_uuid) ?? [];
      list.push(p);
      by.set(p.vehicle_uuid, list);
    }
    return by;
  }, [ports]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  // module slots exist only on mining lasers — don't ask the server
  // about every gun and missile across a whale fleet
  const holderUuids = useMemo(
    () => [
      ...ports
        .filter((p) => p.port_type === 'WeaponMining')
        .map((p) => p.equipped_item_uuid)
        .filter((u): u is string => u !== null),
      ...loadouts
        .map((l) => l.item_uuid)
        .filter((u): u is string => u !== null && itemsByUuid.get(u)?.type === 'WeaponMining'),
    ],
    [ports, loadouts, itemsByUuid],
  );
  const itemPortsQ = useItemPortsFor(versionId, holderUuids);
  const itemPorts = itemPortsQ.data ?? [];
  // suspend the grid until the whole dependent chain has settled —
  // otherwise cards pop in bare and grow their pills a second later.
  // (Real <Suspense> is out: the chain runs on `enabled`, which
  // useSuspenseQuery doesn't do.) Errors count as settled — a broken
  // layer shows what it can rather than spinning forever.
  const settled = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError;
  const loading =
    fleetQ.isPending ||
    (fleet.length > 0 &&
      (![vehiclesQ, itemsQ, holdingsQ, loadoutsQ, portsQ].every(settled) ||
        (holderUuids.length > 0 && !settled(itemPortsQ))));
  const itemPortsByItem = useMemo(() => {
    const by = new Map<string, ItemPortRow[]>();
    for (const ip of itemPorts) by.set(ip.item_uuid, [...(by.get(ip.item_uuid) ?? []), ip]);
    return by;
  }, [itemPorts]);
  const loadoutByShip = useMemo(() => {
    const by = new Map<string, FleetLoadoutRow[]>();
    for (const l of loadouts) {
      const list = by.get(l.ship_id) ?? [];
      list.push(l);
      by.set(l.ship_id, list);
    }
    return by;
  }, [loadouts]);

  const vehiclesByUuid = useMemo(
    () => new Map(vehicles.map((v) => [v.uuid, v])),
    [vehicles],
  );
  const aboardByShip = useMemo(() => {
    const shipIds = new Set(fleet.map((s) => s.id));
    const by = new Map<string, HoldingRow[]>();
    for (const h of holdings) {
      if (h.item_uuid === null || !shipIds.has(h.location_uuid)) continue;
      const list = by.get(h.location_uuid) ?? [];
      list.push(h);
      by.set(h.location_uuid, list);
    }
    for (const list of by.values()) {
      list.sort((a, b) => (b.quality ?? 500) - (a.quality ?? 500));
    }
    return by;
  }, [holdings, fleet]);

  const fleetRows = useMemo<FleetRow[]>(
    () =>
      fleet.map((ship) => {
        const vehicle = vehiclesByUuid.get(ship.vehicle_uuid);
        return {
          ship,
          vehicle,
          text: [vehicle?.name ?? '', ship.name].filter(Boolean).join(' '),
          profession: professionOf(vehicle?.career ?? null) ?? '—',
        };
      }),
    [fleet, vehiclesByUuid],
  );
  const { searchParams, nameFilter, facetValues, setFilter, clearAll } = useUrlTableState(
    FACETS.map((f) => f.key),
  );
  const facetOpts = useMemo(
    () => facetOptions(fleetRows, FACETS, facetValues),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [fleetRows, searchParams],
  );
  const visible = useMemo(
    () =>
      fleetRows.filter((r) => {
        if (nameFilter.trim() && fuzzyScore(nameFilter, r.text) < WORD_START_SCORE) return false;
        return facetMatches(r, FACETS, facetValues);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
    [fleetRows, nameFilter, searchParams],
  );
  const anyFilter = nameFilter.trim() !== '' || Object.values(facetValues).some(Boolean);

  const [addOpen, setAddOpen] = useState(false);
  // card diet: fleets are browsed for ships as often as for kit
  const [hideComponents, setHideComponents] = useState(false);
  // drag ordering (027c) lives behind an explicit edit mode: switching
  // it on resets the filters (ordering only makes sense on the full
  // list), turns the cards into drag handles and stops them opening.
  // While dragging, the list re-flows to the would-be order and the
  // dragged card ghosts in its landing slot — drop commits that order.
  const reorder = useReorderFleet();
  const [editMode, setEditMode] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  // the live preview order — STATE, not derived: each hover reorders
  // the current preview, so dragging right and back left round-trips
  // (a derived “insert at the target's original index” is idempotent
  // per target and can never undo itself)
  const [previewIds, setPreviewIds] = useState<string[] | null>(null);
  const toggleEditMode = (on: boolean) => {
    if (on) clearAll();
    setEditMode(on);
    setDragId(null);
    setPreviewIds(null);
  };
  const startDrag = (shipId: string) => {
    setDragId(shipId);
    setPreviewIds(visible.map((r) => r.ship.id));
  };
  const dragOverCard = (shipId: string) => {
    if (!dragId || dragId === shipId) return;
    setPreviewIds((prev) => {
      if (!prev) return prev;
      const ids = [...prev];
      const from = ids.indexOf(dragId);
      const to = ids.indexOf(shipId);
      if (from < 0 || to < 0 || from === to) return prev;
      ids.splice(to, 0, ...ids.splice(from, 1));
      return ids;
    });
  };
  const displayed = useMemo(() => {
    if (!previewIds) return visible;
    const byId = new Map(visible.map((r) => [r.ship.id, r]));
    return previewIds.map((id) => byId.get(id)!).filter(Boolean);
  }, [visible, previewIds]);
  const endDrag = () => {
    setDragId(null);
    setPreviewIds(null);
  };
  const commitDrag = () => {
    const original = visible.map((r) => r.ship.id);
    if (previewIds && previewIds.join() !== original.join()) {
      reorder.mutate(previewIds);
    }
    endDrag();
  };
  const [importOpen, setImportOpen] = useState(false);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <div className={styles.actionsRow}>
        {fleet.length > 1 && (
          <label
            className={styles.switchWrap}
            title="Reorder the fleet by dragging cards — filters reset, cards stop opening"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={editMode}
              onChange={(e) => toggleEditMode(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            edit mode
          </label>
        )}
        <label className={styles.switchWrap} title="Cards without the component pills — just the ships">
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={hideComponents}
            onChange={(e) => setHideComponents(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          hide components
        </label>
        <button
          className={styles.importBtn}
          title="import a StarJump FleetViewer export"
          onClick={() => setImportOpen(true)}
        >
          Import…
        </button>
        <button className={styles.addBtn} onClick={() => setAddOpen(true)}>
          + Add ship
        </button>
      </div>

      {fleet.length > 0 && !editMode && (
        <FilterBar
          search={{ value: nameFilter, placeholder: 'Ship or title…', onChange: setFilter('q') }}
          selects={FACETS.map((f) => ({
            key: f.key,
            all: f.all,
            options: facetOpts.get(f.key) ?? [],
            value: facetValues[f.key],
            onChange: setFilter(f.key),
          }))}
          anyActive={anyFilter}
          onClear={clearAll}
          count={{ visible: visible.length, total: fleet.length }}
        />
      )}
      {loading && <Loading label="loading fleet …" />}
      {!loading && fleet.length === 0 && (
        <p className={styles.hint}>
          No ships yet. Register the ships you own to give your equipment a
          home — components stored aboard show up here and in Items. Hauling
          stays free-form on purpose: transits never require a registered
          ship.
        </p>
      )}

      {!loading && (
      <div className={styles.grid}>
        {displayed.map(({ ship, vehicle }) => (
          <ShipCard
            key={ship.id}
            ship={ship}
            vehicle={vehicle}
            aboard={aboardByShip.get(ship.id) ?? []}
            itemsByUuid={itemsByUuid}
            ports={hideComponents ? [] : (portsByVehicle.get(ship.vehicle_uuid) ?? [])}
            loadout={loadoutByShip.get(ship.id) ?? []}
            itemPortsByItem={itemPortsByItem}
            share={shareByShip.get(ship.id) ?? null}
            editing={editMode}
            dragging={dragId === ship.id}
            onDragStart={() => startDrag(ship.id)}
            onDragEnd={endDrag}
            onDragOverCard={() => dragOverCard(ship.id)}
            onDropOn={commitDrag}
            onOpen={() => navigate(`/fleet/${ship.id}`)}
          />
        ))}
      </div>
      )}

      {importOpen && (
        <ImportFleetDialog
          vehicles={vehicles}
          fleet={fleet}
          recordedBuild={version.build}
          onClose={() => setImportOpen(false)}
        />
      )}
      {addOpen && (
        <AddShipDialog
          vehicles={vehicles}
          recordedBuild={version.build}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  );
}

function ShipCard({
  ship,
  vehicle,
  aboard,
  itemsByUuid,
  ports,
  loadout,
  itemPortsByItem,
  share,
  editing,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropOn,
  onOpen,
}: {
  ship: FleetShip;
  vehicle: VehicleRow | undefined;
  aboard: HoldingRow[];
  itemsByUuid: Map<string, ItemRow>;
  ports: VehiclePortRow[];
  loadout: FleetLoadoutRow[];
  itemPortsByItem: Map<string, ItemPortRow[]>;
  /** the ship's live share link, if any — the title carries the copy icon */
  share: ShipShareRow | null;
  /** edit mode: the card is a drag handle, not a link */
  editing: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOverCard: () => void;
  onDropOn: () => void;
  onOpen: () => void;
}) {
  // the footer: one pill per slot, core · weapons · industrial
  const views = loadoutView(ports, loadout, itemsByUuid, itemPortsByItem);
  const groups = new Map<PortGroup, typeof views>();
  for (const v of views) {
    if (v.slot.container) continue;
    const g = v.slot.group;
    groups.set(g, [...(groups.get(g) ?? []), v]);
  }
  const legacyAboard = aboard.filter((h) => !loadout.some((l) => l.holding_id === h.id));
  // the model name leads and never changes; the optional title rides
  // beside it in the quieter voice (user, 2026-08-23: a title that
  // only repeats the model name is noise — it exists to tell two of
  // the same hull apart)
  const title = ship.name.trim();
  const [copied, setCopied] = useState(false);
  const copyShare = async () => {
    if (!share) return;
    await navigator.clipboard.writeText(shareUrl(share.slug));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <article
      className={dragging ? styles.cardDragging : editing ? styles.cardEditing : styles.card}
      role={editing ? undefined : 'link'}
      tabIndex={editing ? undefined : 0}
      title={editing ? 'drag to reorder' : 'open the ship page'}
      draggable={editing}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        // the whole card is the ghost, wherever it was grabbed — else
        // grabbing the hero image drags a browser-made image snapshot
        const r = e.currentTarget.getBoundingClientRect();
        e.dataTransfer.setDragImage(e.currentTarget, e.clientX - r.left, e.clientY - r.top);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (editing) {
          e.preventDefault();
          onDragOverCard();
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOn();
      }}
      onClick={editing ? undefined : onOpen}
      onKeyDown={(e) => {
        if (!editing && e.key === 'Enter') onOpen();
      }}
    >
      {vehicle?.image_url && (
        <img className={styles.cardImg} src={vehicle.image_url} alt="" loading="lazy" draggable={false} />
      )}
      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle}>
          {vehicle?.name ?? '(vehicle not in this dataset)'}
          {title && <span className={styles.cardCustom}>{title}</span>}
          {share && (
            <button
              type="button"
              className={styles.shareIcon}
              title="shared — copy the link"
              aria-label="copy share link"
              onClick={(e) => {
                e.stopPropagation();
                void copyShare();
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {copied ? '✓' : '⧉'}
            </button>
          )}
        </h3>
        {vehicle && (
          <p className={styles.cardModel}>
            <span title={vehicle.manufacturer_name ?? undefined}>
              {[manufacturerShort(vehicle.manufacturer_code, vehicle.manufacturer_name), vehicle.role]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </p>
        )}
        {views.length > 0 && (
          <div className={styles.pills}>
            {PORT_GROUP_ORDER.filter((g) => groups.has(g)).map((g) => (
              <span key={g} className={styles.pillGroup}>
                {groups.get(g)!.filter((v) => v.slot.kind !== 'pod').map((v) => (
                  <ComponentPill
                    key={v.slot.key}
                    kind={v.slot.kind}
                    source={v.equipped?.source ?? 'empty'}
                    quality={v.equipped?.quality ?? null}
                    name={v.equipped?.name ?? 'empty'}
                  />
                ))}
                {/* 067: the pod saddles (eight on a MOLE) tell as one pill */}
                {(() => {
                  const pods = groups.get(g)!.filter((v) => v.slot.kind === 'pod');
                  if (pods.length === 0) return null;
                  const replaced = pods.filter((v) => v.equipped && v.equipped.source !== 'stock');
                  const names = [...new Set(pods.map((v) => v.equipped?.name ?? 'empty'))];
                  return (
                    <ComponentPill
                      key="pods"
                      kind="pod"
                      source="stock"
                      quality={null}
                      name={names.join(', ')}
                      tally={{ done: replaced.length, of: pods.length }}
                    />
                  );
                })()}
              </span>
            ))}
          </div>
        )}
        {legacyAboard.length > 0 && (
        <div className={styles.aboard}>
          <span className={styles.aboardLabel}>also aboard</span>
          {legacyAboard.length === 0 ? (
            <span className={styles.aboardEmpty}>nothing tracked</span>
          ) : (
            legacyAboard.map((h) => (
              <span key={h.id} className={styles.aboardRow}>
                <span className={styles.aboardName}>
                  {itemsByUuid.get(h.item_uuid ?? '')?.name ?? '(unknown item)'}
                </span>
                <span className={styles.aboardQ}>
                  {h.quality !== null ? `q${h.quality}` : 'q?'}
                </span>
                <span className={styles.aboardCount}>×{Number(h.quantity)}</span>
              </span>
            ))
          )}
        </div>
        )}
      </div>
    </article>
  );
}
