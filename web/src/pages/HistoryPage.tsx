/**
 * Storage → History (031/032): the thin container — item and material
 * catalogs for names, locations + fleet for places, and the audit log.
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials, useVehicles } from '@/lib/api/crafting';
import { useFleet } from '@/lib/api/fleet';
import { useLockerKits, wornKitOf } from '@/lib/api/locker';
import { useHoldingHistory } from '@/lib/api/history';
import { historyRows } from '@/lib/history';
import { buildPlaceNames } from '@/lib/locationNames';
import { HistoryView } from './HistoryView';
import { StorageTabs } from './StorageTabs';
import styles from './LogisticsPage.module.scss';

export function HistoryPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [] } = useItems(versionId);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: vehicles = [] } = useVehicles(versionId);
  const { data: fleet = [] } = useFleet();
  const { data: lockerKits = [] } = useLockerKits();
  const { data: changes = [], isPending } = useHoldingHistory();

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const wornKitId = wornKitOf(lockerKits)?.id;
  const placeNames = useMemo(
    () => buildPlaceNames(locations, fleet, new Map(vehicles.map((v) => [v.uuid, v])), wornKitId),
    [locations, fleet, vehicles, wornKitId],
  );
  const rows = useMemo(() => historyRows(changes, itemsByUuid, placeNames, materials), [changes, itemsByUuid, placeNames, materials]);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <StorageTabs />
      <HistoryView rows={rows} isPending={isPending} />
    </div>
  );
}
