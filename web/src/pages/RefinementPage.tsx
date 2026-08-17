/**
 * Storage → Refinement log (020): the thin container for
 * RefinementLogView — fetches exactly what the view needs (the
 * mineral options come from the same aggregation the Materials tab
 * uses; TanStack dedupes the underlying queries).
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  useHoldings,
} from '@/lib/api/materials';
import { RefinementLogView } from './RefinementLogView';
import { StorageTabs } from './StorageTabs';
import styles from './RefinementPage.module.scss';

export function RefinementPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [] } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);

  const locationsByUuid = useMemo(() => new Map(locations.map((l) => [l.uuid, l])), [locations]);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const materialOptions = useMemo(
    () =>
      aggregateCraftingMaterials(holdings, materials, items, allTiers)
        .filter((r) => r.group === 'mineral')
        .map((r) => r.material),
    [holdings, materials, items, allTiers],
  );

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <StorageTabs />
      <RefinementLogView
        locationsByUuid={locationsByUuid}
        materialsByUuid={materialsByUuid}
        materialOptions={materialOptions}
      />
    </div>
  );
}
