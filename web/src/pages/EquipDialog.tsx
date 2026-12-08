/**
 * Equip dialog (027): two pools for one port — your stash (item
 * holdings that fit, with quality and where they sit) and the game
 * library (catalog items that fit, searchable). Picking from the stash
 * links the unit; picking from the library is loose.
 */
import { useEffect, useMemo, useState } from 'react';
import { useStashSets } from '@/lib/api/stashSets';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { lineKeyOf, setByLine } from '@/lib/stashSets';
import { catalogCandidates, stashCandidates, type SlotView } from '@/lib/loadout';
import type { ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';

/** "shield generator" or "module slot 1 of Arbor MH2" */
export function slotLabel(view: SlotView): string {
  const raw = view.slot.name.replace(/^hardpoint_/, '').replace(/^BONE_ItemPort_/, '').replace(/_/g, ' ');
  return raw ? raw[0].toUpperCase() + raw.slice(1) : view.slot.name;
}

export interface EquipPick {
  item?: ItemRow;
  /** set when drawn from the stash */
  holding?: HoldingRow;
  /** the unit is already on the ship — link it, move nothing */
  aboard?: boolean;
  /** put the hull's stock part back (030) */
  restoreStock?: boolean;
}

export function EquipDialog({
  placeId,
  view,
  holdings,
  items,
  itemsByUuid,
  locationNames,
  linksByHolding,
  busy,
  onPick,
  onClose,
  aboardLabel = 'already aboard',
  noun = 'port',
  tip = 'stash picks move the unit aboard and link it; library picks are loose — nothing tracked',
  swapsLinked = false,
}: {
  /** the place equipped units live at: a ship id, or the worn kit id (035) */
  placeId: string;
  view: SlotView;
  holdings: HoldingRow[];
  items: ItemRow[];
  itemsByUuid: Map<string, ItemRow>;
  locationNames: Map<string, string>;
  /** links per holding id across every loadout (fleet AND locker) */
  linksByHolding: ReadonlyMap<number, number>;
  busy: boolean;
  onPick: (pick: EquipPick) => Promise<void>;
  onClose: () => void;
  /** shown on units already at the place ("already worn" in the Locker) */
  aboardLabel?: string;
  noun?: string;
  tip?: string;
  /** equipping over a stash part is a swap (00093): the old unit
   * lands where the new one came from, so a pick with no origin —
   * stock, already at the place, the library — waits for an unequip */
  swapsLinked?: boolean;
}) {
  const [query, setQuery] = useState('');
  // 051: a stash pick that a set lists says so
  const { data: stashSets = [] } = useStashSets();
  const listedBy = useMemo(() => setByLine(stashSets), [stashSets]);
  const setOf = (h: HoldingRow): string | undefined =>
    h.item_uuid === null ? undefined : listedBy.get(lineKeyOf(h.item_uuid, h.quality))?.name;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fromStash = useMemo(
    () => stashCandidates(view.slot, holdings, itemsByUuid, placeId, linksByHolding),
    [view.slot, holdings, itemsByUuid, placeId, linksByHolding],
  );
  const library = useMemo(() => catalogCandidates(view.slot, items), [view.slot, items]);
  const hits = useMemo(
    () =>
      query.trim()
        ? fuzzyFilter(query, library, (i) => i.name, 12, WORD_START_SCORE)
        : library.slice(0, 12),
    [query, library],
  );

  // the stash part this pick would push off the port, if any
  const displaced = swapsLinked && view.equipped?.holdingId != null ? view.equipped : null;
  const noLanding = displaced ? `unequip the ${displaced.name} first — this pick has no place for it to land` : undefined;

  const pick = async (p: EquipPick) => {
    setError(null);
    try {
      await onPick(p);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>
            Equip · {slotLabel(view)}
          </h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {(view.slot.stock || view.slot.stockName) && view.equipped?.source !== 'stock' && (
          <section className={styles.section}>
            <h4 className={styles.sectionTitle}>Stock</h4>
            <ul className={styles.list}>
              <li>
                <button
                  className={styles.row}
                  disabled={busy || displaced !== null}
                  title={noLanding}
                  onClick={() => void pick({ restoreStock: true })}
                >
                  <span className={styles.rowName}>{view.slot.stock?.name ?? view.slot.stockName}</span>
                  <span className={styles.rowMeta}>
                    <span>the hull&apos;s default part — restore it</span>
                  </span>
                </button>
              </li>
            </ul>
          </section>
        )}

        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Your stash</h4>
          {fromStash.length === 0 ? (
            <p className={styles.empty}>nothing in your stash fits this {noun}</p>
          ) : (
            <ul className={styles.list}>
              {fromStash.map((c) => (
                <li key={c.holding.id}>
                  <button
                    className={styles.row}
                    disabled={busy || (displaced !== null && c.aboard)}
                    title={displaced && c.aboard ? noLanding : undefined}
                    onClick={() => void pick({ item: c.item, holding: c.holding, aboard: c.aboard })}
                  >
                    <span className={styles.rowName}>{c.item.name}</span>
                    <span className={styles.rowMeta}>
                      {c.holding.quality !== null && <span className={styles.q}>q{c.holding.quality}</span>}
                      {Number(c.holding.quantity) > 1 && <span>×{Number(c.holding.quantity)}</span>}
                      {setOf(c.holding) && (
                        <span title="a piece of this set — equipping it can leave a set incomplete (a set is a list, not a lock)">
                          set: {setOf(c.holding)}
                        </span>
                      )}
                      <span>{c.aboard ? aboardLabel : (locationNames.get(c.holding.location_uuid) ?? '(unknown location)')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Game library</h4>
          <input
            className={styles.search}
            placeholder={`search ${library.length} parts…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {library.length === 0 ? (
            <p className={styles.empty}>no catalog parts fit this {noun}</p>
          ) : (
            <ul className={styles.list}>
              {hits.map((i) => (
                <li key={i.uuid}>
                  <button
                    className={styles.row}
                    disabled={busy || displaced !== null}
                    title={noLanding}
                    onClick={() => void pick({ item: i })}
                  >
                    <span className={styles.rowName}>{i.name}</span>
                    <span className={styles.rowMeta}>
                      {i.size !== null && <span>S{i.size}</span>}
                      {i.grade && <span>grade {i.grade}</span>}
                      {i.classifier && <span>{i.classifier}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className={base.foot}>
          <span className={base.footLeft}>
            <span className={base.tip}>
              {displaced
                ? `a stash pick swaps: the ${displaced.name} lands where the new part came from. Picks with no origin (stock, library, ${aboardLabel}) have no such place — unequip first`
                : tip}
            </span>
          </span>
          {error && <span className={base.error}>{error}</span>}
        </footer>
      </div>
    </div>
  );
}
