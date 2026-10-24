/**
 * The org Materials tab (022 refinement): the pool worn exactly as the
 * personal Materials grid — same aggregation, same filter drill — plus
 * the org-only levers: a contributing-member filter, and a per-cell
 * popup breaking a material down by member. Contributions are advisory
 * and location-less by design: members see what, not where, so the
 * per-location and edit affordances stay disabled.
 */
import { useEffect, useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { TierTable, type TierCell, type TierTableRow } from '@/components/TierTable/TierTable';
import { useItems, useMaterials } from '@/lib/api/crafting';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  type CraftingMaterialRow,
} from '@/lib/api/materials';
import type { OrgContributionRow, OrgMemberRow } from '@/lib/api/orgs';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { tierIndexFor } from '@/lib/quality';
import { formatQty, round3 } from '@/lib/quantity';
import type { HoldingRow } from '@/types/materials';
import { CraftingMaterialsView } from './CraftingMaterialsView';
import mat from './MaterialsPage.module.scss';
import dlg from './CraftingMaterialsView.module.scss';
import styles from './OrgInventory.module.scss';

export function OrgInventory({
  contributions,
  members,
}: {
  contributions: OrgContributionRow[];
  members: OrgMemberRow[];
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);

  const handleOf = (memberId: number, userId: string) =>
    members.find((m) => m.id === memberId)?.handle ?? userId.slice(0, 8);
  const contributors = members.filter((m) => m.lens_id !== null);

  // ---- the Materials filter drill + the org-only member dropdown
  const [nameFilter, setNameFilter] = useState('');
  const [namePicked, setNamePicked] = useState<string | null>(null);
  const [memberFilter, setMemberFilter] = useState('');
  const [qMin, setQMin] = useState('');
  const [qMax, setQMax] = useState('');
  const [meaningfulOnly, setMeaningfulOnly] = useState(true);
  const [popup, setPopup] = useState<CraftingMaterialRow | null>(null);

  const memberContribs = useMemo(
    () =>
      memberFilter === ''
        ? contributions
        : contributions.filter((c) => c.member_id === Number(memberFilter)),
    [contributions, memberFilter],
  );

  // the pool as synthetic location-less holdings — the same conversion
  // the lens views make
  const syntheticHoldings = useMemo<HoldingRow[]>(
    () =>
      memberContribs.map((c, i) => ({
        id: -1 - i,
        user_id: '',
        material_uuid: materialsByUuid.has(c.subject_uuid) ? c.subject_uuid : null,
        item_uuid: materialsByUuid.has(c.subject_uuid) ? null : c.subject_uuid,
        location_uuid: '',
        quality: c.quality,
        quantity: c.quantity,
        unit: c.unit,
        recorded_build: '',
        updated_at: '',
      })),
    [memberContribs, materialsByUuid],
  );

  const filteredHoldings = useMemo(() => {
    const min = qMin === '' ? null : Number(qMin);
    const max = qMax === '' ? null : Number(qMax);
    return syntheticHoldings.filter((h) => {
      if (min !== null || max !== null) {
        // a quality range never matches quality-less lines
        if (h.quality === null) return false;
        if (min !== null && h.quality < min) return false;
        if (max !== null && h.quality > max) return false;
      }
      return true;
    });
  }, [syntheticHoldings, qMin, qMax]);

  const craftingRows = useMemo(
    () =>
      // entries stay empty: the pool has no locations and no holdings
      // to edit — the per-location and pencil buttons disable
      aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers).map((r) => ({
        ...r,
        entries: [],
      })),
    [filteredHoldings, materials, items, allTiers],
  );

  const visibleRows = useMemo(() => {
    let rows = nameFilter.trim()
      ? craftingRows.filter(
          (r) =>
            fuzzyScore(nameFilter, displayMaterialName(r.material.name)) >= WORD_START_SCORE,
        )
      : craftingRows;
    if (meaningfulOnly) rows = rows.filter((r) => r.total > 0);
    return rows;
  }, [craftingRows, nameFilter, meaningfulOnly]);

  const nameSuggestions = useMemo(() => {
    if (!nameFilter.trim()) return [];
    const names = [...new Set(craftingRows.map((r) => displayMaterialName(r.material.name)))];
    return fuzzyFilter(nameFilter, names, (n) => n, 8, WORD_START_SCORE).filter(
      (n) => n.toLowerCase() !== nameFilter.trim().toLowerCase(),
    );
  }, [craftingRows, nameFilter]);

  const anyFilter = nameFilter !== '' || memberFilter !== '' || qMin !== '' || qMax !== '';
  const clearFilters = () => {
    setNameFilter('');
    setNamePicked(null);
    setMemberFilter('');
    setQMin('');
    setQMax('');
  };

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Org inventory</h2>
      {contributions.length === 0 ? (
        <p className={styles.hint}>
          Nothing in the pool yet — it fills as contributing members' lenses
          expose stock. Locations are aggregated away by design: members see
          what, not where.
        </p>
      ) : (
        <>
          <div className={mat.filterBar}>
            <span className={mat.filterLabel}>filter</span>
            <div className={mat.field}>
              {namePicked ? (
                <button
                  className={mat.picked}
                  onClick={() => {
                    setNamePicked(null);
                    setNameFilter('');
                  }}
                >
                  {namePicked} ✕
                </button>
              ) : (
                <Autocomplete
                  placeholder="Material name…"
                  query={nameFilter}
                  onQuery={setNameFilter}
                  hits={nameSuggestions}
                  keyOf={(n) => n}
                  onPick={(n) => {
                    setNameFilter(n);
                    setNamePicked(n);
                  }}
                  renderHit={(n) => n}
                />
              )}
            </div>
            <select
              className={styles.memberPick}
              value={memberFilter}
              title="only this member's contributions"
              onChange={(e) => setMemberFilter(e.target.value)}
            >
              <option value="">every member</option>
              {contributors.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.handle ?? m.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
            <input
              className={mat.inputQ}
              placeholder="q ≥"
              inputMode="numeric"
              value={qMin}
              onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
            />
            <input
              className={mat.inputQ}
              placeholder="q ≤"
              inputMode="numeric"
              value={qMax}
              onChange={(e) => setQMax(e.target.value.replace(/\D/g, ''))}
            />
            {anyFilter && (
              <button className={mat.clearBtn} onClick={clearFilters}>
                clear ✕
              </button>
            )}
            <label
              className={mat.switchWrap}
              title="Hide materials with nothing in the pool under the current filters"
            >
              <input
                type="checkbox"
                className={mat.switchInput}
                checked={meaningfulOnly}
                onChange={(e) => setMeaningfulOnly(e.target.checked)}
              />
              <span className={mat.switchTrack}>
                <span className={mat.switchKnob} />
              </span>
              meaningful rows only
            </label>
          </div>

          <p className={styles.cellHint}>click a cell for the member breakdown</p>
          <CraftingMaterialsView
            rows={visibleRows}
            locationsByUuid={new Map()}
            materials={materials}
            allTiers={allTiers}
            onCellClick={(row) => setPopup(row)}
          />
        </>
      )}

      {popup !== null && (
        <MemberBreakdown
          row={popup}
          contributions={contributions}
          itemsByUuid={itemsByUuid}
          handleOf={handleOf}
          onClose={() => setPopup(null)}
        />
      )}
    </section>
  );
}

