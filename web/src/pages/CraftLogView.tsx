/**
 * Craft log (029): every craft, newest first — product, quality
 * achieved (average; the per-slot mix on hover), where, under which
 * patch, when. Expand a row for what the recipe consumed at those
 * qualities (derived, never stored) with a rumour-voiced aUEC figure.
 * Undo reverses a craft exactly or not at all; archived wishlist
 * entries group their crafts under a header with Restore.
 */
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { formatAuec } from '@/lib/auec';
import {
  useCraftLog,
  useRestoreWishlistEntry,
  useUndoCraft,
  type CraftLogRow,
} from '@/lib/api/craftLog';
import type { WishlistEntryRow } from '@/lib/api/wishlist';
import { craftIngredients, craftPatch, mixAverage, refundsFor, withPatchBreaks } from '@/lib/craftLog';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { resolveBuyPrice, type PriceBook } from '@/lib/trade';
import type { BlueprintRow, ItemRow, LocationRow, MaterialRow, SlotOptionRow } from '@/types/crafting';
import styles from './CraftLogView.module.scss';

export function CraftLogView({
  itemsByUuid,
  materialsByUuid,
  locationsByUuid,
  options,
  archivedEntries,
  book,
  buyUuids,
}: {
  itemsByUuid: Map<string, ItemRow>;
  materialsByUuid: Map<string, MaterialRow>;
  locationsByUuid: Map<string, LocationRow>;
  options: SlotOptionRow[];
  /** archived wishlist entries — their crafts group under a header */
  archivedEntries: WishlistEntryRow[];
  blueprints?: BlueprintRow[];
  book: PriceBook;
  /** the price-book keys for a subject (gem item ↔ commodity bridge) */
  buyUuids: (uuid: string) => string[];
}) {
  const { data: rows = [], isPending } = useCraftLog();
  const undo = useUndoCraft();
  const restore = useRestoreWishlistEntry();
  const [query, setQuery] = useState('');
  const [patch, setPatch] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [undoFor, setUndoFor] = useState<CraftLogRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameOf = (r: CraftLogRow) => itemsByUuid.get(r.item_uuid)?.name ?? '(unknown item)';
  const patches = useMemo(() => [...new Set(rows.map(craftPatch))], [rows]);
  const archivedById = useMemo(() => new Map(archivedEntries.map((e) => [e.id, e])), [archivedEntries]);

  const filtered = useMemo(() => {
    let list = patch ? rows.filter((r) => craftPatch(r) === patch) : rows;
    if (query.trim()) {
      list = fuzzyFilter(
        query,
        list,
        (r) => [nameOf(r), ...craftIngredients(r, options, materialsByUuid).map((l) => l.name)].join(' '),
        Number.POSITIVE_INFINITY,
      );
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, patch, query, options, materialsByUuid, itemsByUuid]);

  const lines = (r: CraftLogRow) =>
    craftIngredients(r, options, materialsByUuid, (u) => itemsByUuid.get(u)?.name);
  const costOf = (r: CraftLogRow): { total: number; unknown: boolean } => {
    let total = 0;
    let unknown = false;
    for (const l of lines(r)) {
      const p = resolveBuyPrice(book, buyUuids(l.subjectUuid), l.quality);
      if (p.unitPrice === null) unknown = true;
      else total += p.unitPrice * l.quantity;
    }
    return { total: Math.round(total), unknown };
  };

  const runUndo = (r: CraftLogRow) => {
    setError(null);
    undo.mutate(
      { logId: r.id, refunds: r.deducted ? refundsFor(lines(r), materialsByUuid) : [] },
      { onError: (e) => setError((e as Error).message) },
    );
    setUndoFor(null);
  };

  if (isPending) return <p className={styles.hint}>loading the log …</p>;
  if (rows.length === 0) {
    return (
      <p className={styles.hint}>
        No crafts logged yet. Every craft from the wishlist or the Stash lands here — with its
        quality mix and what it consumed.
      </p>
    );
  }

  // archived-entry headers: shown once, above the entry's first row in view
  const seenEntry = new Set<number>();

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          placeholder="filter by product or material…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {patches.length > 1 && (
          <span className={styles.chips}>
            {patches.map((p) => (
              <button
                key={p}
                className={patch === p ? styles.chipActive : styles.chip}
                onClick={() => setPatch(patch === p ? null : p)}
              >
                {p}
              </button>
            ))}
          </span>
        )}
        <span className={styles.count}>{filtered.length} crafts</span>
      </div>
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.rows}>
        {withPatchBreaks(filtered).map(({ row: r, patchBreak }) => {
          const entry = r.wishlist_entry_id !== null ? archivedById.get(r.wishlist_entry_id) : undefined;
          const header = entry && !seenEntry.has(entry.id) ? entry : null;
          if (header) seenEntry.add(header.id);
          const q = r.quality ?? mixAverage(r.slots);
          const mix = r.slots.map((s) => `slot ${s.ordinal + 1}: q${s.quality}`).join(' · ');
          const where = r.location_uuid ? (locationsByUuid.get(r.location_uuid)?.name ?? '(unknown location)') : '—';
          const isOpen = open === r.id;
          const cost = isOpen ? costOf(r) : null;
          return (
            <Fragment key={r.id}>
              {patchBreak && <div className={styles.patchBreak}>{patchBreak}</div>}
              {header && (
                <div className={styles.entryHead}>
                  <span>
                    archived wish · ×{header.count} {nameOf(r)}
                  </span>
                  <button
                    className={styles.ctl}
                    disabled={restore.isPending}
                    onClick={() => restore.mutate(header.id)}
                  >
                    Restore to wishlist
                  </button>
                </div>
              )}
              <div className={isOpen ? styles.rowOpen : styles.row}>
                <button className={styles.rowMain} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <Link className={styles.name} to={`/crafting/${r.blueprint_uuid}`} onClick={(e) => e.stopPropagation()}>
                    {nameOf(r)}
                  </Link>
                  <span className={styles.q} title={mix || undefined}>
                    {q !== null ? `q${q}` : '—'}
                  </span>
                  <span className={styles.meta}>{where}</span>
                  <span className={styles.meta}>{craftPatch(r)}</span>
                  <span className={styles.meta}>
                    {new Date(r.crafted_at).toLocaleDateString()}
                    {r.backfilled && <span className={styles.est} title="reconstructed from the wishlist before the log existed"> est.</span>}
                    {!r.deducted && !r.backfilled && <span className={styles.est} title="materials were not taken from the stash"> untracked</span>}
                  </span>
                </button>
                {isOpen && (
                  <div className={styles.detail}>
                    <table className={styles.table}>
                      <tbody>
                        {lines(r).map((l) => (
                          <tr key={l.ordinal}>
                            <td>{displayMaterialName(l.name)}</td>
                            <td className={styles.num}>q{l.quality}</td>
                            <td className={styles.num}>
                              {formatQty(l.quantity)} {l.unit === 'scu' ? 'SCU' : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className={styles.detailFoot}>
                      <span className={styles.meta}>
                        {cost && cost.total > 0
                          ? `materials ≈ ${formatAuec(cost.total)} aUEC${cost.unknown ? ' (some unpriced)' : ''}`
                          : 'no price known for these materials'}
                      </span>
                      {!r.backfilled && (
                        <button className={styles.ctlDanger} onClick={() => setUndoFor(r)}>
                          Undo craft…
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>

      {undoFor && (
        <div className={styles.overlay} onClick={() => setUndoFor(null)}>
          <div className={styles.dialog} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.dialogTitle}>Undo this craft?</h3>
            <p className={styles.dialogText}>
              One {nameOf(undoFor)} leaves the stash at{' '}
              {undoFor.location_uuid ? (locationsByUuid.get(undoFor.location_uuid)?.name ?? 'its location') : 'its location'}
              {undoFor.deducted
                ? ', its materials go back there at the recorded qualities'
                : ' (no materials to refund — none were taken)'}
              {undoFor.wishlist_entry_id !== null && ', and the wish counts one fewer crafted'}.
              Refused if the unit is no longer there.
            </p>
            <footer className={styles.dialogFoot}>
              <button className={styles.ctl} onClick={() => setUndoFor(null)}>
                Keep
              </button>
              <button className={styles.dangerBtn} disabled={undo.isPending} onClick={() => runUndo(undoFor)}>
                {undo.isPending ? 'Working…' : 'Undo craft'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
