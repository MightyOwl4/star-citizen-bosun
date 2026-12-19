/**
 * The public page of a STASH lens (050): a gear list instead of the
 * tier grid — item, type, quality, the crafted stats that make the
 * piece worth asking about, and how many. Names and types resolve
 * against the pinned catalog; the stats arrive as text in the payload
 * (never the slot qualities behind them). `?item=<uuid>&q=<quality>`
 * is the permalink to a line, as `?mat=` is to a materials cell.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { SharedLensPayload } from '@/lib/api/lensShare';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { pageLink } from '@/lib/pageLink';
import { SET_TYPE, stashTypeOf, statsText } from '@/lib/stashLens';
import type { ItemRow } from '@/types/crafting';
import styles from './SharedLensPage.module.scss';

type PayloadRow = SharedLensPayload['rows'][number];

interface Line {
  key: string;
  row: PayloadRow;
  name: string;
  type: string;
  subtype: string;
  /** 051: the pieces of a set line, named against the catalog */
  pieces: Array<{ name: string; quality: number | null; stats: string }> | null;
}

const lineKeyOf = (uuid: string, quality: number | null) => `${uuid}|${quality ?? ''}`;

export function SharedStashList({ rows, items }: { rows: PayloadRow[]; items: ItemRow[] }) {
  const [nameFilter, setNameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [qMin, setQMin] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const pointed = searchParams.get('item')
    ? lineKeyOf(searchParams.get('item')!, searchParams.get('q') === null ? null : Number(searchParams.get('q')))
    : null;

  const lines = useMemo<Line[]>(() => {
    const byUuid = new Map(items.map((i) => [i.uuid, i]));
    return rows
      .map((row) => {
        const key = lineKeyOf(row.subject_uuid, row.quality);
        // 051: a set line names itself and its pieces — the subject is
        // the owner's set, not a catalog item
        const set = row.stats?.set;
        if (set) {
          return {
            key,
            row,
            name: set.name,
            type: SET_TYPE,
            subtype: '—',
            pieces: set.pieces.map((p) => ({
              name: byUuid.get(p.item_uuid)?.name ?? '(unknown item)',
              quality: p.quality,
              stats: statsText(p.stats ?? null),
            })),
          };
        }
        const item = byUuid.get(row.subject_uuid);
        const t = stashTypeOf(item, null);
        return { key, row, name: item?.name ?? '(unknown item)', type: t.type, subtype: t.subtype, pieces: null };
      })
      .sort(
        (a, b) =>
          a.type.localeCompare(b.type) ||
          a.subtype.localeCompare(b.subtype) ||
          a.name.localeCompare(b.name) ||
          (b.row.quality ?? -1) - (a.row.quality ?? -1),
      );
  }, [rows, items]);

  const types = useMemo(() => [...new Set(lines.map((l) => l.type))].filter((t) => t !== '—').sort(), [lines]);
  const min = qMin === '' ? null : Number(qMin);
  const visible = lines.filter((l) => {
    // the line a link points at is never filtered away
    if (l.key === pointed) return true;
    // a set answers to its own name and to any of its pieces'
    if (
      nameFilter.trim() &&
      fuzzyScore(nameFilter, l.name) < WORD_START_SCORE &&
      !(l.pieces ?? []).some((p) => fuzzyScore(nameFilter, p.name) >= WORD_START_SCORE)
    )
      return false;
    if (typeFilter && l.type !== typeFilter) return false;
    if (min !== null && (l.row.quality === null || l.row.quality < min)) return false;
    return true;
  });

  const textOf = (l: Line): string => {
    const stats = l.pieces
      ? `set: ${l.pieces.map((p) => `${p.name}${p.quality !== null && p.quality !== l.row.quality ? ` q${p.quality}` : ''}`).join(', ')}`
      : statsText(l.row.stats ?? null);
    return `${l.name}${l.row.quality === null ? '' : ` q${l.row.quality}`} ×${formatQty(l.row.quantity)}${stats ? ` — ${stats}` : ''}`;
  };
  const flash = (what: string) => {
    setCopied(what);
    window.setTimeout(() => setCopied(null), 1600);
  };
  const copyAll = async () => {
    await navigator.clipboard.writeText(visible.map(textOf).join('\n'));
    flash('all');
  };
  const copyLink = async (l: Line) => {
    // the address bar becomes the permalink, then goes on the clipboard
    setSearchParams(
      (p) => {
        p.set('item', l.row.subject_uuid);
        if (l.row.quality === null) p.delete('q');
        else p.set('q', String(l.row.quality));
        return p;
      },
      { replace: true },
    );
    const url = new URL(pageLink());
    url.searchParams.set('item', l.row.subject_uuid);
    if (l.row.quality === null) url.searchParams.delete('q');
    else url.searchParams.set('q', String(l.row.quality));
    await navigator.clipboard.writeText(url.toString());
    flash(l.key);
  };
  const anyFilter = nameFilter !== '' || typeFilter !== '' || qMin !== '';

  return (
    <section>
      <div className={styles.filterBar}>
        <span className={styles.filterLabel}>filter</span>
        <input
          className={styles.stashSearch}
          placeholder="Item name…"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
        />
        {types.length > 1 && (
          <select
            className={styles.stashSelect}
            aria-label="item type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="">all types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <input
          className={styles.inputQ}
          placeholder="q ≥"
          inputMode="numeric"
          value={qMin}
          onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
        />
        {anyFilter && (
          <button
            className={styles.clearBtn}
            onClick={() => {
              setNameFilter('');
              setTypeFilter('');
              setQMin('');
            }}
          >
            clear ✕
          </button>
        )}
        <button
          className={styles.copyBtn}
          style={{ marginInlineStart: 'auto' }}
          disabled={visible.length === 0 || copied === 'all'}
          title="copy the listed gear as chat text"
          onClick={() => void copyAll()}
        >
          {copied === 'all' ? 'Copied ✓' : 'Copy'}
        </button>
      </div>

      {visible.length === 0 ? (
        <p className={styles.hint}>nothing matches the filters</p>
      ) : (
        <table className={styles.stashTable}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Type</th>
              <th>Quality</th>
              <th>Crafted stats</th>
              <th className={styles.stashNum}>Count</th>
              <th aria-label="link" />
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => (
              <tr key={l.key} className={l.key === pointed ? styles.stashRowPointed : undefined} data-line={l.key}>
                <td>{l.name}</td>
                <td className={styles.stashType}>
                  {l.type}
                  {l.subtype !== '—' && ` › ${l.subtype}`}
                </td>
                <td className={styles.stashQ}>
                  {l.row.quality === null ? (l.pieces ? 'mixed' : 'n/a') : `q${l.row.quality}`}
                </td>
                <td>
                  <div className={styles.stashStats}>
                  {l.pieces?.map((p, i) => (
                    <span key={i} className={styles.stashStat}>
                      {p.name}
                      {p.quality !== null && p.quality !== l.row.quality && ` q${p.quality}`}
                      {p.stats && ` — ${p.stats}`}
                    </span>
                  ))}
                  {l.row.stats?.prime && (
                    <strong className={styles.stashPrime}>
                      {l.row.stats.prime.pct} {l.row.stats.prime.name}
                    </strong>
                  )}
                  {(l.row.stats?.lines ?? [])
                    .filter((s) => s.name !== l.row.stats?.prime?.name)
                    .map((s) => (
                      <span key={s.name} className={styles.stashStat}>
                        {s.pct} {s.name}
                      </span>
                    ))}
                  </div>
                </td>
                <td className={styles.stashNum}>× {formatQty(l.row.quantity)}</td>
                <td className={styles.stashLinkCol}>
                  <button
                    className={styles.copyBtn}
                    disabled={copied === l.key}
                    title="copy a link that points at this line"
                    onClick={() => void copyLink(l)}
                  >
                    {copied === l.key ? 'Link copied ✓' : 'Link'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
