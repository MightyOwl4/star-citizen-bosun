/**
 * A Stash set (051), made or managed: its name, the lines it lists and
 * where it stands. A set is a list — nothing here moves, reserves or
 * removes a unit. Breaking it up cuts the link and leaves every piece
 * in the Stash.
 */
import { useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import {
  useAddSetPiece,
  useCreateStashSet,
  useDeleteStashSet,
  useRemoveSetPiece,
  useRenameStashSet,
} from '@/lib/api/stashSets';
import { fuzzyFilter } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import type { StashRow } from '@/lib/stash';
import {
  lineKeyOf, setByLine, suggestSetName, uniqueSetName,
  type SetStanding, type StashSet, type StashSetPiece,
} from '@/lib/stashSets';
import styles from './StashPage.module.scss';

export const MAX_SET_PIECES = 12;

export function StashSetDialog({
  standing,
  sets,
  rows,
  placeName,
  onClose,
}: {
  /** the set being managed; null = a new one */
  standing: SetStanding | null;
  sets: readonly StashSet[];
  /** the Stash's piece rows (never set rows) — what can be listed */
  rows: readonly StashRow[];
  placeName: (uuid: string) => string;
  onClose: () => void;
}) {
  const existing = standing?.set ?? null;
  const [draft, setDraft] = useState<StashSetPiece[]>([]);
  const [name, setName] = useState(existing?.name ?? '');
  const [named, setNamed] = useState(existing !== null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useCreateStashSet();
  const rename = useRenameStashSet();
  const remove = useDeleteStashSet();
  const addPiece = useAddSetPiece();
  const removePiece = useRemoveSetPiece();
  const busy = create.isPending || rename.isPending || remove.isPending || addPiece.isPending || removePiece.isPending;

  const pieces = existing ? existing.pieces : draft;
  const rowByKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const listed = useMemo(() => setByLine(sets), [sets]);
  const label = (p: StashSetPiece) => {
    const row = rowByKey.get(lineKeyOf(p.itemUuid, p.quality));
    return `${row?.name ?? '(no longer held)'}${p.quality !== null ? ` q${p.quality}` : ''}`;
  };
  // a line can be added when no set lists it yet (one set per line)
  const hits = useMemo(() => {
    if (query.trim() === '') return [];
    const taken = new Set(pieces.map((p) => lineKeyOf(p.itemUuid, p.quality)));
    return fuzzyFilter(
      query,
      rows.filter((r) => !taken.has(r.key) && !listed.has(r.key)),
      (r) => r.name,
      8,
    );
  }, [query, rows, pieces, listed]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const add = (row: StashRow) => {
    setQuery('');
    const piece = { itemUuid: row.itemUuid, quality: row.quality };
    if (existing) return void run(() => addPiece.mutateAsync({ setId: existing.id, piece }));
    const next = [...draft, piece];
    setDraft(next);
    // the name follows the pieces until the owner types one
    if (!named) {
      setName(suggestSetName(next.map((p) => rowByKey.get(lineKeyOf(p.itemUuid, p.quality))?.name ?? '').filter(Boolean)));
    }
  };
  const drop = (piece: StashSetPiece) => {
    if (existing) return void run(() => removePiece.mutateAsync({ setId: existing.id, piece }));
    setDraft(draft.filter((p) => lineKeyOf(p.itemUuid, p.quality) !== lineKeyOf(piece.itemUuid, piece.quality)));
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={styles.dialogHeader}>
          <h4 className={styles.dialogTitle}>
            {existing ? 'Set' : 'New set'}
            <span className={styles.dialogMeta}> · a list of Stash lines, never a claim</span>
          </h4>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <label className={styles.setField}>
          <span className={styles.setLabel}>Name</span>
          <input
            className={styles.setInput}
            value={name}
            maxLength={80}
            placeholder="e.g. Morozov suit"
            onChange={(e) => {
              setName(e.target.value);
              setNamed(true);
            }}
            onBlur={() => {
              if (existing && name.trim() !== '' && name.trim() !== existing.name) {
                void run(() => rename.mutateAsync({ id: existing.id, name }));
              }
            }}
          />
        </label>

        <div className={styles.setLabel}>
          Pieces <span className={styles.dialogMeta}>one of each line makes a set</span>
        </div>
        {pieces.length === 0 && <p className={styles.hint}>Add the lines that belong together.</p>}
        {pieces.map((p) => (
          <div key={lineKeyOf(p.itemUuid, p.quality)} className={styles.locRow}>
            <span className={styles.locName}>{label(p)}</span>
            <button
              className={styles.listBtn}
              disabled={busy || (existing !== null && pieces.length <= 2)}
              title={
                existing !== null && pieces.length <= 2
                  ? 'a set lists at least two pieces — break it up instead'
                  : 'take this line out of the set (the piece stays in the Stash)'
              }
              onClick={() => drop(p)}
            >
              ✕
            </button>
          </div>
        ))}
        {pieces.length < MAX_SET_PIECES && (
          <Autocomplete
            placeholder="add a Stash line…"
            query={query}
            onQuery={setQuery}
            hits={hits}
            keyOf={(r) => r.key}
            renderHit={(r) => `${r.name}${r.quality !== null ? ` q${r.quality}` : ''} · × ${formatQty(r.count)}`}
            onPick={add}
          />
        )}

        {standing && (
          <>
            <div className={styles.setLabel}>
              Standing <span className={styles.dialogMeta}>complete where every piece is free at one place</span>
            </div>
            {standing.places.length === 0 && <p className={styles.hint}>No piece of this set is free anywhere.</p>}
            {standing.places.map((pl) => {
              const missing = standing.set.pieces.filter((_, i) => pl.have[i] <= pl.complete);
              return (
                <div key={pl.locationUuid} className={styles.locRow}>
                  <span className={styles.locName}>
                    {placeName(pl.locationUuid)}
                    {pl.complete === 0 && (
                      <span className={styles.locKit}>
                        {' · missing '}
                        {standing.set.pieces.filter((_, i) => pl.have[i] === 0).map(label).join(', ')}
                      </span>
                    )}
                    {pl.complete > 0 && missing.length < standing.set.pieces.length && (
                      <span className={styles.locKit}>
                        {' · next set needs '}
                        {missing.map(label).join(', ')}
                      </span>
                    )}
                    {pl.kit > 0 && <span className={styles.locKit}> · {formatQty(pl.kit)} with a kit piece</span>}
                  </span>
                  <span className={styles.locCount}>× {formatQty(pl.complete)}</span>
                </div>
              );
            })}
          </>
        )}

        {error && <p className={styles.setError}>{error}</p>}

        <div className={styles.setActions}>
          {existing ? (
            <button
              className={styles.transferBtn}
              disabled={busy}
              title="cut the link — every piece stays in the Stash"
              onClick={() => void run(async () => { await remove.mutateAsync(existing.id); onClose(); })}
            >
              Break up the set
            </button>
          ) : (
            <button
              className={styles.addBtn}
              disabled={busy || draft.length < 2 || name.trim() === ''}
              title={draft.length < 2 ? 'a set lists two or more pieces' : undefined}
              onClick={() =>
                void run(async () => {
                  await create.mutateAsync({ name: uniqueSetName(sets, name), pieces: draft });
                  onClose();
                })
              }
            >
              Create set
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
