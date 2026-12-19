/**
 * The public lens view (021, link shapes per 00065): what a share
 * link shows — the owner's advert of "what I can spare", read-only,
 * resolved against the catalog version the owner shared with. Worn
 * as the Materials grid (the drill is known): the tier layout, the
 * name/quality filters, meaningful rows only by default. A LIVE
 * link follows the owner's stock (their app refreshes it); a
 * snapshot is frozen; a one-off burns on this very read, so the
 * page says so out loud. Anonymous by design; the shared_lens RPC
 * is the only thing it asks the backend for besides the public
 * catalog snapshot. A link that opted in (044) carries its boxes:
 * the page says "click on any cell" and a cell opens the box list.
 * A link on a STASH lens (050, payload `kind: 'items'`) is a gear
 * list instead of the grid — SharedStashList.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { BoxGlyph } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { Loading } from '@/components/Loading/Loading';
import { TierTable } from '@/components/TierTable/TierTable';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { pageLink } from '@/lib/pageLink';
import { useSharedLens } from '@/lib/api/lensShare';
import {
  aggregateCraftingMaterials,
  useAllQualityTiers,
  type CraftingMaterialRow,
} from '@/lib/api/materials';
import { boxesAsText, describeBox, fillIsFull, type BoxSpec } from '@/lib/boxes';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { patchOf } from '@/lib/patch';
import { tierIndexFor } from '@/lib/quality';
import { formatQty } from '@/lib/quantity';
import type { HoldingRow } from '@/types/materials';
import { SharedStashList } from './SharedStashList';
import styles from './SharedLensPage.module.scss';

const GROUPS = [
  { key: 'mineral', title: 'Minerals (refined ship-mining output)' },
  { key: 'hand', title: 'Harvestables (hand & ROC)' },
] as const;

export function SharedLensPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { selected: fallbackVersion } = useGameVersion();
  const { data: answer, isPending } = useSharedLens(slug);
  // a draft org's links are dark, not dead (022, 00072) — they revive
  // when the org has two contributing members again
  const draft = (answer as { draft?: boolean } | null)?.draft === true;
  const consumed = answer?.consumed ? answer : null;
  const bundle = answer && !answer.consumed && !draft ? answer : null;
  // the pinned catalog wins; the visitor's own selection is a fallback
  const version = bundle?.game_version ?? fallbackVersion;
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);

  // ---- the Materials filter drill: name, quality window, meaningful
  const [nameFilter, setNameFilter] = useState('');
  const [namePicked, setNamePicked] = useState<string | null>(null);
  const [qMin, setQMin] = useState('');
  const [qMax, setQMax] = useState('');
  const [meaningfulOnly, setMeaningfulOnly] = useState(true);
  // 044 v2: the cell (or Total) whose boxes are open lives in the URL
  // — `?mat=<uuid>&t=<tier>` (no `t` for the Total column) — so the
  // address bar IS the permalink to that cell; opening a cell writes
  // it, closing clears it, and a visitor landing on it sees it open
  const [searchParams, setSearchParams] = useSearchParams();
  const matParam = searchParams.get('mat');
  const tierParam = searchParams.get('t');

  // the shared rows as synthetic location-less holdings — the same
  // conversion the Materials lens view makes
  const syntheticHoldings = useMemo<HoldingRow[]>(
    () =>
      (bundle?.rows ?? []).map((r, i) => ({
        id: -1 - i,
        user_id: '',
        material_uuid: materialsByUuid.has(r.subject_uuid) ? r.subject_uuid : null,
        item_uuid: materialsByUuid.has(r.subject_uuid) ? null : r.subject_uuid,
        location_uuid: '',
        quality: r.quality,
        quantity: r.quantity,
        unit: r.unit,
        recorded_build: '',
        updated_at: '',
      })),
    [bundle, materialsByUuid],
  );
  // 044: the boxes behind each synthetic holding (payload row), by its id
  const boxesByHolding = useMemo(
    () => new Map<number, BoxSpec[]>((bundle?.rows ?? []).map((r, i) => [-1 - i, r.boxes ?? []])),
    [bundle],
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
    () => aggregateCraftingMaterials(filteredHoldings, materials, items, allTiers),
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

  // the permalink reads the UNFILTERED rows: a visitor's own filters
  // never hide the cell a link points at (the flag gate stays)
  const boxesOpen = useMemo<{ row: CraftingMaterialRow; tier: number | null } | null>(() => {
    if (!matParam || bundle?.with_boxes !== true) return null;
    const row = craftingRows.find((r) => r.material.uuid === matParam);
    if (!row) return null;
    const t = tierParam === null ? NaN : Number(tierParam);
    return { row, tier: Number.isInteger(t) && t >= 0 ? t : null };
  }, [matParam, tierParam, craftingRows, bundle]);
  const openBoxes = (key: string | number, tier: number | null) =>
    setSearchParams(
      (p) => {
        p.set('mat', String(key));
        if (tier === null) p.delete('t');
        else p.set('t', String(tier));
        return p;
      },
      { replace: true },
    );
  const closeBoxes = () =>
    setSearchParams(
      (p) => {
        p.delete('mat');
        p.delete('t');
        return p;
      },
      { replace: true },
    );

  const nameSuggestions = useMemo(() => {
    if (!nameFilter.trim()) return [];
    const names = [...new Set(craftingRows.map((r) => displayMaterialName(r.material.name)))];
    return fuzzyFilter(nameFilter, names, (n) => n, 8, WORD_START_SCORE).filter(
      (n) => n.toLowerCase() !== nameFilter.trim().toLowerCase(),
    );
  }, [craftingRows, nameFilter]);

  const anyFilter = nameFilter !== '' || qMin !== '' || qMax !== '';
  const clearFilters = () => {
    setNameFilter('');
    setNamePicked(null);
    setQMin('');
    setQMax('');
  };

  if (isPending) return <Loading label="loading the list …" />;
  if (draft) {
    return (
      <p className={styles.hint}>
        This organisation&rsquo;s share links are paused while it has fewer
        than two contributing members. Check back later. <Link to="/">SC Bosun</Link>
      </p>
    );
  }
  if (consumed) {
    return (
      <p className={styles.hint}>
        This was a one-time link, and it has already been read. <Link to="/">SC Bosun</Link>
      </p>
    );
  }
  if (!bundle) {
    return (
      <p className={styles.hint}>
        There is no shared list at this link. <Link to="/">SC Bosun</Link>
      </p>
    );
  }

  const snapDate = new Date(bundle.snapshot_at);
  const snapshotAt = snapDate.toLocaleDateString('en-GB', { dateStyle: 'medium' });
  // HH:mm in the visitor's own timezone
  const snapshotTime = snapDate.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const pinned = bundle.game_version;
  // 050: a stash lens shares gear — no tiers, no boxes
  const isStash = bundle.kind === 'items';
  const withBoxes = bundle.with_boxes === true && !isStash;
  // the OWNER'S inventory patch (their rolled profile, stamped with
  // the payload), clean of build noise; the dataset build is only a
  // name-resolution detail and stays in the tooltip
  const inventoryPatch = patchOf(bundle.recorded_build ?? pinned?.build ?? '');
  const anyVisible = GROUPS.some((g) => visibleRows.some((r) => r.group === g.key));

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h2 className={styles.title}>{bundle.name}</h2>
        <p className={styles.meta}>
          {isStash ? 'shared gear' : 'shared stock'}
          {/* one name only: the Discord contact (when offered) IS the
              owner's name here; the handle covers the rest */}
          {bundle.discord ? (
            <>
              {' by '}
              <a
                className={styles.discordLink}
                href={`https://discord.com/users/${bundle.discord.id}`}
                target="_blank"
                rel="noreferrer"
                title="contact the owner on Discord"
              >
                @{bundle.discord.name} on Discord
              </a>
            </>
          ) : (
            bundle.owner ? ` by ${bundle.owner}` : ''
          )}
        </p>
        {bundle.live ? (
          <p className={styles.modeLive}>
            <strong>Live snapshot!</strong> This snapshot is up to date with the owner’s
            inventory and updates as changes happen.
          </p>
        ) : (
          <p className={styles.modeSnap}>
            <strong>Inventory snapshot!</strong> This snapshot was valid at {snapshotAt}{' '}
            {snapshotTime}.
          </p>
        )}
        {withBoxes && (
          <p className={styles.boxesNote}>
            <strong>Boxes included</strong> — click on any cell for box availability.
          </p>
        )}
        {bundle.description && (
          <blockquote className={styles.note}>
            <p className={styles.noteText}>{bundle.description}</p>
            <cite className={styles.noteCite}>
              — {bundle.discord?.name ?? bundle.owner ?? 'the owner'}, note to visitors
            </cite>
          </blockquote>
        )}
        {bundle.one_off && (
          <p className={styles.burnNote}>
            <strong>One-time link</strong>
            {bundle.owner_view
              ? ' — your own opens don’t burn it; it burns on the first read by anyone else.'
              : ' — it has now been read and will not open again. Copy what you need before closing this page.'}
          </p>
        )}
      </header>

      {bundle.rows.length === 0 ? (
        <p className={styles.hint}>Nothing on the shelf right now.</p>
      ) : isStash ? (
        <SharedStashList rows={bundle.rows} items={items} />
      ) : (
        <section>
          <div className={styles.filterBar}>
            <span className={styles.filterLabel}>filter</span>
            <div className={styles.field}>
              {namePicked ? (
                <button
                  className={styles.picked}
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
            <input
              className={styles.inputQ}
              placeholder="q ≥"
              inputMode="numeric"
              value={qMin}
              onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
            />
            <input
              className={styles.inputQ}
              placeholder="q ≤"
              inputMode="numeric"
              value={qMax}
              onChange={(e) => setQMax(e.target.value.replace(/\D/g, ''))}
            />
            {anyFilter && (
              <button className={styles.clearBtn} onClick={clearFilters}>
                clear ✕
              </button>
            )}
            <label
              className={styles.switchWrap}
              title="Hide materials with nothing shared under the current filters"
            >
              <input
                type="checkbox"
                className={styles.switchInput}
                checked={meaningfulOnly}
                onChange={(e) => setMeaningfulOnly(e.target.checked)}
              />
              <span className={styles.switchTrack}>
                <span className={styles.switchKnob} />
              </span>
              meaningful rows only
            </label>
          </div>

          {!anyVisible ? (
            <p className={styles.hint}>nothing matches the filters</p>
          ) : (
            GROUPS.map((g) => {
              const groupRows = visibleRows.filter((r) => r.group === g.key);
              if (groupRows.length === 0) return null;
              return (
                <section key={g.key} className={styles.group}>
                  <h3 className={styles.groupTitle}>{g.title}</h3>
                  <TierTable
                    headerLabel="Material"
                    headerLabelCompact="Mat."
                    rows={groupRows.map((r) => ({
                      key: r.material.uuid,
                      header: displayMaterialName(r.material.name),
                      perTier: r.perTier,
                      total: r.total,
                      unit: r.unit,
                    }))}
                    onCellClick={withBoxes ? (r, tier) => openBoxes(r.key, tier) : undefined}
                    onTotalClick={withBoxes ? (r) => openBoxes(r.key, null) : undefined}
                  />
                </section>
              );
            })
          )}
        </section>
      )}

      {boxesOpen && (
        <SharedBoxesDialog
          row={boxesOpen.row}
          tier={boxesOpen.tier}
          boxesByHolding={boxesByHolding}
          onClose={closeBoxes}
        />
      )}

      <p className={styles.foot}>
        <span>
          a <Link to="/">SC Bosun</Link> lens — what the owner chose to show
          {bundle.live ? ', kept fresh by their app' : ', frozen at the snapshot'}
          {' · user-shared content — '}
          <a href="https://discord.gg/T8fceZxsze" target="_blank" rel="noreferrer">
            report misuse
          </a>
        </span>
        {inventoryPatch && (
          <span
            className={styles.footPatch}
            title={pinned ? `names resolved against the ${pinned.channel} ${pinned.build} catalog` : undefined}
          >
            Inventory for patch: <strong>{inventoryPatch}</strong>
          </span>
        )}
      </p>
    </div>
  );
}

