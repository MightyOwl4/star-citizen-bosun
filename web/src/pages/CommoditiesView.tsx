/**
 * Commodities table (023): one row per commodity, NO quality anywhere —
 * the tier split that structures Materials is senseless for flat
 * stock. Location-first instead: each row shows its own locations as
 * fixed-width cells, busiest first, folding past LOCATION_CELL_CAP
 * into an "and X SCU at Y other locations" tail; Total next-to-last;
 * the pin opens the full per-location list.
 */
import { useState } from 'react';
import {
  splitLocationCells,
  LOCATION_CELL_CAP,
  type CommodityStockRow,
} from '@/lib/commodities';
import { displayMaterialName } from '@/lib/elementCodes';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';
import { PencilIcon } from '@/components/Icons/Icons';
import { formatQty } from '@/lib/quantity';
import type { LocationRow } from '@/types/crafting';
import styles from './CommoditiesView.module.scss';

/** the unit word as the 'verse says it — SCU cargo or counted pieces */
const unitLabel = (unit: 'scu' | 'count') => (unit === 'count' ? 'pcs' : 'SCU');

function PinIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round">
        <path d="M50,14 C66,14 77,26 77,40 C77,56 50,74 50,74 C50,74 23,56 23,40 C23,26 34,14 50,14 Z" />
        <circle cx="50" cy="39" r="9" />
        <path d="M26,88 H74" />
      </g>
    </svg>
  );
}

function LocationsDialog({
  row,
  locationsByUuid,
  onClose,
}: {
  row: CommodityStockRow;
  locationsByUuid: Map<string, LocationRow>;
  onClose: () => void;
}) {
  const name = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown location)';
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.dialogHeader}>
          <h4 className={styles.dialogTitle}>
            {displayMaterialName(row.material.name)}
            <span className={styles.dialogMeta}> · by location</span>
          </h4>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        {/* perLocation already carries the row's own qty-desc order */}
        {row.perLocation.map((c) => (
          <div key={c.locationUuid} className={styles.locRow}>
            <span className={styles.locName}>{name(c.locationUuid)}</span>
            <span className={styles.locCount}>
              {formatQty(c.quantity)} {unitLabel(row.unit)}
            </span>
          </div>
        ))}
        <div className={styles.dialogTotal}>
          <span>total</span>
          <span className={styles.locCount}>
            {formatQty(row.total)} {unitLabel(row.unit)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CommoditiesView({
  rows,
  locationsByUuid,
}: {
  rows: CommodityStockRow[];
  locationsByUuid: Map<string, LocationRow>;
}) {
  const [dialogRow, setDialogRow] = useState<CommodityStockRow | null>(null);
  const [editRow, setEditRow] = useState<CommodityStockRow | null>(null);
  const name = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown location)';

  return (
    <>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.nameCol}>Commodity</th>
              <th colSpan={LOCATION_CELL_CAP + 1} className={styles.locHead}>
                by location · busiest first
              </th>
              <th className={styles.totalCol}>Total</th>
              <th className={styles.actionsCol} aria-label="actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const { shown, restQty, restCount } = splitLocationCells(r.perLocation);
              return (
                <tr key={r.material.uuid} className={styles.row}>
                  <td className={styles.nameCol}>{displayMaterialName(r.material.name)}</td>
                  {Array.from({ length: LOCATION_CELL_CAP }, (_, i) => {
                    const cell = shown[i];
                    return (
                      <td key={i} className={styles.locCol}>
                        {cell && (
                          <>
                            <span className={styles.cellLoc} title={name(cell.locationUuid)}>
                              {name(cell.locationUuid)}
                            </span>
                            <span className={styles.cellQty}>{formatQty(cell.quantity)}</span>
                          </>
                        )}
                      </td>
                    );
                  })}
                  <td className={styles.tailCol}>
                    {restCount > 0 &&
                      `and ${formatQty(restQty)} ${unitLabel(r.unit)} at ${restCount} other location${
                        restCount === 1 ? '' : 's'
                      }`}
                  </td>
                  <td className={styles.totalCol}>
                    {r.total > 0 ? (
                      <>
                        {formatQty(r.total)}
                        <span className={styles.unit}> {unitLabel(r.unit)}</span>
                      </>
                    ) : (
                      <span className={styles.none}>—</span>
                    )}
                  </td>
                  <td className={styles.actionsCol}>
                    <button
                      className={styles.listBtn}
                      title="stock per location"
                      disabled={r.perLocation.length === 0}
                      onClick={() => setDialogRow(r)}
                    >
                      <PinIcon />
                    </button>
                    <button
                      className={styles.listBtn}
                      title="edit holdings"
                      disabled={r.entries.length === 0}
                      onClick={() => setEditRow(r)}
                    >
                      <PencilIcon size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {dialogRow && (
        <LocationsDialog
          row={dialogRow}
          locationsByUuid={locationsByUuid}
          onClose={() => setDialogRow(null)}
        />
      )}
      {editRow && (
        <EditHoldingsDialog
          title={displayMaterialName(editRow.material.name)}
          holdings={[...(rows.find((r) => r.material.uuid === editRow.material.uuid) ?? editRow).entries]
            .sort((a, b) => (b.quality ?? -1) - (a.quality ?? -1) || name(a.locationUuid).localeCompare(name(b.locationUuid)))
            .map((e) => ({
            id: e.holdingId,
            item: displayMaterialName(editRow.material.name), place: name(e.locationUuid), quantity: e.quantity, quality: e.quality, unit: editRow.unit,
          }))}
          onClose={() => setEditRow(null)}
        />
      )}
    </>
  );
}
