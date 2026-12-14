/**
 * Logbook → Raw data (feature 059): every event the account holds,
 * newest first, a page at a time — filtered by kind and date range.
 * The list that used to live in Settings.
 */
import { useState } from 'react';
import { useLogbookEventPage } from '@/lib/api/insights';
import { useLogbookState, usePlaceNames } from '@/lib/api/logbook';
import { KIND_LABEL, KIND_SHORT, LOGBOOK_DAYS, LOGBOOK_KINDS, eventWords, type LogbookKind } from '@/lib/logbook';
import { LogbookOff } from '@/pages/LogbookInsights';
import styles from './LogbookPage.module.scss';

const PAGE_SIZE = 50;
const when = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

export function LogbookEvents() {
  const [kind, setKind] = useState<LogbookKind | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const { data: names = {} } = usePlaceNames();
  const { data: state, isPending: statePending } = useLogbookState();
  const { data, isPending, error } = useLogbookEventPage({
    kind,
    from: from || null,
    to: to || null,
    page,
    pageSize: PAGE_SIZE,
  });

  const anyFilter = kind !== null || from !== '' || to !== '';
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // a filter resets the page: page N of the old filter means nothing
  const filterAnd = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };
  const off = !isPending && !statePending && !state && total === 0 && !anyFilter;

  return (
    <section className={styles.card}>
      <div className={styles.head}>
        <h2 className={styles.section}>Raw data</h2>
      </div>
      <p className={styles.lead}>
        Every event the logbook holds for the last {LOGBOOK_DAYS} days, newest first. Item names are the
        game&rsquo;s own; times are UTC.
      </p>
      {off ? (
        <LogbookOff />
      ) : (
        <>
          <div className={styles.filterBar}>
            <span className={styles.filterLabel}>filter</span>
            <label className={styles.filterField}>
              kind
              <select
                className={styles.control}
                aria-label="Show events of kind"
                value={kind ?? ''}
                onChange={(e) => filterAnd(setKind)((e.target.value || null) as LogbookKind | null)}
              >
                <option value="">All events</option>
                {LOGBOOK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.filterField}>
              from
              <input className={styles.control} type="date" value={from} onChange={(e) => filterAnd(setFrom)(e.target.value)} />
            </label>
            <label className={styles.filterField}>
              to
              <input className={styles.control} type="date" value={to} onChange={(e) => filterAnd(setTo)(e.target.value)} />
            </label>
            {anyFilter && (
              <button
                type="button"
                className={styles.clearBtn}
                onClick={() => {
                  setKind(null);
                  setFrom('');
                  setTo('');
                  setPage(0);
                }}
              >
                clear
              </button>
            )}
            <span className={styles.pager}>
              <button type="button" className={styles.pagerBtn} aria-label="Newer" disabled={page <= 0} onClick={() => setPage(page - 1)}>
                ‹
              </button>
              {page + 1} / {pages}
              <button type="button" className={styles.pagerBtn} aria-label="Older" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                ›
              </button>
              <span className={styles.total}>{total.toLocaleString('en-US')} events</span>
            </span>
          </div>
          {error && <p className={styles.error}>{error.message}</p>}
          {isPending && <p className={styles.hint}>loading…</p>}
          {!isPending && total === 0 && <p className={styles.hint}>Nothing under these filters.</p>}
          {data && data.events.length > 0 && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>When (UTC)</th>
                  <th>Kind</th>
                  <th>What</th>
                </tr>
              </thead>
              <tbody>
                {data.events.map((e) => (
                  <tr key={e.id}>
                    <td className={styles.when}>{when(e.occurred_at)}</td>
                    <td className={styles.kind}>{KIND_SHORT[e.kind] ?? e.kind}</td>
                    <td className={styles.words}>{eventWords(e.kind, e.payload, names)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