/** the clicked material re-cut with members as the tier-grid rows —
 * the Materials "by location" dialog, in the org voice */
function MemberBreakdown({
  row,
  contributions,
  itemsByUuid,
  handleOf,
  onClose,
}: {
  row: CraftingMaterialRow;
  contributions: OrgContributionRow[];
  itemsByUuid: Map<string, { commodity_uuid: string | null }>;
  handleOf: (memberId: number, userId: string) => string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // contributions resolving to this material: direct, or a gem item
  // bridging through its commodity material — dialog-sized data, no
  // memo needed
  const mine = contributions.filter(
    (c) =>
      c.subject_uuid === row.material.uuid ||
      itemsByUuid.get(c.subject_uuid)?.commodity_uuid === row.material.uuid,
  );

  const memberRows: TierTableRow[] = (() => {
    const byMember = new Map<number, { who: string; perTier: (TierCell | null)[]; total: number }>();
    for (const c of mine) {
      const rec =
        byMember.get(c.member_id) ??
        {
          who: handleOf(c.member_id, c.user_id),
          perTier: Array.from({ length: 8 }, () => null) as (TierCell | null)[],
          total: 0,
        };
      const qty = round3(Number(c.quantity));
      if (c.quality !== null) {
        const t = tierIndexFor(c.quality);
        if (t !== -1) {
          const cell = rec.perTier[t] ?? { quantity: 0, qualityValue: c.quality };
          cell.quantity = round3(cell.quantity + qty);
          rec.perTier[t] = cell;
        }
      }
      rec.total = round3(rec.total + qty);
      byMember.set(c.member_id, rec);
    }
    return [...byMember.entries()]
      .sort(([, a], [, b]) => b.total - a.total || a.who.localeCompare(b.who))
      .map(([id, rec]) => ({
        key: String(id),
        header: rec.who,
        perTier: rec.perTier,
        total: rec.total,
        unit: row.unit,
      }));
  })();

  const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
  const total = memberRows.reduce((acc, r) => round3(acc + r.total), 0);
  return (
    <div className={dlg.overlay} onClick={onClose}>
      <div
        className={dlg.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={dlg.dialogHeader}>
          <h4 className={dlg.dialogTitle}>
            {displayMaterialName(row.material.name)}
            <span className={dlg.dialogMeta}> · by member</span>
          </h4>
          <button className={dlg.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <TierTable headerLabel="Member" rows={memberRows} />
        <p className={dlg.dialogTotal}>
          {formatQty(total)} {unitLabel} in the pool
        </p>
      </div>
    </div>
  );
}
