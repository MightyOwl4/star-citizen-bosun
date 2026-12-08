/**
 * The org Stash tab (050): the gear shelf of the pool — what the
 * members' stash lenses let out, pooled by item × quality × crafted
 * stats, with who holds how many and how fresh the claim is.
 * View-only by decision: no pledging, no custody — the org sees the
 * gear and asks the member. Stats arrive as text with the row; the
 * slot qualities behind them never leave their owner.
 */
import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems } from '@/lib/api/crafting';
import type { OrgContributionRow, OrgMemberRow } from '@/lib/api/orgs';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { SET_TYPE, stashTypeOf, statsText, type SharedItemStats } from '@/lib/stashLens';
import shared from './SharedLensPage.module.scss';
import styles from './OrgPage.module.scss';

interface PoolLine {
  key: string;
  itemUuid: string;
  name: string;
  type: string;
  subtype: string;
  quality: number | null;
  stats: SharedItemStats | null;
  total: number;
  holders: Array<{ memberId: number; handle: string; quantity: number }>;
  asOf: string;
}

const fmtWhen = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** pooled lines: one per item × quality × stats text (two members'
 * pieces of one quality may still be different rolls). 051: a set line
 * is its member's own subject, so sets never pool across members —
 * two halves are not a suit. */
export function poolStash(
  contributions: readonly OrgContributionRow[],
  handleOf: (memberId: number, userId: string) => string,
  describe: (itemUuid: string, stats: SharedItemStats | null) => { name: string; type: string; subtype: string },
): PoolLine[] {
  const by = new Map<string, PoolLine>();
  for (const c of contributions) {
    const key = `${c.subject_uuid}|${c.quality ?? ''}|${statsText(c.stats ?? null)}`;
    let line = by.get(key);
    if (!line) {
      line = {
        key,
        itemUuid: c.subject_uuid,
        ...describe(c.subject_uuid, c.stats ?? null),
        quality: c.quality,
        stats: c.stats ?? null,
        total: 0,
        holders: [],
        asOf: '',
      };
      by.set(key, line);
    }
    const quantity = Number(c.quantity);
    line.total += quantity;
    line.holders.push({ memberId: c.member_id, handle: handleOf(c.member_id, c.user_id), quantity });
    if (c.updated_at > line.asOf) line.asOf = c.updated_at;
  }
  return [...by.values()].sort(
    (a, b) =>
      a.type.localeCompare(b.type) ||
      a.subtype.localeCompare(b.subtype) ||
      a.name.localeCompare(b.name) ||
      (b.quality ?? -1) - (a.quality ?? -1),
  );
}

