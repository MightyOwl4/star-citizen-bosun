import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useBlueprints, useItems, useMaterials, useMaterialUsage } from '@/lib/api/crafting';
import type { MaterialRow } from '@/types/crafting';
import styles from './MaterialsPage.module.scss';

const KINDS = ['all', 'raw_resource', 'refined', 'gem', 'component', 'unknown'] as const;

export function MaterialsPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [], isPending } = useMaterials(versionId);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: items = [] } = useItems(versionId);

  const [kind, setKind] = useState<(typeof KINDS)[number]>('all');
  const [selected, setSelected] = useState<MaterialRow | null>(null);

  const filtered = useMemo(
    () => materials.filter((m) => kind === 'all' || m.kind === kind),
    [materials, kind],
  );
  const outputName = useMemo(() => {
    const itemsByUuid = new Map(items.map((i) => [i.uuid, i.name]));
    return new Map(
      blueprints.map((bp) => [bp.uuid, itemsByUuid.get(bp.output_item_uuid) ?? '(unnamed)']),
    );
  }, [blueprints, items]);

  const { data: usage = [] } = useMaterialUsage(versionId, selected?.uuid ?? null);

  if (!version) {
    return <p className={styles.hint}>No dataset synced yet — run the data sync first.</p>;
  }

  return (
    <div className={styles.page}>
      <section>
        <div className={styles.filters}>
          {KINDS.map((k) => (
            <button
              key={k}
              className={k === kind ? styles.filterActive : styles.filter}
              onClick={() => setKind(k)}
            >
              {k.replace('_', ' ')}
            </button>
          ))}
        </div>
        {isPending && <p className={styles.hint}>loading materials…</p>}
        <ul className={styles.list}>
          {filtered.map((m) => (
            <li key={m.uuid}>
              <button
                className={m.uuid === selected?.uuid ? styles.rowActive : styles.row}
                onClick={() => setSelected(m)}
              >
                <span>{m.name}</span>
                <span className={styles.meta}>
                  {[m.kind.replace('_', ' '), m.tier && `T${m.tier}`].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selected && (
        <section className={styles.detail}>
          <h2 className={styles.title}>{selected.name}</h2>
          <p className={styles.meta}>
            {[
              selected.kind.replace('_', ' '),
              selected.tier && `tier ${selected.tier}`,
              `unit: ${selected.unit.toUpperCase()}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <h3 className={styles.section}>Used by {usage.length} recipe(s)</h3>
          <table className={styles.table}>
            <tbody>
              {usage.map((e) => (
                <tr key={`${e.blueprint_uuid}-${e.ordinal}`}>
                  <td>{outputName.get(e.blueprint_uuid) ?? e.blueprint_uuid}</td>
                  <td className={styles.num}>
                    {e.quantity} {e.unit === 'scu' ? 'SCU' : '×'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
