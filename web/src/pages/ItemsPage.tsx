/**
 * Items (feature 012): the owned-item inventory — cherry-picked
 * valuable crafts and rare loot. Entries are precise (item, quality,
 * location, count); the table aggregates counts into the UEX quality
 * brackets so stage-2 pricing becomes a plain lookup.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useLocations, useVehicles } from '@/lib/api/crafting';
import { shipDisplayName, useFleet } from '@/lib/api/fleet';
import {
  useDeleteHolding,
  useHoldings,
  useSetHoldingQuantity,
} from '@/lib/api/materials';
import { isInventoryItem } from '@/lib/api/items';
import { FilterBar } from '@/components/FilterBar/FilterBar';
import { facetMatches, facetOptions, MISSING, type FacetDef } from '@/lib/facets';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { ITEM_BRACKETS, bracketFor } from '@/lib/itemBrackets';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow } from '@/types/crafting';
import { AddItemDialog } from './AddItemDialog';
import styles from './ItemsPage.module.scss';

interface ItemsRow {
  item: ItemRow;
  type: string;
  subtype: string;
  classifier: string;
  total: number;
  /** bracket key → count held in that band (all locations summed) */
  perBracket: Record<string, number>;
  /** concrete entries, best quality first */
  entries: HoldingRow[];
}

const FACETS: Array<FacetDef<ItemsRow>> = [
  { key: 'type', all: 'all types', get: (r) => r.type },
  { key: 'sub', all: 'all subtypes', get: (r) => r.subtype },
  { key: 'class', all: 'all classes', get: (r) => r.classifier },
];

// best first — the table leads with the money brackets
const BRACKETS_DESC = [...ITEM_BRACKETS].reverse();

