/**
 * Craft log (029): every craft, newest first, folded into batches in
 * the browser — the crafts of one wishlist entry, or the same recipe
 * at the same slot mix on the same day. A batch row shows the product,
 * quality achieved (the mix on hover), ×count, where, patch, when;
 * expand for the totals the recipe consumed at those qualities
 * (derived, never stored), a rumour-voiced aUEC figure, and the units
 * one by one — each undoable exactly or not at all.
 */
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { formatAuec } from '@/lib/auec';
import { useCraftLog, useUndoCraft, type CraftLogRow } from '@/lib/api/craftLog';
import {
  batchCrafts,
  craftIngredients,
  craftPatch,
  mixAverage,
  refundsFor,
  sumIngredients,
  withPatchBreaks,
  type CraftBatch,
} from '@/lib/craftLog';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { resolveBuyPrice, type PriceBook } from '@/lib/trade';
import type { ItemRow, LocationRow, MaterialRow, SlotOptionRow } from '@/types/crafting';
import styles from './CraftLogView.module.scss';

export function CraftLogView({
  itemsByUuid,
  materialsByUuid,
  locationsByUuid,
  options,
  book,
  buyUuids,
}: {
  itemsByUuid: Map<string, ItemRow>;
  materialsByUuid: Map<string, MaterialRow>;
  locationsByUuid: Map<string, LocationRow>;
  options: SlotOptionRow[];
  book: PriceBook;
  /** the price-book keys for a subject (gem item ↔ commodity bridge) */
  buyUuids: (uuid: string) => string[];
}) {
  const { data: rows = [], isPending } = useCraftLog();
  const undo = useUndoCraft();
  const [query, setQuery] = useState('');
  const [patch, setPatch] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [undoFor, setUndoFor] = useState<CraftLogRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameOf = (r: CraftLogRow) => itemsByUuid.get(r.item_uuid)?.name ?? '(unknown item)';
  const lines = (r: CraftLogRow) =>
    craftIngredients(r, options, materialsByUuid, (u) => itemsByUuid.get(u)?.name);
  const patches = useMemo(() => [...new Set(rows.map(craftPatch))], [rows]);

  const batches = useMemo(() => {
    let list = patch ? rows.filter((r) => craftPatch(r) === patch) : rows;
    if (query.trim()) {
      list = fuzzyFilter(
        query,
        list,
        (r) => [nameOf(r), ...craftIngredients(r, options, materialsByUuid).map((l) => l.name)].join(' '),
        Number.POSITIVE_INFINITY,
      );
    }
    return batchCrafts(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, patch, query, options, materialsByUuid, itemsByUuid]);

  const costOf = (b: CraftBatch): { total: number; unknown: boolean } => {
    let total = 0;
    let unknown = false;
    for (const l of sumIngredients(b.rows.map(lines))) {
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

  const whereOf = (r: CraftLogRow) =>
    r.location_uuid ? (locationsByUuid.get(r.location_uuid)?.name ?? '(unknown location)') : '—';
  const dateOf = (iso: string) => new Date(iso).toLocaleDateString();
  const unitCount = batches.reduce((a, b) => a + b.rows.length, 0);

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
        <span className={styles.count}>
          {unitCount} crafts · {batches.length} batches
        </span>
      </div>
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.rows}>
        {withPatchBreaks(batches.map((b) => ({ ...b, recorded_build: b.rows[0].recorded_build }))).map(
          ({ row: b, patchBreak }) => {
            const head = b.rows[0];
            const last = b.rows[b.rows.length - 1];
            const q = head.quality ?? mixAverage(head.slots);
            const mix = head.slots.map((s) => `slot ${s.ordinal + 1}: q${s.quality}`).join(' · ');
            const isOpen = open === b.key;
            const cost = isOpen ? costOf(b) : null;
            const when =
              dateOf(head.crafted_at) === dateOf(last.crafted_at)
                ? dateOf(head.crafted_at)
                : `${dateOf(last.crafted_at)} – ${dateOf(head.crafted_at)}`;
            const backfilled = b.rows.every((r) => r.backfilled);
            const untracked = b.rows.every((r) => !r.deducted && !r.backfilled);
            return (
              <Fragment key={b.key}>
                {patchBreak && <div className={styles.patchBreak}>{patchBreak}</div>}
                <div className={isOpen ? styles.rowOpen : styles.row}>
                  <button className={styles.rowMain} onClick={() => setOpen(isOpen ? null : b.key)}>
                    <span className={styles.nameCell}>
                      <Link
                        className={styles.name}
                        to={`/crafting/${head.blueprint_uuid}`}
                        // the configurator opens AT this craft's recorded
                        // mix — same preload as a Stash row's
                        state={{
                          unitQualities: head.slots.map((s) => [s.ordinal, s.quality]),
                          unitQuality: head.quality,
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {nameOf(head)}
                      </Link>
                      {b.rows.length > 1 && <span className={styles.times}>×{b.rows.length}</span>}
                    </span>
                    <span className={styles.q} title={mix || undefined}>
                      {q !== null ? `q${q}` : '—'}
                    </span>
                    <span className={styles.meta}>{whereOf(head)}</span>
                    <span className={styles.meta}>{craftPatch(head)}</span>
                    <span className={styles.meta}>
                      {when}
                      {backfilled && (
                        <span className={styles.est} title="reconstructed from the wishlist before the log existed">
                          {' '}
                          est.
                        </span>
                      )}
                      {untracked && (
                        <span className={styles.est} title="materials were not taken from the stash">
                          {' '}
                          untracked
                        </span>
                      )}
                    </span>
                  </button>
                  {isOpen && (
                    <div className={styles.detail}>
                      <table className={styles.table}>
                        <tbody>
                          {sumIngredients(b.rows.map(lines)).map((l) => (
                            <tr key={`${l.subjectUuid}:${l.quality}`}>
                              <td>{displayMaterialName(l.name)}</td>
                              <td className={styles.num}>q{l.quality}</td>
                              <td className={styles.num}>
                                {formatQty(l.quantity)} {l.unit === 'scu' ? 'SCU' : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className={styles.meta}>
                        {cost && cost.total > 0
                          ? `materials ≈ ${formatAuec(cost.total)} aUEC${cost.unknown ? ' (some unpriced)' : ''}`
                          : 'no price known for these materials'}
                      </p>
                      <ul className={styles.units}>
                        {b.rows.map((r) => (
                          <li key={r.id} className={styles.unit}>
                            <span className={styles.q} title={r.slots.map((s) => `slot ${s.ordinal + 1}: q${s.quality}`).join(' · ')}>
                              q{r.quality ?? mixAverage(r.slots) ?? '—'}
                            </span>
                            <span className={styles.meta}>
                              {new Date(r.crafted_at).toLocaleString()}
                              {r.backfilled && <span className={styles.est}> est.</span>}
                              {!r.deducted && !r.backfilled && <span className={styles.est}> untracked</span>}
                            </span>
                            {!r.backfilled && (
                              <button className={styles.ctlDanger} onClick={() => setUndoFor(r)}>
                                Undo…
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Fragment>
            );
          },
        )}
      </div>

      {undoFor && (
        <div className={styles.overlay} onClick={() => setUndoFor(null)}>
          <div className={styles.dialog} role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.dialogTitle}>Undo this craft?</h3>
            <p className={styles.dialogText}>
              One {nameOf(undoFor)} leaves the stash at {whereOf(undoFor)}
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