/**
 * 044: behind a cell of a link that opted in — per exact quality the
 * quantity this lens releases and its boxes, biggest first, in the
 * WTS wording, with one Copy for the lot. A line without boxes says
 * so: the owner never scanned them, or the description went stale.
 */
/** five rows or more go in two columns, the first column the longer one */
function splitRows<T>(rows: T[]): T[][] {
  if (rows.length < 5) return [rows];
  const half = Math.ceil(rows.length / 2);
  return [rows.slice(0, half), rows.slice(half)];
}

function SharedBoxesDialog({
  row,
  tier,
  boxesByHolding,
  onClose,
}: {
  row: CraftingMaterialRow;
  tier: number | null;
  boxesByHolding: Map<number, BoxSpec[]>;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  // v2: the address bar already points here; Link puts it on the clipboard
  const [linkCopied, setLinkCopied] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = displayMaterialName(row.material.name);
  const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
  // one entry per exact quality: the payload is already aggregated
  const lines = row.entries
    .filter((e) => tier === null || (e.quality !== null && tierIndexFor(e.quality) === tier))
    .map((e) => ({ e, boxes: boxesByHolding.get(e.holdingId) ?? [] }))
    .sort((a, b) => (b.e.quality ?? -1) - (a.e.quality ?? -1));
  // pieces (gems) are never boxed: the dialog is plain availability there
  const what = row.unit === 'scu' ? 'box availability' : 'availability';
  const qLabel = (q: number | null) => (q === null ? 'no quality' : `q${q}`);
  const text = lines
    .map(
      (l) =>
        `${name} ${qLabel(l.e.quality)} — ${formatQty(l.e.quantity)} ${unitLabel}` +
        (l.boxes.length > 0 ? `\n${boxesAsText(l.boxes)}` : ''),
    )
    .join('\n\n');
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  const copyLink = async () => {
    await navigator.clipboard.writeText(pageLink());
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1600);
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={what}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.dialogHeader}>
          <h4 className={styles.dialogTitle}>
            {name}
            <span className={styles.dialogMeta}>
              {' '}· {what}{tier !== null && ` · T${tier}`}
            </span>
          </h4>
          <button
            className={styles.copyBtn}
            disabled={copied}
            title="copy these lines as chat text"
            onClick={() => void copy()}
          >
            {copied ? 'Copied ✓' : 'Copy'}
          </button>
          <button
            className={styles.copyBtn}
            disabled={linkCopied}
            title="copy a link that opens this very cell"
            onClick={() => void copyLink()}
          >
            {linkCopied ? 'Link copied ✓' : 'Link'}
          </button>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        {lines.map((l) => (
          <section key={l.e.holdingId} className={styles.boxLine}>
            <p className={styles.boxLineHead}>
              {qLabel(l.e.quality)} · {formatQty(l.e.quantity)} {unitLabel}
            </p>
            {l.boxes.length > 0 ? (
              // one glyph per box row, biggest first, its content after the
              // glyph: the size for a full box, the fill for a partial one
              // (first-timers do not read the glyphs — owner, 2026-12-08).
              // A long list is cut in half into two columns side by side.
              <div className={styles.boxCols}>
                {splitRows([...l.boxes].sort((a, b) => b.capacity - a.capacity || b.fill - a.fill)).map(
                  (col, c) => (
                    <ul key={c} className={styles.boxRows}>
                      {col.map((b, i) => (
                        <li key={i} className={styles.boxRow} aria-label={describeBox(b)}>
                          <span className={styles.boxCount}>{b.count > 1 ? `${b.count}×` : ''}</span>
                          <BoxGlyph capacity={b.capacity} />
                          <span className={styles.boxFill}>{formatQty(fillIsFull(b) ? b.capacity : b.fill)}</span>
                        </li>
                      ))}
                    </ul>
                  ),
                )}
              </div>
            ) : row.unit === 'scu' ? (
              <p className={styles.boxUnknown}>boxes not recorded — ask the owner</p>
            ) : null /* pieces (gems) are never boxed: the line is the whole answer */}
          </section>
        ))}
      </div>
    </div>
  );
}
