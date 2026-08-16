/**
 * Refinement log (Materials third tab): every captured refinery order,
 * newest first — paginated server-side, filterable by date range and
 * material. The ledger's memory of what the refineries produced.
 */
import { useState } from 'react';
import { useRefineryLog } from '@/lib/api/refinery';
import { displayMaterialName } from '@/lib/elementCodes';
import { formatQty } from '@/lib/quantity';
import type { LocationRow, MaterialRow } from '@/types/crafting';
import styles from './RefinementLogView.module.scss';

const PAGE_SIZE = 20;

export function RefinementLogView({
  locationsByUuid,
  materialsByUuid,
  materialOptions,
}: {
  locationsByUuid: Map<string, LocationRow>;
  materialsByUuid: Map<string, MaterialRow>;
  materialOptions: MaterialRow[];
}) {
  const [page, setPage] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [materialUuid, setMaterialUuid] = useState('');

  const { data, isPending } = useRefineryLog({
    page,
    pageSize: PAGE_SIZE,
    from: from || null,
    to: to || null,
    materialUuid: materialUuid || null,
  });

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // filters reset pagination: page N of the old filter is meaningless
  const filterAnd = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(0);
  };

  return (
    <section className={styles.wrap}>
      <div className={styles.filterBar}>
        <span className={styles.filterLabel}>filter</span>
        <label className={styles.filterField}>
          from
          <input
            className={styles.dateInput}
            type="date"
            value={from}
            onChange={(e) => filterAnd(setFrom)(e.target.value)}
          />
        </label>
        <label className={styles.filterField}>
          to
          <input
            className={styles.dateInput}
            type="date"
            value={to}
            onChange={(e) => filterAnd(setTo)(e.target.value)}
          />
        </label>
        <select
          className={styles.materialSelect}
          value={materialUuid}
          onChange={(e) => filterAnd(setMaterialUuid)(e.target.value)}
        >
          <option value="">all materials</option>
          {materialOptions.map((m) => (
            <option key={m.uuid} value={m.uuid}>
              {displayMaterialName(m.name)}
            </option>
          ))}
        </select>
        <span className={styles.pager}>
          <button
            className={styles.pagerBtn}
            disabled={page <= 0}
            onClick={() => setPage(page - 1)}
          >
            ‹
          </button>
          {page + 1} / {pages}
          <button
            className={styles.pagerBtn}
            disabled={page >= pages - 1}
            onClick={() => setPage(page + 1)}
          >
            ›
          </button>
          <span className={styles.total}>{total} orders</span>
        </span>
      </div>

      {isPending && <p className={styles.hint}>loading refinement log…</p>}
      {!isPending && total === 0 && (
        <p className={styles.hint}>
          Nothing here{from || to || materialUuid ? ' under these filters' : ''} —
          refinery captures land in the log the moment the desktop app pushes them.
        </p>
      )}

      {data?.orders.map((o) => (
        <article key={o.id} className={styles.order}>
          <div className={styles.orderHead}>
            <time className={styles.orderDate} dateTime={o.captured_at}>
              {new Date(o.captured_at).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </time>
            <span className={styles.orderStation}>
              {locationsByUuid.get(o.location_uuid)?.name ?? '(unknown station)'}
            </span>
            <span className={styles.orderNo}>WO{o.order_number}</span>
            <span
              className={o.status === 'transferred' ? styles.statusDone : styles.statusLive}
            >
              {o.status}
            </span>
          </div>
          <ul className={styles.yields}>
            {o.yields.map((y, i) => (
              <li key={i} className={styles.yieldRow}>
                <span className={styles.yieldName}>
                  {displayMaterialName(
                    materialsByUuid.get(y.material_uuid)?.name ?? '(unknown)',
                  )}
                </span>
                <span className={styles.yieldQ}>q{y.quality}</span>
                <span className={styles.yieldQty}>
                  {formatQty(y.yield_cscu / 100)} SCU
                </span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
