/**
 * The Stash (DDD term: the player's ITEM holdings — crafted or looted
 * gear, counted in pieces; materials live on the sibling Storage →
 * Materials tab). One row
 * per item × quality, the Crafting library's filters without its
 * classification columns, and per-slot ingredient properties valued
 * at the quality actually crafted in.
 */
import { buildPlaceNames, placeLabel, type PlaceName } from '@/lib/locationNames';
import { holdingLocationUnknown, unparsableBuild } from '@/lib/invariants';
import { reportInvariant } from '@/lib/report';
import { shipDisplayName, useFleet, useFleetLoadouts } from '@/lib/api/fleet';
import { useLockerKits, useLockerSlots, wornKitOf } from '@/lib/api/locker';
import { kitMembership } from '@/lib/kits';
import { TierMark } from '@/components/TierMark/TierMark';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';
import { ApertureIcon, ClockIcon, PencilIcon } from '@/components/Icons/Icons';
import { Loading } from '@/components/Loading/Loading';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { effectiveCurrentPatch, useCurrentBuild } from '@/lib/currentBuild';
import { patchNewer } from '@/lib/patch';
import { FilterBar } from '@/components/FilterBar/FilterBar';
import { StorageTabs } from './StorageTabs';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useLocations,
  useMaterials,
  useSlotModifiers,
  useVehicles,
} from '@/lib/api/crafting';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { useHoldingSlotQualities } from '@/lib/api/stash';
import { lensesOfKind, toRuleSpecs, useLenses } from '@/lib/api/lenses';
import { useStashLensExposure, useStashLensInputs } from '@/lib/api/stashLens';
import { useStashSets } from '@/lib/api/stashSets';
import { setStashRow } from '@/lib/stashLens';
import { setByLine } from '@/lib/stashSets';
import { facetMatches, facetOptions, type FacetDef } from '@/lib/facets';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import { storageLocationsOf } from '@/lib/locationPicker';
import { tierIndexFor, tierTitle } from '@/lib/quality';
import { aggregateStash, showsCraftStats, tradableItems, type StashRow } from '@/lib/stash';
import { PAGE_SIZE, useUrlTableState } from '@/lib/urlTableState';
import { BulkAddDialog } from './BulkAddDialog';
import { NewTransitDialog } from './NewTransitDialog';
import { StashSetDialog } from './StashSetDialog';
import { TradeLauncher } from './TradeLauncher';
import styles from './StashPage.module.scss';

// same ceiling as the Crafting library (nothing has 5+ slots)
const INGREDIENT_COLUMNS = 4;

const na = <span className={styles.na}>n/a</span>;

// classification is filter-only here — the columns stay lean
type PlacedRow = StashRow & { places: string[] };
const FACETS: Array<FacetDef<PlacedRow>> = [
  { key: 'type', all: 'all types', get: (r) => r.type },
  { key: 'sub', all: 'all subtypes', get: (r) => r.subtype },
  { key: 'class', all: 'all classes', get: (r) => r.classifier },
  { key: 'grade', all: 'all grades', get: (r) => r.grade },
  { key: 'size', all: 'all sizes', get: (r) => r.size, sort: (a, b) => Number(a) - Number(b) },
  // every place a row's units sit — ships included (multi-valued, 032)
  { key: 'loc', all: 'all places', get: (r) => r.places[0] ?? '—', values: (r) => r.places },
  // 016: which patch the stock was recorded under; merged rows
  // spanning patches show as "mixed"
  {
    key: 'patch',
    all: 'all patches',
    get: (r) => (r.patches.length > 1 ? 'mixed' : (r.patches[0] ?? '—')),
  },
];

function PinIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round">
        <path d="M50,14 C66,14 77,26 77,40 C77,56 50,74 50,74 C50,74 23,56 23,40 C23,26 34,14 50,14 Z" />
        <circle cx="50" cy="39" r="9" />
        <path d="M26,88 H74" />
      </g>
    </svg>
  );
}

