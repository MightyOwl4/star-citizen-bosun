/**
 * Fleet (feature 013, stage 1): the player's ships as cards — catalog
 * vehicle + custom name — and the equipment aboard (item entries whose
 * location is the ship's uuid). The erkul-like loadout planner is a
 * later stage; ports/stats are already banked server-side for it.
 */
import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useVehicles } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import {
  shipDisplayName,
  useFleet,
  useRemoveShip,
  useRenameShip,
  type FleetShip,
} from '@/lib/api/fleet';
import { formatAuec } from '@/lib/auec';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, VehicleRow } from '@/types/crafting';
import { AddShipDialog } from './AddShipDialog';
import styles from './FleetPage.module.scss';

const fmtMin = (v: number | null): string | null =>
  v === null ? null : `~${Math.round(v)} min`;

export function FleetPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: vehicles = [] } = useVehicles(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: fleet = [], isPending } = useFleet();
  const { data: holdings = [] } = useHoldings();
  const rename = useRenameShip();
  const remove = useRemoveShip();

  const vehiclesByUuid = useMemo(
    () => new Map(vehicles.map((v) => [v.uuid, v])),
    [vehicles],
  );
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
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

  const [addOpen, setAddOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <div className={styles.actionsRow}>
        <button className={styles.addBtn} onClick={() => setAddOpen(true)}>
          + Add ship
        </button>
      </div>

      {isPending && <p className={styles.hint}>loading fleet…</p>}
      {!isPending && fleet.length === 0 && (
        <p className={styles.hint}>
          No ships yet. Register the ships you own to give your equipment a
          home — components stored aboard show up here and in Items. Hauling
          stays free-form on purpose: transits never require a registered
          ship.
        </p>
      )}

      <div className={styles.grid}>
        {fleet.map((ship) => (
          <ShipCard
            key={ship.id}
            ship={ship}
            vehicle={vehiclesByUuid.get(ship.vehicle_uuid)}
            aboard={aboardByShip.get(ship.id) ?? []}
            itemsByUuid={itemsByUuid}
            renaming={renamingId === ship.id}
            renameValue={renameValue}
            confirming={confirmingId === ship.id}
            onStartRename={(current) => {
              setRenamingId(ship.id);
              setRenameValue(current);
            }}
            onRenameValue={setRenameValue}
            onCommitRename={() => {
              rename.mutate({ id: ship.id, name: renameValue });
              setRenamingId(null);
            }}
            onCancelRename={() => setRenamingId(null)}
            onRemove={(hasEquipment) => {
              if (hasEquipment && confirmingId !== ship.id) {
                setConfirmingId(ship.id);
                return;
              }
              setConfirmingId(null);
              remove.mutate(ship.id);
            }}
            onCancelRemove={() => setConfirmingId(null)}
          />
        ))}
      </div>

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
  renaming,
  renameValue,
  confirming,
  onStartRename,
  onRenameValue,
  onCommitRename,
  onCancelRename,
  onRemove,
  onCancelRemove,
}: {
  ship: FleetShip;
  vehicle: VehicleRow | undefined;
  aboard: HoldingRow[];
  itemsByUuid: Map<string, ItemRow>;
  renaming: boolean;
  renameValue: string;
  confirming: boolean;
  onStartRename: (current: string) => void;
  onRenameValue: (v: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onRemove: (hasEquipment: boolean) => void;
  onCancelRemove: () => void;
}) {
  const display = shipDisplayName(ship, vehicle);
  const stats = vehicle
    ? [
        vehicle.crew_min !== null
          ? `crew ${vehicle.crew_min}${vehicle.crew_max !== null && vehicle.crew_max !== vehicle.crew_min ? `–${vehicle.crew_max}` : ''}`
          : null,
        vehicle.cargo_capacity ? `${vehicle.cargo_capacity} SCU` : null,
        vehicle.speed_scm !== null
          ? `${vehicle.speed_scm}${vehicle.speed_max !== null ? `/${vehicle.speed_max}` : ''} m/s`
          : null,
        vehicle.health !== null ? `${Math.round(vehicle.health)} HP` : null,
        vehicle.shield_hp ? `${Math.round(vehicle.shield_hp)} shield` : null,
      ].filter(Boolean)
    : [];
  const claim = fmtMin(vehicle?.insurance_claim_time ?? null);
  const expedite = fmtMin(vehicle?.insurance_expedite_time ?? null);
  const expCost = vehicle?.insurance_expedite_cost ?? null;

  return (
    <article className={styles.card}>
      {vehicle?.image_url && (
        <img className={styles.cardImg} src={vehicle.image_url} alt="" loading="lazy" />
      )}
      <div className={styles.cardBody}>
        <header className={styles.cardHead}>
          {renaming ? (
            <input
              className={styles.renameInput}
              autoFocus
              placeholder={vehicle?.name ?? 'custom name…'}
              value={renameValue}
              onChange={(e) => onRenameValue(e.target.value)}
              onBlur={onCommitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onCommitRename();
                if (e.key === 'Escape') onCancelRename();
              }}
            />
          ) : (
            <h3 className={styles.cardTitle}>
              {display}
              <button
                className={styles.renameBtn}
                title="rename (blank = model name)"
                onClick={() => onStartRename(ship.name)}
              >
                ✎
              </button>
            </h3>
          )}
          <span className={styles.removeWrap}>
            {confirming ? (
              <>
                <span className={styles.confirmNote}>
                  equipment entries stay, pointing at a gone ship
                </span>
                <button className={styles.confirmBtn} onClick={() => onRemove(true)}>
                  remove
                </button>
                <button className={styles.cancelBtn} onClick={onCancelRemove}>
                  keep
                </button>
              </>
            ) : (
              <button
                className={styles.removeBtn}
                title="remove from fleet"
                onClick={() => onRemove(aboard.length > 0)}
              >
                ✕
              </button>
            )}
          </span>
        </header>
        <p className={styles.cardModel}>
          {vehicle
            ? [vehicle.manufacturer_name, vehicle.name, vehicle.role]
                .filter(Boolean)
                .join(' · ')
            : '(vehicle not in this dataset)'}
        </p>
        {stats.length > 0 && <p className={styles.cardStats}>{stats.join(' · ')}</p>}
        {claim && (
          <p className={styles.cardInsurance}>
            insurance: claim {claim}
            {expedite ? ` · expedite ${expedite}` : ''}
            {expCost !== null ? ` (${formatAuec(Math.round(expCost))} aUEC)` : ''}
          </p>
        )}
        <div className={styles.aboard}>
          <span className={styles.aboardLabel}>equipment aboard</span>
          {aboard.length === 0 ? (
            <span className={styles.aboardEmpty}>nothing tracked</span>
          ) : (
            aboard.map((h) => (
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
      </div>
    </article>
  );
}
