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
 * catalog snapshot.
 */
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { Loading } from '@/components/Loading/Loading';
import { TierTable } from '@/components/TierTable/TierTable';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useSharedLens } from '@/lib/api/lensShare';
import { aggregateCraftingMaterials, useAllQualityTiers } from '@/lib/api/materials';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { patchOf } from '@/lib/patch';
import type { HoldingRow } from '@/types/materials';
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
          shared stock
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
                  />
                </section>
              );
            })
          )}
        </section>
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
