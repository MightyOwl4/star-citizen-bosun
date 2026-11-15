import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ElementCard } from '@/components/ElementTile/ElementCard';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';
import { PencilIcon } from '@/components/Icons/Icons';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { TierTable, type TierCell, type TierTableRow } from '@/components/TierTable/TierTable';
import { useHoldingBoxes, type BoxesByHolding } from '@/lib/api/boxes';
import type { CraftingMaterialRow } from '@/lib/api/materials';
import { boxesNote } from '@/lib/boxes';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { resolveScanSignature } from '@/lib/scanSignatures';
import { tierIndexFor } from '@/lib/quality';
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
  const [cardMaterial, setCardMaterial] = useState<MaterialRow | null>(null);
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
              onCellClick={
                onCellClick
                  ? (row, tier) => {
                      const r = groupRows.find((x) => x.material.uuid === row.key);
                      if (r) onCellClick(r, tier);
                    }
                  : undefined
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
          row={dialogRow}
          boxes={boxes}
          locationsByUuid={locationsByUuid}
          onOpenCard={() => setCardMaterial(dialogRow.material)}
          onClose={() => setDialogRow(null)}
        />
      )}
      {editRow && (
        <EditHoldingsDialog
          title={displayMaterialName(editRow.material.name)}
          holdings={[...(rows.find((r) => r.material.uuid === editRow.material.uuid) ?? editRow).entries]
            .sort(
              (a, b) =>
                (locationsByUuid.get(a.locationUuid)?.name ?? '').localeCompare(locationsByUuid.get(b.locationUuid)?.name ?? '') ||
                (b.quality ?? -1) - (a.quality ?? -1),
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
 * boxes per location, the stale text where the holding moved on, and
 * the "unknown" mark on an SCU holding with no box row at all. The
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
    if (!note.hint && !note.stale && !unknown) return cell;
    return {
      ...cell,
      hint: [cell.hint, note.hint].filter(Boolean).join('\n') || undefined,
      stale: note.stale,
      unknown,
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
