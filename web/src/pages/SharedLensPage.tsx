/**
 * The public lens view (021): what a lens share link shows — the
 * owner's frozen advert of "what I can spare", read-only, resolved
 * against the catalog version the owner shared with. Anonymous by
 * design; the shared_lens RPC is the only thing it asks the backend
 * for besides the public catalog snapshot.
 */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { Loading } from '@/components/Loading/Loading';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useSharedLens } from '@/lib/api/lensShare';
import { displayMaterialName } from '@/lib/elementCodes';
import { formatQty } from '@/lib/quantity';
import styles from './SharedLensPage.module.scss';

export function SharedLensPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { selected: fallbackVersion } = useGameVersion();
  const { data: answer, isPending } = useSharedLens(slug);
  const tombstone = answer?.revoked ? answer : null;
  const bundle = answer && !answer.revoked ? answer : null;
  // the pinned catalog wins; the visitor's own selection is a fallback
  const version = bundle?.game_version ?? fallbackVersion;
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const nameOf = (uuid: string): string => {
    const m = materialsByUuid.get(uuid);
    if (m) return displayMaterialName(m.name);
    return itemsByUuid.get(uuid)?.name ?? '(not in this dataset)';
  };

  if (isPending) return <Loading label="loading the list …" />;
  if (tombstone) {
    return (
      <p className={styles.hint}>
        This list is no longer shared. <Link to="/">SC Bosun</Link>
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

  const rows = [...bundle.rows].sort(
    (a, b) =>
      nameOf(a.subject_uuid).localeCompare(nameOf(b.subject_uuid)) ||
      (b.quality ?? -1) - (a.quality ?? -1),
  );
  const snapshotAt = new Date(bundle.snapshot_at).toLocaleDateString('en-GB', {
    dateStyle: 'medium',
  });
  const pinned = bundle.game_version;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h2 className={styles.title}>{bundle.lens.name}</h2>
        <p className={styles.meta}>
          shared stock{bundle.owner ? ` by ${bundle.owner}` : ''}
          <span
            className={styles.snapshotMeta}
            title={pinned ? `names resolved against the ${pinned.channel} ${pinned.build} catalog` : undefined}
          >
            {' '}
            · snapshot {snapshotAt}
            {pinned ? ` · ${pinned.channel} ${pinned.build}` : ''}
          </span>
        </p>
      </header>

      {rows.length === 0 ? (
        <p className={styles.hint}>Nothing on the shelf right now.</p>
      ) : (
        <table className={styles.table}>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.subject_uuid}:${r.quality ?? 'x'}`}>
                <td>{nameOf(r.subject_uuid)}</td>
                <td className={styles.num}>{r.quality === null ? '—' : `q${r.quality}`}</td>
                <td className={styles.num}>
                  {formatQty(r.quantity)} {r.unit === 'scu' ? 'SCU' : 'pcs'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className={styles.foot}>
        a <Link to="/">SC Bosun</Link> lens — what the owner chose to show, frozen at the
        snapshot
      </p>
    </div>
  );
}
