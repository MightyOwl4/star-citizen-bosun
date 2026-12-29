import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ElementCard } from '@/components/ElementTile/ElementCard';
import { BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';
import { LockIcon, PencilIcon } from '@/components/Icons/Icons';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { TierTable, type TierCell, type TierTableRow } from '@/components/TierTable/TierTable';
import { useHoldingBoxes, type BoxesByHolding } from '@/lib/api/boxes';
import type { CraftingMaterialRow } from '@/lib/api/materials';
import { boxesNote, isStale, toSpec } from '@/lib/boxes';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { freeOf } from '@/lib/freeOf';
import { resolveScanSignature } from '@/lib/scanSignatures';
import { tierIndexFor, tierTitle } from '@/lib/quality';
import { formatQty, round3 } from '@/lib/quantity';
import type { LocationRow, MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';
import styles from './CraftingMaterialsView.module.scss';

/**
 * The "do I have THAT?" table (002b): ship & hand mineables with
 * per-tier quantities aggregated across all locations. The second
 * question — "where?" — lives behind the per-row list button: the same
 * tier grid, but with locations as rows. Note: quantities recorded
 * without a quality still count into totals (the add form will become
 * strict later).
 */
export function CraftingMaterialsView({
  rows,
  locationsByUuid,
  materials,
  allTiers,
  onCellClick,
  aside,
}: {
  rows: CraftingMaterialRow[];
  locationsByUuid: Map<string, LocationRow>;
  materials: MaterialRow[];
  allTiers: QualityTierRow[];
  /** org inventory (022): populated cells open a per-member breakdown */
  onCellClick?: (row: CraftingMaterialRow, tier: number) => void;
  /** rides the FIRST group's title line, right end (the Materials
   * page's lens picker) — rendered alone when no group has rows */
  aside?: ReactNode;
}) {
  const [dialogRow, setDialogRow] = useState<CraftingMaterialRow | null>(null);
  // box rows (042) ride the tier cells as hover text + stale marks
  const boxes = useHoldingBoxes().data;
  const name = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown location)';
  const [editRow, setEditRow] = useState<CraftingMaterialRow | null>(null);
  // 043: a held cell opens the claims dialog — boxes and what the
  // plans pin, per holding; tier null from the Total column
  const [claims, setClaims] = useState<{ row: CraftingMaterialRow; tier: number | null } | null>(null);
  const [cardMaterial, setCardMaterial] = useState<MaterialRow | null>(null);
  // a dialog keeps only WHICH row it opened on; the row itself is
  // re-read every render so a refetch under an open dialog (a box
  // scan landing while it is up) moves the held number together with
  // the boxes query instead of showing yesterday's quantity "over" by
  // today's boxes
  const liveRow = (snap: CraftingMaterialRow) => rows.find((r) => r.material.uuid === snap.material.uuid) ?? snap;
  // refined uuid → its raw ore form (mining scalars live there)
  const rawByRefined = useMemo(
    () =>
      new Map(
        materials
          .filter((m) => m.refines_to_uuid !== null)
          .map((m) => [m.refines_to_uuid!, m]),
      ),
    [materials],
  );
  const cardRaw = cardMaterial ? (rawByRefined.get(cardMaterial.uuid) ?? null) : null;
  const cardTiers = useMemo(
    () =>
      cardMaterial
        ? allTiers.filter(
            (t) =>
              t.material_uuid === cardMaterial.uuid ||
              (cardRaw !== null && t.material_uuid === cardRaw.uuid),
          )
        : [],
    [allTiers, cardMaterial, cardRaw],
  );
  const groups: Array<{ key: 'mineral' | 'hand'; title: string }> = [
    { key: 'mineral', title: 'Minerals (refined ship-mining output)' },
    { key: 'hand', title: 'Harvestables (hand & ROC)' },
  ];

  const firstVisible = groups.find((g) => rows.some((r) => r.group === g.key))?.key;

  return (
    <div>
      {/* nothing to table (empty lens view, hard filter) — the aside
          must stay reachable or the lens can't be toggled back off */}
      {firstVisible === undefined && aside !== undefined && (
        <div className={styles.groupTitleRow}>{aside}</div>
      )}
      {groups.map((g) => {
        const groupRows = rows.filter((r) => r.group === g.key);
        if (groupRows.length === 0) return null;
        return (
          <section key={g.key} className={styles.group}>
            <div className={styles.groupTitleRow}>
              <h3 className={styles.groupTitle}>{g.title}</h3>
              {g.key === firstVisible && aside}
            </div>
            <TierTable
              headerLabel="Material"
              headerLabelCompact="Mat."
              onCellClick={(row, tier) => {
                const r = groupRows.find((x) => x.material.uuid === row.key);
                if (!r) return;
                // the page may own the cell click (org inventory's
                // per-member breakdown); otherwise it is the claims dialog
                if (onCellClick) onCellClick(r, tier);
                else if (r.entries.length > 0) setClaims({ row: r, tier });
              }}
              onTotalClick={
                onCellClick
                  ? undefined
                  : (row) => {
                      const r = groupRows.find((x) => x.material.uuid === row.key);
                      if (r && r.entries.length > 0) setClaims({ row: r, tier: null });
                    }
              }
              rows={groupRows.map((r) => ({
                key: r.material.uuid,
                header: (
                  <MaterialHeader
                    material={r.material}
                    onOpenCard={() => setCardMaterial(r.material)}
                  />
                ),
                perTier: withBoxes(r.perTier, r.entries, boxes, name, r.unit),
                total: r.total,
                reservedTotal: r.reservedTotal,
                hardTotal: r.hardTotal,
                boundTotal: r.boundTotal,
                unit: r.unit,
                actions: (
                  <>
                    <button
                      className={styles.listBtn}
                      title="inventory per location"
                      disabled={r.entries.length === 0}
                      onClick={() => setDialogRow(r)}
                    >
                      <PinIcon />
                    </button>
                    <button
                      className={styles.listBtn}
                      title="edit holdings"
                      disabled={r.entries.length === 0}
                      onClick={() => setEditRow(r)}
                    >
                      <PencilIcon size={16} />
                    </button>
                  </>
                ),
              }))}
            />
          </section>
        );
      })}
      {dialogRow && (
        <LocationsDialog
          row={liveRow(dialogRow)}
          boxes={boxes}
          locationsByUuid={locationsByUuid}
          onOpenCard={() => setCardMaterial(dialogRow.material)}
          onClose={() => setDialogRow(null)}
        />
      )}
      {claims && (
        <ClaimsDialog
          row={liveRow(claims.row)}
          tier={claims.tier}
          boxes={boxes}
          locationsByUuid={locationsByUuid}
          onOpenCard={() => setCardMaterial(claims.row.material)}
          onClose={() => setClaims(null)}
        />
      )}
      {editRow && (
        <EditHoldingsDialog
          title={displayMaterialName(editRow.material.name)}
          holdings={[...liveRow(editRow).entries]
            // best quality first, then by place (user, 2026-12-29: by
            // place first scattered the qualities)
            .sort(
              (a, b) =>
                (b.quality ?? -1) - (a.quality ?? -1) ||
                (locationsByUuid.get(a.locationUuid)?.name ?? '').localeCompare(locationsByUuid.get(b.locationUuid)?.name ?? ''),
            )
            .map((e) => ({
              id: e.holdingId,
              item: displayMaterialName(editRow.material.name),
              place: locationsByUuid.get(e.locationUuid)?.name ?? '(unknown location)',
              quantity: e.quantity,
              quality: e.quality,
              unit: editRow.unit,
            }))}
          allowQuality
          allowBoxes
          qualityOptions={(() => {
            // the gradation ladder lives on the RAW ore form (as the
            // element card resolves it); q0 shop stock is not a craft band
            const raw = rawByRefined.get(editRow.material.uuid) ?? null;
            const mine = allTiers.filter(
              (t) =>
                t.kind !== 'shop' &&
                (t.material_uuid === editRow.material.uuid || (raw !== null && t.material_uuid === raw.uuid)),
            );
            return [...new Set(mine.map((t) => t.quality_value))].sort((a, b) => b - a);
          })()}
          onClose={() => setEditRow(null)}
        />
      )}
      {cardMaterial && (
        <ElementCard
          material={cardMaterial}
          raw={cardRaw}
          tiers={cardTiers}
          onClose={() => setCardMaterial(null)}
        />
      )}
    </div>
  );
}

function MaterialHeader({
  material,
  onOpenCard,
}: {
  material: MaterialRow;
  onOpenCard: () => void;
}) {
  const code = elementCodeFor(material.name);
  return (
    <span className={styles.matHead}>
      {code && (
        <ElementTile
          code={code}
          signature={resolveScanSignature(material)}
          title="element card"
          onClick={onOpenCard}
        />
      )}
      <span className={styles.matName}>{displayMaterialName(material.name)}</span>
    </span>
  );
}

function PinIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round">
        {/* map pin over a ground line — "where is it" */}
        <path d="M50,14 C66,14 77,26 77,40 C77,56 50,74 50,74 C50,74 23,56 23,40 C23,26 34,14 50,14 Z" />
        <circle cx="50" cy="39" r="9" />
        <path d="M26,88 H74" />
      </g>
    </svg>
  );
}

