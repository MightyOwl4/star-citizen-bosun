import { useState } from 'react';
import type { CraftingMaterialRow } from '@/lib/api/inventory';
import type { LocationRow } from '@/types/crafting';
import styles from './CraftingMaterialsView.module.scss';

/**
 * The "do I have THAT?" table (002b): ship & hand mineables with
 * per-tier quantities aggregated across all locations. Location detail
 * only on expansion — the second question, not the first.
 */
export function CraftingMaterialsView({
  rows,
  locationsByUuid,
}: {
  rows: CraftingMaterialRow[];
  locationsByUuid: Map<string, LocationRow>;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const groups: Array<{ key: 'mineral' | 'hand'; title: string }> = [
    { key: 'mineral', title: 'Minerals (refined ship-mining output)' },
    { key: 'hand', title: 'Harvestables (hand & ROC)' },
  ];

  return (
    <div>
      {groups.map((g) => {
        const groupRows = rows.filter((r) => r.group === g.key);
        if (groupRows.length === 0) return null;
        return (
          <section key={g.key} className={styles.group}>
            <h3 className={styles.groupTitle}>{g.title}</h3>
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.matCol}>Material</th>
                    {Array.from({ length: 8 }, (_, i) => (
                      <th key={i} className={styles.tierCol}>
                        T{i}
                      </th>
                    ))}
                    <th className={styles.tierCol}>n/a</th>
                    <th className={styles.totalCol}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {groupRows.map((r) => (
                    <RowBlock
                      key={r.material.uuid}
                      row={r}
                      expanded={expanded === r.material.uuid}
                      onToggle={() =>
                        setExpanded(expanded === r.material.uuid ? null : r.material.uuid)
                      }
                      locationsByUuid={locationsByUuid}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function RowBlock({
  row,
  expanded,
  onToggle,
  locationsByUuid,
}: {
  row: CraftingMaterialRow;
  expanded: boolean;
  onToggle: () => void;
  locationsByUuid: Map<string, LocationRow>;
}) {
  const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
  return (
    <>
      <tr
        className={row.total > 0 ? styles.row : styles.rowEmpty}
        onClick={onToggle}
      >
        <td className={styles.matCol}>{row.material.name}</td>
        {row.perTier.map((cell, i) => (
          <td key={i} className={styles.cell}>
            {cell ? (
              <>
                <span className={styles.qty}>{cell.quantity}</span>
                {cell.qualityValue !== null && (
                  <span className={styles.q}>q{cell.qualityValue}</span>
                )}
              </>
            ) : (
              <span className={styles.zero}>·</span>
            )}
          </td>
        ))}
        <td className={styles.cell}>
          {row.unspecified > 0 ? (
            <span className={styles.qty}>{row.unspecified}</span>
          ) : (
            <span className={styles.zero}>·</span>
          )}
        </td>
        <td className={styles.total}>
          {row.total > 0 ? `${row.total} ${unitLabel}` : '—'}
        </td>
      </tr>
      {expanded && row.entries.length > 0 && (
        <tr className={styles.detailRow}>
          <td colSpan={11}>
            <div className={styles.detail}>
              {row.entries.map((e) => (
                <span key={e.holdingId} className={styles.detailEntry}>
                  {locationsByUuid.get(e.locationUuid)?.name ?? '(unknown location)'}
                  {e.quality !== null && <span className={styles.q}> q{e.quality}</span>}
                  {' — '}
                  {e.quantity} {unitLabel}
                </span>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
