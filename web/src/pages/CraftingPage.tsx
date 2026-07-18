import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useBlueprintEdges, useBlueprints, useItems, useMaterials } from '@/lib/api/crafting';
import { computeHaveNeed, useHoldings } from '@/lib/api/inventory';
import { fuzzyFilter } from '@/lib/fuzzy';
import type { BlueprintRow } from '@/types/crafting';
import styles from './CraftingPage.module.scss';

function craftTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function CraftingPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [], isPending: itemsPending } = useItems(versionId);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: materials = [] } = useMaterials(versionId);

  const [query, setQuery] = useState('');
  const [selectedBp, setSelectedBp] = useState<BlueprintRow | null>(null);

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const materialsByUuid = useMemo(
    () => new Map(materials.map((m) => [m.uuid, m])),
    [materials],
  );
  const searchable = useMemo(
    () =>
      blueprints.map((bp) => ({
        bp,
        name: itemsByUuid.get(bp.output_item_uuid)?.name ?? '(unnamed)',
      })),
    [blueprints, itemsByUuid],
  );
  const results = useMemo(
    () => fuzzyFilter(query, searchable, (e) => e.name),
    [query, searchable],
  );

  const { data: edges } = useBlueprintEdges(versionId, selectedBp?.uuid ?? null);
  const output = selectedBp ? itemsByUuid.get(selectedBp.output_item_uuid) : null;

  const { data: holdings = [] } = useHoldings();
  const haveNeed = useMemo(
    () => (edges ? computeHaveNeed(edges.ingredients, holdings, materials) : []),
    [edges, holdings, materials],
  );
  const haveNeedByOrdinal = useMemo(
    () => new Map(haveNeed.map((hn) => [hn.edge.ordinal, hn])),
    [haveNeed],
  );

  if (!version) {
    return <p className={styles.hint}>No dataset synced yet — run the data sync first.</p>;
  }

  return (
    <div className={styles.page}>
      <section className={styles.searchPane}>
        <input
          className={styles.search}
          placeholder="Search craftable items… (typos ok)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {itemsPending && <p className={styles.hint}>loading dataset…</p>}
        <ul className={styles.results}>
          {results.map(({ bp, name }) => (
            <li key={bp.uuid}>
              <button
                className={bp.uuid === selectedBp?.uuid ? styles.hitActive : styles.hit}
                onClick={() => setSelectedBp(bp)}
              >
                <span>{name}</span>
                <span className={styles.meta}>{craftTime(bp.craft_time_seconds)}</span>
              </button>
            </li>
          ))}
          {query && results.length === 0 && !itemsPending && (
            <li className={styles.hint}>nothing matches “{query}”</li>
          )}
        </ul>
      </section>

      {selectedBp && output && (
        <section className={styles.detail}>
          <header className={styles.detailHeader}>
            {output.image_url ? (
              <img className={styles.image} src={output.image_url} alt="" />
            ) : (
              <div className={styles.imagePlaceholder} aria-hidden>
                ∅
              </div>
            )}
            <div>
              <h2 className={styles.title}>{output.name}</h2>
              <p className={styles.meta}>
                {[output.type, output.sub_type, output.rarity && `rarity: ${output.rarity}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className={styles.meta}>
                craft time {craftTime(selectedBp.craft_time_seconds)} ·{' '}
                {selectedBp.is_available_by_default
                  ? 'blueprint available by default'
                  : `unlocked via ${selectedBp.unlocking_missions_count} mission(s)`}
              </p>
            </div>
          </header>

          <h3 className={styles.section}>Ingredients</h3>
          <table className={styles.table}>
            <tbody>
              {edges?.ingredients.map((e) => {
                const name =
                  e.kind === 'resource'
                    ? materialsByUuid.get(e.material_uuid ?? '')?.name
                    : itemsByUuid.get(e.item_uuid ?? '')?.name;
                const hn = haveNeedByOrdinal.get(e.ordinal);
                return (
                  <tr key={e.ordinal}>
                    <td>{name ?? '(unknown)'}</td>
                    <td className={styles.num}>
                      {e.quantity} {e.unit === 'scu' ? 'SCU' : '×'}
                    </td>
                    <td className={styles.haveNeed}>
                      {hn &&
                        (hn.missing === 0 ? (
                          <span className={styles.chipOk}>have {hn.have}</span>
                        ) : (
                          <span className={styles.chipMissing}>
                            need {hn.missing} more
                            {hn.refinableRaw > 0 && ` (+${hn.refinableRaw} raw)`}
                          </span>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {edges && edges.dismantleReturns.length > 0 && (
            <>
              <h3 className={styles.section}>Dismantle returns</h3>
              <table className={styles.table}>
                <tbody>
                  {edges.dismantleReturns.map((e) => {
                    const name =
                      e.kind === 'resource'
                        ? materialsByUuid.get(e.material_uuid ?? '')?.name
                        : itemsByUuid.get(e.item_uuid ?? '')?.name;
                    return (
                      <tr key={e.ordinal}>
                        <td>{name ?? '(unknown)'}</td>
                        <td className={styles.num}>
                          {e.quantity} {e.unit === 'scu' ? 'SCU' : '×'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </div>
  );
}