export function ItemsPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: items = [] } = useItems(versionId);
  const { data: locations = [] } = useLocations(versionId);
  const { data: vehicles = [] } = useVehicles(versionId);
  const { data: fleet = [] } = useFleet();
  const { data: holdings = [], isPending } = useHoldings();
  const setQuantity = useSetHoldingQuantity();
  const removeEntry = useDeleteHolding();

  // filter state lives in the URL (same convention as the crafting
  // library) so back/refresh restores it
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('q') ?? '';
  const facetValues = useMemo(
    () => Object.fromEntries(FACETS.map((f) => [f.key, searchParams.get(f.key) ?? ''])),
    [searchParams],
  );
  const setParam = (key: string, v: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v) next.set(key, v);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  };

  const locationsByUuid = useMemo(
    () => new Map(locations.map((l) => [l.uuid, l])),
    [locations],
  );
  const storageLocations = useMemo(
    () => locations.filter((l) => l.has_storage && !l.name.includes('PLACEHOLDER')),
    [locations],
  );
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  // ships hold equipment (013): fleet ids appear as entry locations
  const shipsWithVehicles = useMemo(() => {
    const byUuid = new Map(vehicles.map((v) => [v.uuid, v]));
    return fleet.map((ship) => ({ ship, vehicle: byUuid.get(ship.vehicle_uuid) }));
  }, [fleet, vehicles]);
  const shipNameById = useMemo(
    () =>
      new Map(shipsWithVehicles.map(({ ship, vehicle }) => [ship.id, shipDisplayName(ship, vehicle)])),
    [shipsWithVehicles],
  );
  // pickable catalog: the Items context minus upstream dev artifacts
  const inventoryItems = useMemo(
    () =>
      items.filter(
        (i) =>
          isInventoryItem(i) && i.name !== '(unnamed)' && !i.name.includes('PLACEHOLDER'),
      ),
    [items],
  );

  const rows = useMemo<ItemsRow[]>(() => {
    const byItem = new Map<string, HoldingRow[]>();
    for (const h of holdings) {
      if (h.item_uuid === null) continue;
      const item = itemsByUuid.get(h.item_uuid);
      // gems are commodity-mapped: they belong to the Materials context
      if (!item || !isInventoryItem(item)) continue;
      const list = byItem.get(h.item_uuid) ?? [];
      list.push(h);
      byItem.set(h.item_uuid, list);
    }
    return [...byItem.entries()]
      .map(([uuid, entries]) => {
        const item = itemsByUuid.get(uuid)!;
        const perBracket: Record<string, number> = {};
        let total = 0;
        for (const h of entries) {
          const b = bracketFor(h.quality);
          perBracket[b.key] = (perBracket[b.key] ?? 0) + Number(h.quantity);
          total += Number(h.quantity);
        }
        entries.sort(
          (a, b) => (b.quality ?? 500) - (a.quality ?? 500) || a.id - b.id,
        );
        return {
          item,
          type: item.type_label ?? MISSING,
          subtype: item.sub_type_label ?? MISSING,
          classifier: item.classifier ?? MISSING,
          total,
          perBracket,
          entries,
        };
      })
      .sort((a, b) => a.item.name.localeCompare(b.item.name));
  }, [holdings, itemsByUuid]);

  const options = useMemo(() => facetOptions(rows, FACETS, facetValues), [rows, facetValues]);
  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (search.trim() && fuzzyScore(search, r.item.name) < WORD_START_SCORE) {
          return false;
        }
        return facetMatches(r, FACETS, facetValues);
      }),
    [rows, search, facetValues],
  );
  const anyActive = search !== '' || FACETS.some((f) => facetValues[f.key] !== '');

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (uuid: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  const [addOpen, setAddOpen] = useState(false);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  return (
    <div className={styles.page}>
      <div className={styles.actionsRow}>
        <Link
          className={styles.craftLink}
          to="/crafting"
          title="record a fabricator run from a blueprint's Craft button"
        >
          craft at the workbench ↗
        </Link>
        <button className={styles.addBtn} onClick={() => setAddOpen(true)}>
          + Add
        </button>
      </div>

      <FilterBar
        search={{ value: search, placeholder: 'Item name…', onChange: (v) => setParam('q', v) }}
        selects={FACETS.map((f) => ({
          key: f.key,
          all: f.all,
          options: options.get(f.key) ?? [],
          value: facetValues[f.key],
          onChange: (v) => setParam(f.key, v),
        }))}
        anyActive={anyActive}
        onClear={() => setSearchParams({}, { replace: true })}
        count={{ visible: visible.length, total: rows.length }}
      />

      {isPending && <p className={styles.hint}>loading items…</p>}
      {!isPending && rows.length === 0 && (
        <p className={styles.hint}>
          Nothing tracked yet. Items is for the cherry-picked stuff — valuable
          crafts headed for sale and rare loot, not every cheap common. Add
          finds with “+ Add”, or record a fabricator run from a blueprint&apos;s
          Craft button.
        </p>
      )}
      {!isPending && rows.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.nameCol}>Item</th>
                {BRACKETS_DESC.map((b) => (
                  <th
                    key={b.key}
                    className={b.key === 'b0' ? styles.lowCol : styles.bracketCol}
                  >
                    {b.label}
                  </th>
                ))}
                <th className={styles.totalCol}>Total</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <Fragment key={r.item.uuid}>
                  <tr className={styles.row} onClick={() => toggle(r.item.uuid)}>
                    <td className={styles.nameCol}>
                      <span className={styles.chev}>
                        {expanded.has(r.item.uuid) ? '▾' : '▸'}
                      </span>
                      {r.item.name}
                      <span className={styles.taxonomy}>
                        {[r.type, r.subtype].filter((v) => v !== MISSING).join(' · ')}
                      </span>
                    </td>
                    {BRACKETS_DESC.map((b) => {
                      const n = r.perBracket[b.key];
                      return (
                        <td
                          key={b.key}
                          className={b.key === 'b0' ? styles.lowCell : styles.countCell}
                        >
                          {n ? n : <span className={styles.na}>—</span>}
                        </td>
                      );
                    })}
                    <td className={styles.totalCell}>{r.total}</td>
                  </tr>
                  {expanded.has(r.item.uuid) &&
                    r.entries.map((h) => (
                      <tr key={h.id} className={styles.entryTr}>
                        <td colSpan={BRACKETS_DESC.length + 2}>
                          <div className={styles.entry}>
                            <span
                              className={styles.entryQ}
                              title={
                                h.quality === null
                                  ? 'unspecified quality — counted as the q500 loot default'
                                  : undefined
                              }
                            >
                              {h.quality !== null ? `q${h.quality}` : 'q?'}
                            </span>
                            <span className={styles.entryLoc}>
                              {locationsByUuid.get(h.location_uuid)?.name ??
                                shipNameById.get(h.location_uuid) ??
                                '(unknown location)'}
                            </span>
                            <span className={styles.entryTimes}>×</span>
                            <EntryQty
                              holding={h}
                              onCommit={(q) => setQuantity.mutate({ id: h.id, quantity: q })}
                            />
                            <button
                              className={styles.entryDel}
                              title="remove this entry"
                              onClick={() => removeEntry.mutate(h.id)}
                            >
                              ✕
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {addOpen && (
        <AddItemDialog
          items={inventoryItems}
          storageLocations={storageLocations}
          ships={shipsWithVehicles}
          recordedBuild={version.build}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  );
}

/** Inline count editor: commits a changed, valid value on blur/Enter,
 * otherwise snaps back to the stored quantity. */
function EntryQty({
  holding,
  onCommit,
}: {
  holding: HoldingRow;
  onCommit: (quantity: number) => void;
}) {
  const [val, setVal] = useState(String(Number(holding.quantity)));
  useEffect(() => {
    setVal(String(Number(holding.quantity)));
  }, [holding.quantity]);
  const commit = () => {
    const q = Number(val);
    if (!Number.isInteger(q) || q < 1 || q === Number(holding.quantity)) {
      setVal(String(Number(holding.quantity)));
      return;
    }
    onCommit(q);
  };
  return (
    <input
      className={styles.entryQty}
      inputMode="numeric"
      value={val}
      onChange={(e) => setVal(e.target.value.replace(/\D/g, ''))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