function LocationsDialog({
  row,
  placeNames,
  kitsOf,
  onClose,
}: {
  row: StashRow;
  placeNames: Map<string, PlaceName>;
  /** the stowed kits listing a holding (046) — a quiet reminder */
  kitsOf: ReadonlyMap<number, string[]>;
  onClose: () => void;
}) {
  const name = (uuid: string) => placeLabel(placeNames, uuid);
  const byLocation = new Map<string, number>();
  const kitsAt = new Map<string, string[]>();
  for (const e of row.entries) {
    byLocation.set(e.locationUuid, (byLocation.get(e.locationUuid) ?? 0) + e.quantity);
    for (const k of kitsOf.get(e.holdingId) ?? []) {
      const list = kitsAt.get(e.locationUuid) ?? [];
      if (!list.includes(k)) list.push(k);
      kitsAt.set(e.locationUuid, list);
    }
  }
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.dialogHeader}>
          <h4 className={styles.dialogTitle}>
            {row.name}
            <span className={styles.dialogMeta}> · by location</span>
          </h4>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        {[...byLocation.entries()]
          .sort(([a], [b]) => name(a).localeCompare(name(b)))
          .map(([uuid, qty]) => (
            <div key={uuid} className={styles.locRow}>
              <span className={styles.locName}>
                {name(uuid)}
                {(kitsAt.get(uuid) ?? []).length > 0 && (
                  <span className={styles.locKit} title="listed by these kits — a reminder, not a claim">
                    {' · '}
                    {kitsAt.get(uuid)!.join(', ')}
                  </span>
                )}
              </span>
              <span className={styles.locCount}>× {formatQty(qty)}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

export function StashPage() {
  const { selected: version } = useGameVersion();
  const currentBuild = useCurrentBuild(version?.build);
  const prefs = usePreferences();
  // the stale badge: stock recorded under an older patch than the one
  // Bosun currently tracks
  const currentPatch = effectiveCurrentPatch(prefs.currentPatch, version?.build ?? '');
  const stalePatches = (r: StashRow) =>
    r.patches.filter((p) => patchNewer(currentPatch, p));
  const versionId = version?.id ?? null;
  const { data: items = [], isPending: itemsPending } = useItems(versionId);
  const { data: materials = [], isPending: matsPending } = useMaterials(versionId);
  const { data: blueprints = [], isPending: bpsPending } = useBlueprints(versionId);
  const { data: slots = [], isPending: slotsPending } = useBlueprintSlots(versionId);
  const { data: modifiers = [], isPending: modsPending } = useSlotModifiers(versionId);
  const { data: properties = [], isPending: propsPending } = useCraftingProperties(versionId);
  const { data: locations = [], isPending: locsPending } = useLocations(versionId);
  const { data: allTiers = [], isPending: tiersPending } = useAllQualityTiers(versionId);
  const { data: holdings = [], isPending: holdingsPending } = useHoldings();
  const { data: slotQualities = [], isPending: slotQPending } = useHoldingSlotQualities();
  // one paint: hold the page until every input is in (the wishlist's
  // convention — rendering in waves reads as flicker)
  const isPending =
    itemsPending || matsPending || bpsPending || slotsPending || modsPending ||
    propsPending || locsPending || tiersPending || holdingsPending || slotQPending;

  const navigate = useNavigate();
  const [bulkOpen, setBulkOpen] = useState(false);
  const [transitOpen, setTransitOpen] = useState(false);
  const [dialogRow, setDialogRow] = useState<StashRow | null>(null);
  const [editRow, setEditRow] = useState<StashRow | null>(null);

  const rows = useMemo(
    () => aggregateStash(holdings, items, blueprints, slots, modifiers, properties, slotQualities),
    [holdings, items, blueprints, slots, modifiers, properties, slotQualities],
  );

  // ---- 050: view the Stash THROUGH a stash lens — what its rules
  // expose of the free pieces (never a mounted or worn one), places
  // aggregated away. Managing lenses lives on the Lenses tab.
  const [activeLensId, setActiveLensId] = useState<number | null>(null);
  const { data: lensData } = useLenses();
  const shelfLenses = useMemo(() => lensesOfKind(lensData?.lenses, 'items'), [lensData]);
  const activeLens = shelfLenses.find((l) => l.id === activeLensId) ?? null;
  const lensSpecs = useMemo(
    () => (activeLens && lensData ? toRuleSpecs(lensData.rules, activeLens.id) : null),
    [lensData, activeLens],
  );
  const lensView = useStashLensExposure(lensSpecs, versionId);

  // ---- 051: sets. A set is a named list of lines; it stands as a row
  // of its own (count = complete sets), and with sets collapsed the
  // piece rows show their spares only.
  const { data: sets = [] } = useStashSets();
  const stashInputs = useStashLensInputs(versionId);
  const [collapseSets, setCollapseSets] = useState(true);
  const [setDialog, setSetDialog] = useState<string | 'new' | null>(null);
  const setRows = useMemo(
    () => stashInputs.standings.map((s) => setStashRow(s, rows)),
    [stashInputs.standings, rows],
  );
  const listedBy = useMemo(() => setByLine(sets), [sets]);

  const shownRows = useMemo(() => {
    if (activeLens) {
      const out = new Map(lensView.exposure.exposed.map((l) => [`${l.subjectUuid}|${l.quality ?? ''}`, l.quantity]));
      return [...setRows, ...rows].flatMap((r) => {
        const exposed = out.get(r.key) ?? 0;
        return exposed > 0 ? [{ ...r, count: exposed }] : [];
      });
    }
    if (!collapseSets || setRows.length === 0) return rows;
    // folded: a line a set lists lives under its set, never beside it
    return [...setRows, ...rows.filter((r) => !listedBy.has(r.key))].sort(
      (a, b) => a.name.localeCompare(b.name) || (b.quality ?? -1) - (a.quality ?? -1),
    );
  }, [rows, setRows, activeLens, lensView.exposure, collapseSets, listedBy]);
  const [openSets, setOpenSets] = useState<ReadonlySet<string>>(new Set());
  // a set's lines as the Stash holds them, in the set's order
  const piecesOf = (setRow: StashRow): StashRow[] => {
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return (setRow.set?.pieces ?? []).flatMap((p) => {
      const row = byKey.get(`${p.itemUuid}|${p.quality ?? ''}`);
      return row ? [row] : [];
    });
  };

  // 027: holdings aboard a ship name the ship, not "(unknown location)"
  const { data: fleet = [], isPending: fleetPending } = useFleet();
  const { data: vehicles = [] } = useVehicles(versionId);
  // 030: a unit backing a port says which ship — deleting it empties the port
  const { data: allLoadouts = [] } = useFleetLoadouts();
  // 035: worn gear and kit links are the locker's version of the same
  const { data: lockerKits = [], isPending: kitsPending } = useLockerKits();
  const { data: lockerSlots = [] } = useLockerSlots();
  const wornKit = wornKitOf(lockerKits);
  const equippedOn = useMemo(() => {
    const shipName = new Map(fleet.map((s) => [s.id, shipDisplayName(s, vehicles.find((v) => v.uuid === s.vehicle_uuid))]));
    const by = new Map<number, string>();
    for (const l of allLoadouts) if (l.holding_id !== null) by.set(l.holding_id, shipName.get(l.ship_id) ?? 'a ship');
    const kitName = new Map(lockerKits.map((k) => [k.id, k.location_uuid === null ? 'your worn gear' : `kit “${k.name || '(unnamed)'}”`]));
    for (const s of lockerSlots) if (s.holding_id !== null) by.set(s.holding_id, kitName.get(s.kit_id) ?? 'the locker');
    return by;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fleet, allLoadouts, vehicles, lockerKits, lockerSlots]);
  const placeNames = useMemo(
    () => buildPlaceNames(locations, fleet, new Map(vehicles.map((v) => [v.uuid, v])), wornKit?.id),
    [locations, fleet, vehicles, wornKit?.id],
  );
  // 046: which stowed kits list a unit — the by-location dialog says so
  const kitsOf = useMemo(() => kitMembership(lockerKits, lockerSlots), [lockerKits, lockerSlots]);
  // rows dressed for the place facet
  const placedRows = useMemo<PlacedRow[]>(
    () =>
      shownRows.map((r) => ({
        ...r,
        places: [...new Set(r.entries.map((e) => placeLabel(placeNames, e.locationUuid)))],
      })),
    [shownRows, placeNames],
  );
  // invariants (028): a holding nobody can place, a build nobody can parse
  useEffect(() => {
    // ships are places too: no verdict until the fleet is in (BOSUN-4 was
    // a Deadbolt aboard a ship, judged before the fleet query answered) —
    // and since 035 the worn kit is a place, so the locker gates too
    if (isPending || fleetPending || kitsPending || locations.length === 0) return;
    for (const h of holdings) {
      if (h.item_uuid === null) continue;
      const where = holdingLocationUnknown({
        holdingId: h.id, locationUuid: h.location_uuid, known: placeNames.has(h.location_uuid ?? ''),
      });
      if (where) reportInvariant(where.name, { key: where.key, ...where.ctx });
      const build = unparsableBuild({ holdingId: h.id, build: h.recorded_build });
      if (build) reportInvariant(build.name, { key: build.key, ...build.ctx });
    }
  }, [isPending, fleetPending, kitsPending, holdings, placeNames, locations.length]);
  const storageLocations = useMemo(
    () => storageLocationsOf(locations),
    [locations],
  );
  // the add dialog's item pool: no upstream dev artifacts, no gems
  const addableItems = useMemo(() => tradableItems(items), [items]);

  const {
    searchParams, nameFilter, facetValues,
    setFilter, setPage, clearAll, pageFor,
  } = useUrlTableState(FACETS.map((f) => f.key));

  const facetOpts = useMemo(
    () => facetOptions(placedRows, FACETS, facetValues),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [placedRows, searchParams],
  );

  const visible = useMemo(
    () =>
      placedRows.filter((r) => {
        if (
          nameFilter.trim() &&
          fuzzyScore(nameFilter, r.name) < WORD_START_SCORE &&
          !(r.set?.pieces ?? []).some((p) => fuzzyScore(nameFilter, p.name) >= WORD_START_SCORE)
        )
          return false;
        return facetMatches(r, FACETS, facetValues);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- facetValues is rebuilt each render; searchParams is its identity
    [placedRows, nameFilter, searchParams],
  );

  const anyFilter = nameFilter !== '' || Object.values(facetValues).some(Boolean);
  const { page, pageCount } = pageFor(visible.length);
  const paged = useMemo(
    () => visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [visible, page],
  );

  // one piece line; `child` = unfolded under its set (051)
  const renderPiece = (r: StashRow, child = false) => (
                <tr
                  key={child ? `in-set:${r.key}` : r.key}
                  className={child ? styles.rowChild : styles.row}
                  onClick={() => {
                    if (!r.bpUuid) return;
                    // the configurator opens AT this unit's slot mix —
                    // stored per-slot qualities, the row's own as filler
                    const mix = r.ingredients
                      .filter((i) => i.quality !== null)
                      .map((i) => [i.slotOrdinal, i.quality] as [number, number]);
                    navigate(`/crafting/${r.bpUuid}`, {
                      state: { unitQualities: mix, unitQuality: r.quality },
                    });
                  }}
                >
                  <td className={styles.nameCol}>
                    {r.name}
                    {stalePatches(r).length > 0 && (
                      <span
                        className={styles.patchBadge}
                        title="recorded under an earlier patch — quality may have re-rolled"
                      >
                        from {stalePatches(r).join(', ')}
                      </span>
                    )}
                    {!child && listedBy.has(r.key) && (
                      <span className={styles.patchBadge} title="a piece of this set — a list, not a claim">
                        {listedBy.get(r.key)!.name}
                      </span>
                    )}
                  </td>
                  <td
                    className={styles.qualityCol}
                    title={r.quality !== null ? tierTitle(tierIndexFor(r.quality)) : undefined}
                  >
                    {r.quality !== null ? (
                      r.primeStat && r.quality > 500 ? (
                        <span
                          className={styles.qualityPrime}
                          title={`${r.primeStat.name} at this slot mix — the recipe's primary stat`}
                        >
                          <span className={styles.primePct}>{r.primeStat.pct}</span>
                          <span className={styles.primeSep}>/</span>q{r.quality}
                        </span>
                      ) : (
                        `q${r.quality}`
                      )
                    ) : (
                      na
                    )}
                  </td>
                  {Array.from({ length: INGREDIENT_COLUMNS }, (_, i) => {
                    // an uncrafted item (q500 loot, q0 shop) shows no stats
                    const ing = showsCraftStats(r) ? r.ingredients[i] : undefined;
                    return (
                      <td key={i} className={styles.ingCol}>
                        {ing && ing.propName ? (
                          <span className={styles.ingBlock}>
                            {/* the mark column is always there, so both lines align behind it */}
                            <span className={styles.ingMark}>
                              <TierMark tier={ing.tier} />
                            </span>
                            <span className={styles.ingLabel}>{ing.propName}</span>
                            <span
                              className={styles.ingProperty}
                              title={
                                ing.quality !== null
                                  ? tierTitle(tierIndexFor(ing.quality))
                                  : undefined
                              }
                            >
                              {ing.valuePct ?? '—'}
                              {ing.quality !== null && ` @ q${ing.quality}`}
                            </span>
                          </span>
                        ) : (
                          na
                        )}
                      </td>
                    );
                  })}
                  <td className={styles.countCol}>× {formatQty(r.count)}</td>
                  <td className={styles.actionsCol}>
                    <button
                      className={styles.listBtn}
                      title="stash per location"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDialogRow(r);
                      }}
                    >
                      <PinIcon />
                    </button>
                    <button
                      className={styles.listBtn}
                      title="edit holdings"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditRow(r);
                      }}
                    >
                      <PencilIcon size={16} />
                    </button>
                    <button
                      className={styles.listBtn}
                      title="history of this item"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/storage/history?item=${r.itemUuid}`);
                      }}
                    >
                      <ClockIcon size={16} />
                    </button>
                  </td>
                </tr>
  );

  if (!version) {
    return <p className={styles.hint}>No dataset synced yet — run the data sync first.</p>;
  }

  // the strip renders during loading too — tab navigation must not be
  // trapped behind the stash query
  const materialsByUuid = new Map(materials.map((m) => [m.uuid, m]));
  const itemsByUuid = new Map(items.map((i) => [i.uuid, i]));
  const tabs = (
    <StorageTabs
      action={
        <>
          <button
            className={styles.transferBtn}
            title="move holdings between locations"
            onClick={() => setTransitOpen(true)}
          >
            ⇄ Transfer
          </button>
          <button
            className={styles.transferBtn}
            title="group Stash lines into a named set — a suit, a gun with its attachments"
            onClick={() => setSetDialog('new')}
          >
            + Set
          </button>
          <TradeLauncher initialKind="stash" />
          <button className={styles.addBtn} onClick={() => setBulkOpen(true)}>
            + Add loot
          </button>
        </>
      }
    />
  );

  if (isPending) {
    return (
      <div className={styles.page}>
        {tabs}
        <Loading label="loading stash …" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {tabs}
      <div className={styles.head}>
        <FilterBar
          search={{ value: nameFilter, placeholder: 'Item name…', onChange: setFilter('q') }}
          selects={FACETS.map((f) => ({
            key: f.key,
            all: f.all,
            options: facetOpts.get(f.key) ?? [],
            value: facetValues[f.key],
            onChange: setFilter(f.key),
          }))}
          anyActive={anyFilter}
          onClear={clearAll}
          oneLine
        />
        <span className={styles.lensRow}>
          {activeLens && (
            <span className={styles.lensNote}>
              what “{activeLens.name}” exposes — pieces not in use, all locations
            </span>
          )}
          {sets.length > 0 && !activeLens && (
            <button
              className={collapseSets ? styles.lensChipActive : styles.lensChip}
              title={
                collapseSets
                  ? 'the lines of a set fold under it (click a set to unfold) — click here to list every line flat'
                  : 'every line is listed flat — click to fold the lines of a set under it'
              }
              onClick={() => setCollapseSets(!collapseSets)}
            >
              sets folded
            </button>
          )}
          {shelfLenses.length === 0 ? (
            <span className={styles.lensNote}>
              define stash lenses in the <Link to="/storage/lenses">Lenses tab</Link>
            </span>
          ) : (
            shelfLenses.map((l) => (
              <button
                key={l.id}
                className={l.id === activeLensId ? styles.lensChipActive : styles.lensChip}
                title="view your stash through this lens"
                onClick={() => setActiveLensId(activeLensId === l.id ? null : l.id)}
              >
                {l.name}
              </button>
            ))
          )}
          <Link className={styles.lensIcon} to="/storage/lenses" title="Lenses — what of yours the world may see">
            <ApertureIcon size={18} />
          </Link>
        </span>
      </div>

      {rows.length === 0 && (
        <p className={styles.hint}>
          Nothing stashed yet — add items you own, or craft something.
        </p>
      )}

      {rows.length > 0 && activeLens && shownRows.length === 0 && (
        <p className={styles.hint}>“{activeLens.name}” exposes nothing right now.</p>
      )}

      {shownRows.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.nameCol}>Name</th>
                <th className={styles.qualityCol}>Quality</th>
                {Array.from({ length: INGREDIENT_COLUMNS }, (_, i) => (
                  <th key={i} className={styles.ingCol}>
                    Ingredient {i + 1}
                  </th>
                ))}
                <th className={styles.countCol}>Count</th>
                <th className={styles.actionsCol} aria-label="actions" />
              </tr>
            </thead>
            <tbody>
              {paged.flatMap((r) => {
                if (!r.set) return [renderPiece(r)];
                const open = openSets.has(r.itemUuid);
                return [
                  <tr
                    key={r.key}
                    className={styles.row}
                    aria-expanded={open}
                    onClick={() =>
                      setOpenSets((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(r.itemUuid)) next.add(r.itemUuid);
                        return next;
                      })
                    }
                  >
                    <td className={styles.nameCol}>
                      <span className={styles.fold} aria-hidden>
                        {open ? '⌵' : '›'}
                      </span>
                      {r.name}
                      <span className={styles.patchBadge} title="a set: a named list of Stash lines, counted in complete sets at one place">
                        set of {r.set.pieces.length}
                      </span>
                    </td>
                    <td className={styles.qualityCol}>{r.quality !== null ? `q${r.quality}` : <span className={styles.na}>mixed</span>}</td>
                    <td className={styles.setPieces} colSpan={INGREDIENT_COLUMNS}>
                      {r.set.pieces.map((p) => p.name || '(no longer held)').join(' · ')}
                    </td>
                    <td className={styles.countCol} title={r.count === 0 ? 'no complete set at any one place — open it to see what is missing' : undefined}>
                      × {formatQty(r.count)}
                    </td>
                    <td className={styles.actionsCol}>
                      <button
                        className={styles.listBtn}
                        title="the set: pieces, standing per place, rename, break up"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSetDialog(r.itemUuid);
                        }}
                      >
                        <PencilIcon size={16} />
                      </button>
                    </td>
                  </tr>
                  ,
                  ...(open ? piecesOf(r).map((p) => renderPiece(p, true)) : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}

      {shownRows.length > 0 && (
        <p className={styles.count} title="lines shown / lines in the Stash view">
          {visible.length} / {shownRows.length}
        </p>
      )}

      {pageCount > 1 && (
        <nav className={styles.pager}>
          <button
            className={styles.pageBtn}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ‹ prev
          </button>
          <span className={styles.pageInfo}>
            page {page} / {pageCount}
          </span>
          <button
            className={styles.pageBtn}
            disabled={page >= pageCount}
            onClick={() => setPage(page + 1)}
          >
            next ›
          </button>
        </nav>
      )}

      {dialogRow && (
        <LocationsDialog
          row={dialogRow}
          placeNames={placeNames}
          kitsOf={kitsOf}
          onClose={() => setDialogRow(null)}
        />
      )}
      {editRow && (
        <EditHoldingsDialog
          title={editRow.name}
          holdings={(rows.find((r) => r.key === editRow.key) ?? editRow).entries.map((e) => ({
            id: e.holdingId,
            item: `${editRow.name}${editRow.quality !== null ? ` q${editRow.quality}` : ''}`,
            place: placeLabel(placeNames, e.locationUuid),
            quantity: e.quantity,
            quality: editRow.quality,
            unit: 'count' as const,
            equippedOn: equippedOn.get(e.holdingId),
            inSet: listedBy.get(editRow.key)?.name,
          }))}
          allowLost
          onClose={() => setEditRow(null)}
        />
      )}

      {setDialog !== null && (
        <StashSetDialog
          standing={setDialog === 'new' ? null : (stashInputs.standings.find((s) => s.set.id === setDialog) ?? null)}
          sets={sets}
          rows={rows}
          placeName={(uuid) => placeLabel(placeNames, uuid)}
          onClose={() => setSetDialog(null)}
        />
      )}
      {transitOpen && (
        <NewTransitDialog
          holdings={holdings}
          storageLocations={storageLocations}
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          initialKind="stash"
          onClose={() => setTransitOpen(false)}
        />
      )}
      {bulkOpen && (
        // loot flow: unknown provenance counts as q500 (012) — no
        // quality asked, everything in pieces; crafted items arrive
        // with their true mix via the craft flow instead
        <BulkAddDialog
          resources={[]}
          materials={materials}
          items={addableItems}
          storageLocations={storageLocations}
          allTiers={allTiers}
          recordedBuild={currentBuild}
          title="Add loot"
          fixedItemQuality={500}
          onClose={() => setBulkOpen(false)}
        />
      )}
    </div>
  );
}