/**
 * The claims dialog (043): behind the lock line. One row per holding
 * of the material (one tier, or all from the Total column): where it
 * is, its boxes, what the plans lock (the hard part loud), what the
 * lock pins beyond its number (bound), what may leave — and which
 * boxes those are, when the holding is by box.
 */
function ClaimsDialog({
  row,
  tier,
  locationsByUuid,
  boxes,
  onOpenCard,
  onClose,
}: {
  row: CraftingMaterialRow;
  tier: number | null;
  locationsByUuid: Map<string, LocationRow>;
  boxes: BoxesByHolding | undefined;
  onOpenCard: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown location)';
  const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
  const lines = row.entries
    .filter((e) => tier === null || (e.quality !== null && tierIndexFor(e.quality) === tier))
    .map((e) => {
      const specs = row.unit === 'scu' ? (boxes?.get(e.holdingId) ?? []).map(toSpec) : [];
      // an unclaimed holding is the same question with nothing to keep
      const split = e.claim?.split ?? freeOf(e.quantity, 0, specs);
      const stale = specs.length > 0 && isStale(e.quantity, specs);
      return { e, specs, split, stale, locked: e.claim?.locked ?? 0, hard: e.claim?.hard ?? 0 };
    })
    .sort(
      (a, b) =>
        name(a.e.locationUuid).localeCompare(name(b.e.locationUuid)) ||
        (b.e.quality ?? -1) - (a.e.quality ?? -1),
    );
  const sum = (f: (l: (typeof lines)[number]) => number) => round3(lines.reduce((acc, l) => acc + f(l), 0));
  const totals = {
    held: sum((l) => l.e.quantity),
    locked: sum((l) => l.locked),
    bound: sum((l) => l.split.bound),
    free: sum((l) => l.split.free),
  };
  const dash = <span className={styles.claimsDash}>—</span>;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="boxes and claims"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.dialogHeader}>
          {elementCodeFor(row.material.name) && (
            <ElementTile
              code={elementCodeFor(row.material.name)!}
              signature={resolveScanSignature(row.material)}
              title="element card"
              onClick={onOpenCard}
            />
          )}
          <h4 className={styles.dialogTitle}>
            {displayMaterialName(row.material.name)}
            <span className={styles.dialogMeta}>
              {' '}· boxes and claims{tier !== null && ` · T${tier}`}
            </span>
          </h4>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <table className={styles.claimsTable}>
          <thead>
            <tr>
              <th>Location</th>
              <th>q</th>
              <th className={styles.num}>held</th>
              <th>boxes</th>
              <th className={styles.num} title="what your plans mean to use — the exact number">
                locked
              </th>
              <th className={styles.num} title="sits in a box the lock pins — neither free nor claimed">
                bound
              </th>
              <th className={styles.num} title="what may leave">
                free
              </th>
              <th title="the boxes that may leave while the lock stays behind">leaves</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ e, specs, split, stale, locked, hard }) => (
              <tr key={e.holdingId}>
                <td>{name(e.locationUuid)}</td>
                <td className={styles.claimsQ}>
                  {e.quality !== null ? `q${e.quality}` : dash}
                </td>
                <td className={styles.num}>{formatQty(e.quantity)}</td>
                <td>
                  {row.unit === 'scu' ? (
                    <>
                      <BoxesStrip boxes={specs} />
                      {stale && (
                        <span className={styles.claimsStale} title="the boxes add up to more than the holding — something left without naming boxes; rescan or edit them">
                          stale
                        </span>
                      )}
                      {(split.undescribed ?? 0) > 0 && (
                        <span className={styles.claimsNote} title="stock added with unknown boxing — the boxes hold, scan to describe the rest">
                          + {formatQty(split.undescribed!)} undescribed
                        </span>
                      )}
                    </>
                  ) : (
                    <span className={styles.claimsNote}>pieces</span>
                  )}
                </td>
                <td className={styles.num}>
                  {locked > 0 ? (
                    <span className={styles.claimsLock}>
                      <LockIcon size={9} /> {formatQty(locked)}
                      {hard > 0 && (
                        <span
                          className={styles.claimsHard}
                          title="pledged or org custody — not yours to spend; withdraw first"
                        >
                          <LockIcon size={9} /> {formatQty(hard)}
                        </span>
                      )}
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className={styles.num}>{split.bound > 0 ? formatQty(split.bound) : dash}</td>
                <td className={styles.num}>{formatQty(split.free)}</td>
                <td>
                  {split.byBox ? (
                    split.leaving.length > 0 || (split.undescribedFree ?? 0) > 0 ? (
                      <>
                        {split.leaving.length > 0 && <BoxesStrip boxes={split.leaving} />}
                        {(split.undescribedFree ?? 0) > 0 && (
                          <span className={styles.claimsNote}>
                            {split.leaving.length > 0 ? ' + ' : ''}
                            {formatQty(split.undescribedFree!)} by quantity (undescribed)
                          </span>
                        )}
                      </>
                    ) : (
                      <span className={styles.claimsNote}>nothing — every box is pinned</span>
                    )
                  ) : (
                    <span className={styles.claimsNote}>
                      by quantity{row.unit === 'scu' && (stale ? ' (boxes stale)' : specs.length === 0 ? ' (boxes unknown)' : '')}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {lines.length > 1 && (
            <tfoot>
              <tr>
                <td colSpan={2}>{tier !== null ? tierTitle(tier) : 'all tiers'}</td>
                <td className={styles.num}>{formatQty(totals.held)}</td>
                <td />
                <td className={styles.num}>{totals.locked > 0 ? formatQty(totals.locked) : dash}</td>
                <td className={styles.num}>{totals.bound > 0 ? formatQty(totals.bound) : dash}</td>
                <td className={styles.num}>{formatQty(totals.free)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
        <p className={styles.dialogTotal}>
          {formatQty(totals.free)} of {formatQty(totals.held)} {unitLabel} may leave
          {totals.bound > 0 && (
            <span className={styles.claimsNote}> · {formatQty(totals.bound)} bound in locked boxes</span>
          )}
        </p>
      </div>
    </div>
  );
}

/** One material's holdings re-cut with locations as the tier-grid rows. */
function locationRows(
  row: CraftingMaterialRow,
  locationsByUuid: Map<string, LocationRow>,
  boxes: BoxesByHolding | undefined,
): TierTableRow[] {
  const byLocation = new Map<string, { perTier: (TierCell | null)[]; total: number }>();
  for (const e of row.entries) {
    const rec =
      byLocation.get(e.locationUuid) ??
      { perTier: Array.from({ length: 8 }, () => null) as (TierCell | null)[], total: 0 };
    if (e.quality !== null) {
      const t = tierIndexFor(e.quality);
      if (t !== -1) {
        const cell = rec.perTier[t] ?? { quantity: 0, qualityValue: e.quality };
        cell.quantity = round3(cell.quantity + e.quantity);
        rec.perTier[t] = cell;
      }
    }
    rec.total = round3(rec.total + e.quantity);
    byLocation.set(e.locationUuid, rec);
  }
  const name = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown location)';
  return [...byLocation.entries()]
    .sort(([a], [b]) => name(a).localeCompare(name(b)))
    .map(([uuid, rec]) => ({
      key: uuid,
      header: name(uuid),
      perTier: withBoxes(
        rec.perTier,
        row.entries.filter((e) => e.locationUuid === uuid),
        boxes,
        name,
        row.unit,
      ),
      total: rec.total,
      unit: row.unit,
    }));
}

/** the cells with their box annotations (042): hover text listing the
 * boxes per location, the stale text where the holding moved on, the
 * partial text (043 v2) where stock landed on top of described boxes,
 * and the "unknown" mark on an SCU holding with no box row at all. The
 * unknown mark only appears once the user has boxes somewhere: a
 * ledger that never scanned is not nagged on every cell. Pieces
 * (gems) never have boxes. */
function withBoxes(
  perTier: (TierCell | null)[],
  entries: CraftingMaterialRow['entries'],
  boxes: BoxesByHolding | undefined,
  name: (uuid: string) => string,
  unit: CraftingMaterialRow['unit'],
): (TierCell | null)[] {
  if (!boxes || boxes.size === 0) return perTier;
  return perTier.map((cell, t) => {
    if (!cell) return cell;
    const note = boxesNote(
      entries
        .filter((e) => e.quality !== null && tierIndexFor(e.quality) === t)
        .map((e) => ({ place: name(e.locationUuid), quantity: e.quantity, rows: boxes.get(e.holdingId) ?? [] })),
    );
    const unknown = unit === 'scu' ? note.unknown : undefined;
    if (!note.hint && !note.stale && !unknown && !note.partial) return cell;
    return {
      ...cell,
      hint: [cell.hint, note.hint].filter(Boolean).join('\n') || undefined,
      stale: note.stale,
      unknown,
      partial: note.partial,
    };
  });
}

function LocationsDialog({
  row,
  locationsByUuid,
  boxes,
  onOpenCard,
  onClose,
}: {
  row: CraftingMaterialRow;
  locationsByUuid: Map<string, LocationRow>;
  boxes: BoxesByHolding | undefined;
  onOpenCard: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.dialogHeader}>
          {elementCodeFor(row.material.name) && (
            <ElementTile
              code={elementCodeFor(row.material.name)!}
              signature={resolveScanSignature(row.material)}
              title="element card"
              onClick={onOpenCard}
            />
          )}
          <h4 className={styles.dialogTitle}>
            {displayMaterialName(row.material.name)}
            <span className={styles.dialogMeta}> · by location</span>
          </h4>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <TierTable headerLabel="Location" headerLabelCompact="Loc." rows={locationRows(row, locationsByUuid, boxes)} />
        <p className={styles.dialogTotal}>
          {formatQty(row.total)} {unitLabel} total
        </p>

      </div>
    </div>
  );
}
