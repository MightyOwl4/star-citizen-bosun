/**
 * Refinement log (Materials third tab): every captured refinery order,
 * newest first — paginated server-side, filterable by date range,
 * materials (any-of) and quality range. An order stays when ONE yield
 * matches; its other yields render subdued so the hit stands out. The
 * ledger's memory of what the refineries produced.
 */
import { useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useRefineryLog, yieldMatches } from '@/lib/api/refinery';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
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
  const [materials, setMaterials] = useState<string[]>([]);
  const [qMin, setQMin] = useState('');
  const [qMax, setQMax] = useState('');
  const [matQuery, setMatQuery] = useState('');

  // a blank or non-numeric bound is an open bound
  const bound = (v: string): number | null => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const filters = {
    materials,
    qMin: bound(qMin),
    qMax: bound(qMax),
  };
  const { data, isPending } = useRefineryLog({
    page,
    pageSize: PAGE_SIZE,
    from: from || null,
    to: to || null,
    ...filters,
  });
  const anyFilter = from !== '' || to !== '' || materials.length > 0 || filters.qMin !== null || filters.qMax !== null;
  const subduing = materials.length > 0 || filters.qMin !== null || filters.qMax !== null;

  const matName = (uuid: string) =>
    displayMaterialName(materialsByUuid.get(uuid)?.name ?? '(unknown)');
  const matHits = matQuery
    ? fuzzyFilter(
        matQuery,
        materialOptions.filter((m) => !materials.includes(m.uuid)),
        (m) => displayMaterialName(m.name),
        6,
      )
    : [];

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // filters reset pagination: page N of the old filter is meaningless
  const filterAnd = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };
  const clearAll = () => {
    setFrom('');
    setTo('');
    setMaterials([]);
    setQMin('');
    setQMax('');
    setMatQuery('');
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
        <label className={styles.filterField}>
          q
          <input
            className={styles.qInput}
            type="number"
            min={0}
            max={1000}
            placeholder="min"
            value={qMin}
            onChange={(e) => filterAnd(setQMin)(e.target.value)}
          />
          –
          <input
            className={styles.qInput}
            type="number"
            min={0}
            max={1000}
            placeholder="max"
            value={qMax}
            onChange={(e) => filterAnd(setQMax)(e.target.value)}
          />
        </label>
        {materials.map((uuid) => (
          <button
            key={uuid}
            className={styles.matChip}
            title="remove from filter"
            onClick={() => filterAnd(setMaterials)(materials.filter((u) => u !== uuid))}
          >
            {matName(uuid)} ✕
          </button>
        ))}
        <span className={styles.matPicker}>
          <Autocomplete
            placeholder="+ material…"
            query={matQuery}
            onQuery={setMatQuery}
            hits={matHits}
            keyOf={(m) => m.uuid}
            onPick={(m) => {
              filterAnd(setMaterials)([...materials, m.uuid]);
              setMatQuery('');
            }}
            renderHit={(m) => displayMaterialName(m.name)}
          />
        </span>
        {anyFilter && (
          <button className={styles.clearBtn} onClick={clearAll}>
            clear ✕
          </button>
        )}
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
          Nothing here{anyFilter ? ' under these filters' : ''} —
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
              <li
                key={i}
                className={
                  subduing && !yieldMatches(y, filters) ? styles.yieldRowDim : styles.yieldRow
                }
              >
                <span className={styles.yieldName}>{matName(y.material_uuid)}</span>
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
