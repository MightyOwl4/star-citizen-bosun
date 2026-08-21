/**
 * Storage → Logistics (020): the thin container for LogisticsView —
 * fetches exactly what the view needs, so the other Storage tabs pay
 * nothing for it. The view itself stays props-driven.
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { storageLocationsOf } from '@/lib/locationPicker';
import { LogisticsView } from './LogisticsView';
import { StorageTabs } from './StorageTabs';
import styles from './LogisticsPage.module.scss';

export function LogisticsPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [] } = useHoldings();

  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const storageLocations = useMemo(
    () => storageLocationsOf(locations),
    [locations],
  );

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <StorageTabs />
      <LogisticsView
        holdings={holdings}
        locationsByUuid={locationsByUuid}
        storageLocations={storageLocations}
        materialsByUuid={materialsByUuid}
        items={items}
      />
    </div>
  );
}
