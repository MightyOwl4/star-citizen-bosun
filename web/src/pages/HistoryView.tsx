/**
 * Storage → History (031, all kinds since 032): what happened to the
 * player's holdings — one line per change, newest first, with the
 * channel (why) as a chip, a link to the deal / transit / craft that
 * caused it, and the note left on a write-off. The kind switch narrows
 * to one storage shelf; nothing selected means all.
 */
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Segmented } from '@/components/Segmented/Segmented';
import type { Channel } from '@/lib/api/channel';
import { KIND_LABEL, KINDS, type HoldingKind } from '@/lib/holdingKind';
import {
  CHANNEL_LABEL,
  CHANNELS,
  filterHistory,
  refLabel,
  refPath,
  type HistoryRow,
} from '@/lib/history';
import { formatQty } from '@/lib/quantity';
import styles from './HistoryView.module.scss';

const CHIP_CLASS: Record<Channel, string> = {
  added: styles.chipNeutral,
  edited: styles.chipNeutral,
  deleted: styles.chipNeutral,
  trade: styles.chipTrade,
  transit: styles.chipTransit,
  craft: styles.chipCraft,
  uncraft: styles.chipCraft,
  patch: styles.chipPatch,
  equip: styles.chipEquip,
  lost: styles.chipLost,
};

export function HistoryView({ rows, isPending }: { rows: HistoryRow[]; isPending: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const item = searchParams.get('item');
  const kindParam = searchParams.get('kind');
  const kind = (KINDS as readonly string[]).includes(kindParam ?? '') ? (kindParam as HoldingKind) : null;
  const chParam = searchParams.get('ch');
  const channel = (CHANNELS as readonly string[]).includes(chParam ?? '') ? (chParam as Channel) : null;
  const query = searchParams.get('q') ?? '';
  const setParam = (key: string, value: string | null) => {
    const p = new URLSearchParams(searchParams);
    if (value) p.set(key, value);
    else p.delete(key);
    setSearchParams(p, { replace: true });
  };

  const filtered = useMemo(
    () => filterHistory(rows, { item, kind, channel, query }),
    [rows, item, kind, channel, query],
  );
  const itemName = item ? (rows.find((r) => r.itemUuid === item)?.name ?? null) : null;
  const lostCount = useMemo(() => rows.filter((r) => r.channel === 'lost').length, [rows]);

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>History</h3>
        <span className={styles.meta}>
          {filtered.length} of {rows.length} changes
        </span>
      </div>
      <div className={styles.filterBar}>
        <span className={styles.filterLabel}>filter</span>
        <Segmented
          options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          value={kind}
          onChange={(k) => setParam('kind', k)}
          allowEmpty
          ariaLabel="kind"
        />
        <input
          className={styles.search}
          type="search"
          placeholder="item, place, note…"
          aria-label="search history"
          value={query}
          onChange={(e) => setParam('q', e.target.value || null)}
        />
        <select
          className={styles.channelSelect}
          aria-label="channel"
          value={channel ?? ''}
          onChange={(e) => setParam('ch', e.target.value || null)}
        >
          <option value="">all channels</option>
          {CHANNELS.map((c) => (
            <option key={c} value={c}>
              {CHANNEL_LABEL[c]}
            </option>
          ))}
        </select>
        <button
          className={channel === 'lost' ? styles.quickActive : styles.quick}
          title="everything declared lost — the MIA list"
          onClick={() => setParam('ch', channel === 'lost' ? null : 'lost')}
        >
          Lost{lostCount > 0 && <span className={styles.quickCount}>{lostCount}</span>}
        </button>
        {itemName && (
          <button className={styles.itemChip} title="clear the item filter" onClick={() => setParam('item', null)}>
            {itemName} ✕
          </button>
        )}
      </div>

      {isPending ? (
        <p className={styles.hint}>loading…</p>
      ) : filtered.length === 0 ? (
        <p className={styles.hint}>
          {rows.length === 0 ? 'No changes on record yet.' : 'Nothing matches the filter.'}
        </p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.whenCol}>When</th>
                <th>What</th>
                <th>Location</th>
                <th className={styles.deltaCol}>Δ</th>
                <th>Channel</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className={styles.row}>
                  <td className={styles.whenCol} title={r.at}>
                    {formatWhen(r.at)}
                  </td>
                  <td>
                    {r.itemUuid !== null ? (
                      <button
                        className={styles.itemBtn}
                        title="only this item"
                        onClick={() => setParam('item', r.itemUuid)}
                      >
                        {r.name}
                      </button>
                    ) : (
                      r.name
                    )}
                    {r.quality !== null && <span className={styles.q}> q{r.quality}</span>}
                  </td>
                  <td>{r.place}</td>
                  <td className={styles.deltaCol}>
                    {r.delta === null ? (
                      <span className={styles.deltaZero}>·</span>
                    ) : (
                      <span className={r.delta > 0 ? styles.deltaPlus : styles.deltaMinus}>
                        {r.delta > 0 ? '+' : '−'}
                        {formatQty(Math.abs(r.delta))}
                        {r.unit === 'scu' ? ' SCU' : ''}
                      </span>
                    )}
                    {r.after !== null && r.delta !== null && (
                      <span className={styles.after}> → {formatQty(r.after)}</span>
                    )}
                  </td>
                  <td>
                    <span className={CHIP_CLASS[r.channel]}>{CHANNEL_LABEL[r.channel]}</span>
                    {r.ref && (
                      <Link className={styles.refLink} to={refPath(r.ref)} title={`open the ${r.ref.kind}`}>
                        {refLabel(r.ref)}
                      </Link>
                    )}
                  </td>
                  <td className={styles.noteCol}>{r.note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