export function OrgStash({
  contributions,
  members,
}: {
  /** the `items` shelf only */
  contributions: OrgContributionRow[];
  members: OrgMemberRow[];
}) {
  const { selected: version } = useGameVersion();
  const { data: items = [] } = useItems(version?.id ?? null);
  const [nameFilter, setNameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [memberFilter, setMemberFilter] = useState('');
  const [qMin, setQMin] = useState('');

  const contributors = members.filter((m) => m.stash_lens_id != null);
  const lines = useMemo(() => {
    const byUuid = new Map(items.map((i) => [i.uuid, i]));
    const handles = new Map(members.map((m) => [m.id, m.handle]));
    return poolStash(
      memberFilter === '' ? contributions : contributions.filter((c) => c.member_id === Number(memberFilter)),
      (memberId, userId) => handles.get(memberId) ?? userId.slice(0, 8),
      (uuid, stats) => {
        if (stats?.set) return { name: stats.set.name, type: SET_TYPE, subtype: '—' };
        const item = byUuid.get(uuid);
        return { name: item?.name ?? '(unknown item)', ...stashTypeOf(item, null) };
      },
    );
  }, [contributions, members, items, memberFilter]);
  const itemName = useMemo(() => {
    const byUuid = new Map(items.map((i) => [i.uuid, i.name]));
    return (uuid: string) => byUuid.get(uuid) ?? '(unknown item)';
  }, [items]);

  const types = useMemo(() => [...new Set(lines.map((l) => l.type))].filter((t) => t !== '—').sort(), [lines]);
  const min = qMin === '' ? null : Number(qMin);
  const visible = lines.filter((l) => {
    if (
      nameFilter.trim() &&
      fuzzyScore(nameFilter, l.name) < WORD_START_SCORE &&
      !(l.stats?.set?.pieces ?? []).some((p) => fuzzyScore(nameFilter, itemName(p.item_uuid)) >= WORD_START_SCORE)
    )
      return false;
    if (typeFilter && l.type !== typeFilter) return false;
    if (min !== null && (l.quality === null || l.quality < min)) return false;
    return true;
  });
  const anyFilter = nameFilter !== '' || typeFilter !== '' || memberFilter !== '' || qMin !== '';

  if (contributions.length === 0) {
    return (
      <section className={styles.section}>
        <p className={styles.hint}>
          No gear in the pool yet. A member who attaches a stash lens shows here the pieces it
          lets out — free pieces only, never what is mounted or worn.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.section}>
      <div className={shared.filterBar}>
        <span className={shared.filterLabel}>filter</span>
        <input
          className={shared.stashSearch}
          placeholder="Item name…"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
        />
        {types.length > 1 && (
          <select
            className={shared.stashSelect}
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
        {contributors.length > 1 && (
          <select
            className={shared.stashSelect}
            aria-label="member"
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
          >
            <option value="">all members</option>
            {contributors.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.handle ?? m.user_id.slice(0, 8)}
              </option>
            ))}
          </select>
        )}
        <input
          className={shared.inputQ}
          placeholder="q ≥"
          inputMode="numeric"
          value={qMin}
          onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
        />
        {anyFilter && (
          <button
            className={shared.clearBtn}
            onClick={() => {
              setNameFilter('');
              setTypeFilter('');
              setMemberFilter('');
              setQMin('');
            }}
          >
            clear ✕
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <p className={styles.hint}>nothing matches the filters</p>
      ) : (
        <table className={shared.stashTable}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Type</th>
              <th>Quality</th>
              <th>Crafted stats</th>
              <th className={shared.stashNum}>Count</th>
              <th>Held by</th>
              <th title="the newest pool write behind this line">Updated</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => (
              <tr key={l.key} data-line={l.key}>
                <td>{l.name}</td>
                <td className={shared.stashType}>
                  {l.type}
                  {l.subtype !== '—' && ` › ${l.subtype}`}
                </td>
                <td className={shared.stashQ}>
                  {l.quality === null ? (l.stats?.set ? 'mixed' : 'n/a') : `q${l.quality}`}
                </td>
                <td>
                  <div className={shared.stashStats}>
                    {l.stats?.set?.pieces.map((p, i) => (
                      <span key={i} className={shared.stashStat}>
                        {itemName(p.item_uuid)}
                        {p.quality !== null && p.quality !== l.quality && ` q${p.quality}`}
                      </span>
                    ))}
                    {l.stats?.prime && (
                      <strong className={shared.stashPrime}>
                        {l.stats.prime.pct} {l.stats.prime.name}
                      </strong>
                    )}
                    {(l.stats?.lines ?? [])
                      .filter((s) => s.name !== l.stats?.prime?.name)
                      .map((s) => (
                        <span key={s.name} className={shared.stashStat}>
                          {s.pct} {s.name}
                        </span>
                      ))}
                  </div>
                </td>
                <td className={shared.stashNum}>× {formatQty(l.total)}</td>
                <td className={shared.stashType}>
                  {l.holders.map((h) => (l.holders.length === 1 ? h.handle : `${h.handle} ×${formatQty(h.quantity)}`)).join(', ')}
                </td>
                <td className={shared.stashType}>{l.asOf === '' ? '—' : fmtWhen(l.asOf)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
