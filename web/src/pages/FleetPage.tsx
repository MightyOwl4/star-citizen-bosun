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
import { useFleet, type FleetShip } from '@/lib/api/fleet';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, VehicleRow } from '@/types/crafting';
import { AddShipDialog } from './AddShipDialog';
import { ImportFleetDialog } from './ImportFleetDialog';
import styles from './FleetPage.module.scss';

export function FleetPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: vehicles = [] } = useVehicles(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: fleet = [], isPending } = useFleet();
  const { data: holdings = [] } = useHoldings();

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
  const [importOpen, setImportOpen] = useState(false);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <div className={styles.actionsRow}>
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
          />
        ))}
      </div>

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
}: {
  ship: FleetShip;
  vehicle: VehicleRow | undefined;
  aboard: HoldingRow[];
  itemsByUuid: Map<string, ItemRow>;
}) {
  // the model name leads and never changes; the optional title rides
  // beside it in the quieter voice (user, 2026-08-23: a title that
  // only repeats the model name is noise — it exists to tell two of
  // the same hull apart)
  const title = ship.name.trim();
  return (
    <article className={styles.card}>
      {vehicle?.image_url && (
        <img className={styles.cardImg} src={vehicle.image_url} alt="" loading="lazy" />
      )}
      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle}>
          {vehicle?.name ?? '(vehicle not in this dataset)'}
          {title && <span className={styles.cardCustom}>{title}</span>}
        </h3>
        {vehicle && (
          <p className={styles.cardModel}>
            {[vehicle.manufacturer_name, vehicle.role].filter(Boolean).join(' · ')}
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
