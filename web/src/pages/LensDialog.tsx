/**
 * The lens manager (021): create, order and edit lenses — each a
 * self-contained outbound filter, rules read top to bottom, first
 * match decides, reserves always first, nothing exposed until an
 * include says so. The preview answers "what does this lens expose
 * RIGHT NOW" live while editing; WTS copy and the share link work
 * from the saved lens (sharing is disabled while edits are unsaved,
 * so the link never diverges from what the editor shows).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import {
  MAX_LENSES,
  MAX_RULES,
  toRuleSpecs,
  useCreateLens,
  useDeleteLens,
  useLenses,
  useLensExposure,
  useSaveLens,
  useSwapLenses,
  type LensRuleRow,
  type NewLensRule,
} from '@/lib/api/lenses';
import {
  exposureToPayload,
  lensShareUrl,
  useLensShare,
  useShareLens,
  useStopSharingLens,
} from '@/lib/api/lensShare';
import { exposureToWtsRows } from '@/lib/lensExposure';
import { formatQty } from '@/lib/quantity';
import type { ItemRow, MaterialRow } from '@/types/crafting';
import { WtsDialog } from './WtsDialog';
import styles from './LensDialog.module.scss';

interface SubjectPick {
  uuid: string;
  name: string;
  unit: 'scu' | 'count';
}

interface EditRule {
  key: number;
  kind: 'include' | 'exclude' | 'reserve';
  subjectUuid: string | null;
  subjectName: string | null;
  unit: 'scu' | 'count' | null;
  qMin: string;
  qMax: string;
  cap: string;
  query: string;
}

const KIND_LABEL = { include: 'expose', exclude: 'hide', reserve: 'keep' } as const;
const KIND_HINT = {
  include: 'expose the matching stock (up to the cap, best quality first)',
  exclude: 'hide the matching stock from this lens',
  reserve: 'keep this much back for yourself — runs before everything else',
} as const;

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));

function fromRows(rows: LensRuleRow[], nameOf: (uuid: string) => string, keyFrom: number): EditRule[] {
  return rows.map((r, i) => ({
    key: keyFrom + i,
    kind: r.kind,
    subjectUuid: r.subject_uuid,
    subjectName: r.subject_uuid ? nameOf(r.subject_uuid) : null,
    unit: r.unit,
    qMin: r.quality_min === null ? '' : String(r.quality_min),
    qMax: r.quality_max === null ? '' : String(r.quality_max),
    cap: r.max_quantity === null ? '' : String(Number(r.max_quantity)),
    query: '',
  }));
}

/** what Save would write — also the dirty-check fingerprint */
function toNewRules(rules: EditRule[]): NewLensRule[] {
  return rules.map((r) => ({
    kind: r.kind,
    subject_uuid: r.subjectUuid,
    quality_min: num(r.qMin),
    quality_max: num(r.qMax),
    max_quantity: num(r.cap),
    unit: r.unit,
  }));
}

export function LensDialog({
  versionId,
  materials,
  items,
  initialLensId,
  onClose,
}: {
  versionId: number | null;
  materials: MaterialRow[];
  items: ItemRow[];
  initialLensId: number | null;
  onClose: () => void;
}) {
  const { data } = useLenses();
  const lenses = data?.lenses ?? [];
  const createLens = useCreateLens();
  const deleteLens = useDeleteLens();
  const swapLenses = useSwapLenses();
  const saveLens = useSaveLens();
  const shareLens = useShareLens();
  const stopSharing = useStopSharingLens();

  const [selectedId, setSelectedId] = useState<number | null>(initialLensId);
  const [name, setName] = useState('');
  const [rules, setRules] = useState<EditRule[]>([]);
  const [baseline, setBaseline] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [wtsOpen, setWtsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const nextKey = useRef(1);

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const nameOf = (uuid: string): string => {
    const m = materialsByUuid.get(uuid);
    if (m) return displayMaterialName(m.name);
    return itemsByUuid.get(uuid)?.name ?? '(unknown)';
  };

  const selected = lenses.find((l) => l.id === selectedId) ?? null;
  const storedRules = useMemo(
    () => (data?.rules ?? []).filter((r) => r.lens_id === selectedId),
    [data, selectedId],
  );

  // (re)load the editor when the selection changes — never while the
  // user is mid-edit on the same lens (refetches must not clobber)
  const loadedFor = useRef<number | null>(null);
  useEffect(() => {
    if (selected === null || loadedFor.current === selected.id) return;
    loadedFor.current = selected.id;
    const edit = fromRows(storedRules, nameOf, nextKey.current);
    nextKey.current += edit.length;
    setName(selected.name);
    setRules(edit);
    setBaseline(JSON.stringify({ name: selected.name, rules: toNewRules(edit) }));
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, storedRules]);

  const dirty =
    selected !== null && JSON.stringify({ name, rules: toNewRules(rules) }) !== baseline;

  // live preview: free stock through the rules AS EDITED
  const specs = useMemo(
    () => (selected ? toRuleSpecs(
      toNewRules(rules).map((r, i) => ({ ...r, id: i, lens_id: selected.id, position: i })),
      selected.id,
    ) : null),
    [rules, selected],
  );
  const exposure = useLensExposure(specs, versionId);

  const { data: share } = useLensShare(selectedId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // subject candidates: every material (gems count in pieces) and
  // every item — stash items are shareable stock too
  const candidates = useMemo<SubjectPick[]>(() => {
    const gemCommodities = new Set(
      items.filter((i) => i.commodity_uuid !== null).map((i) => i.commodity_uuid!),
    );
    return [
      ...materials.map((m) => ({
        uuid: m.uuid,
        name: displayMaterialName(m.name),
        unit: gemCommodities.has(m.uuid) ? ('count' as const) : ('scu' as const),
      })),
      ...items.map((i) => ({ uuid: i.uuid, name: i.name, unit: 'count' as const })),
    ];
  }, [materials, items]);

  const patch = (key: number, p: Partial<EditRule>) =>
    setRules((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const addRule = (kind: EditRule['kind']) =>
    setRules((rs) => [
      ...rs,
      {
        key: nextKey.current++,
        kind,
        subjectUuid: null,
        subjectName: null,
        unit: null,
        qMin: '',
        qMax: '',
        cap: '',
        query: '',
      },
    ]);
  const moveRule = (key: number, dir: -1 | 1) =>
    setRules((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = () => {
    if (!selected) return;
    saveLens.mutate(
      {
        lensId: selected.id,
        name: name.trim() || selected.name,
        rules: toNewRules(rules),
        oldRuleIds: storedRules.map((r) => r.id),
      },
      {
        onSuccess: () =>
          setBaseline(JSON.stringify({ name: name.trim() || selected.name, rules: toNewRules(rules) })),
      },
    );
  };

  const copyLink = async (slug: string) => {
    await navigator.clipboard.writeText(lensShareUrl(slug));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const err =
    saveLens.error ?? createLens.error ?? deleteLens.error ?? shareLens.error ?? stopSharing.error;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <h3 className={styles.title}>Lenses</h3>
          <span className={styles.subtitle}>
            what of yours the world may see — each lens an independent window
          </span>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.columns}>
          <aside className={styles.list}>
            {lenses.map((l, i) => (
              <div key={l.id} className={l.id === selectedId ? styles.lensRowActive : styles.lensRow}>
                <button className={styles.lensName} onClick={() => setSelectedId(l.id)}>
                  {l.name}
                </button>
                <button
                  className={styles.tinyBtn}
                  title="move up"
                  disabled={i === 0 || swapLenses.isPending}
                  onClick={() => swapLenses.mutate([l, lenses[i - 1]])}
                >
                  ↑
                </button>
                <button
                  className={styles.tinyBtn}
                  title="move down"
                  disabled={i === lenses.length - 1 || swapLenses.isPending}
                  onClick={() => swapLenses.mutate([l, lenses[i + 1]])}
                >
                  ↓
                </button>
              </div>
            ))}
            <button
              className={styles.newBtn}
              disabled={lenses.length >= MAX_LENSES || createLens.isPending}
              title={lenses.length >= MAX_LENSES ? `up to ${MAX_LENSES} lenses` : undefined}
              onClick={() =>
                createLens.mutate(
                  { name: 'New lens', position: lenses.length },
                  { onSuccess: (row) => setSelectedId(row.id) },
                )
              }
            >
              + New lens
            </button>
          </aside>

          {selected === null ? (
            <section className={styles.editor}>
              <p className={styles.hint}>
                {lenses.length === 0
                  ? 'No lenses yet. A lens is a saved selection over your own stock — “Iron up to q900, all Aluminum, keep 0.5 of the q970 for me” — for viewing, sell posts and share links.'
                  : 'Pick a lens on the left.'}
              </p>
            </section>
          ) : (
            <section className={styles.editor}>
              <div className={styles.nameRow}>
                <input
                  className={styles.nameInput}
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
                {confirmDelete ? (
                  <button
                    className={styles.dangerBtn}
                    onClick={() => {
                      deleteLens.mutate(selected.id);
                      loadedFor.current = null;
                      setSelectedId(null);
                    }}
                  >
                    delete for sure
                  </button>
                ) : (
                  <button className={styles.tinyBtn} title="delete this lens" onClick={() => setConfirmDelete(true)}>
                    ✕ delete
                  </button>
                )}
              </div>

              <div className={styles.rules}>
                {rules.length === 0 && (
                  <p className={styles.hint}>
                    A new lens exposes nothing. Add an “expose” rule to open the window.
                  </p>
                )}
                {rules.map((r, i) => (
                  <div key={r.key} className={styles.ruleRow}>
                    <select
                      className={styles.kind}
                      title={KIND_HINT[r.kind]}
                      value={r.kind}
                      onChange={(e) => patch(r.key, { kind: e.target.value as EditRule['kind'] })}
                    >
                      {(['include', 'exclude', 'reserve'] as const).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    <div className={styles.subject}>
                      {r.subjectUuid !== null ? (
                        <button
                          className={styles.picked}
                          title="match everything instead"
                          onClick={() =>
                            patch(r.key, { subjectUuid: null, subjectName: null, unit: null, query: '' })
                          }
                        >
                          {r.subjectName} ✕
                        </button>
                      ) : (
                        <Autocomplete
                          placeholder="everything…"
                          query={r.query}
                          onQuery={(q) => patch(r.key, { query: q })}
                          hits={r.query.trim() ? fuzzyFilter(r.query, candidates, (c) => c.name, 8) : []}
                          keyOf={(c) => c.uuid}
                          renderHit={(c) => c.name}
                          onPick={(c) =>
                            patch(r.key, {
                              subjectUuid: c.uuid,
                              subjectName: c.name,
                              unit: c.unit,
                              query: '',
                            })
                          }
                        />
                      )}
                    </div>
                    <input
                      className={styles.inputQ}
                      placeholder="q ≥"
                      inputMode="numeric"
                      value={r.qMin}
                      onChange={(e) => patch(r.key, { qMin: e.target.value.replace(/\D/g, '') })}
                    />
                    <input
                      className={styles.inputQ}
                      placeholder="q ≤"
                      inputMode="numeric"
                      value={r.qMax}
                      onChange={(e) => patch(r.key, { qMax: e.target.value.replace(/\D/g, '') })}
                    />
                    <input
                      className={styles.inputCap}
                      placeholder={r.kind === 'reserve' ? 'qty' : 'cap'}
                      inputMode="decimal"
                      title={r.kind === 'reserve' ? 'how much to keep back (empty = all it matches)' : 'at most this much exposed (empty = no cap)'}
                      value={r.cap}
                      onChange={(e) => patch(r.key, { cap: e.target.value.replace(/[^\d.]/g, '') })}
                    />
                    <span className={styles.unit}>{r.unit === 'count' ? 'pcs' : r.unit === 'scu' ? 'SCU' : ''}</span>
                    <button className={styles.tinyBtn} title="earlier" disabled={i === 0} onClick={() => moveRule(r.key, -1)}>
                      ↑
                    </button>
                    <button
                      className={styles.tinyBtn}
                      title="later"
                      disabled={i === rules.length - 1}
                      onClick={() => moveRule(r.key, 1)}
                    >
                      ↓
                    </button>
                    <button
                      className={styles.tinyBtn}
                      title="remove rule"
                      onClick={() => setRules((rs) => rs.filter((x) => x.key !== r.key))}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <div className={styles.addRow}>
                  {(['include', 'exclude', 'reserve'] as const).map((k) => (
                    <button
                      key={k}
                      className={styles.addBtn}
                      title={KIND_HINT[k]}
                      disabled={rules.length >= MAX_RULES}
                      onClick={() => addRule(k)}
                    >
                      + {KIND_LABEL[k]}
                    </button>
                  ))}
                  {rules.length >= MAX_RULES && (
                    <span className={styles.hint}>up to {MAX_RULES} rules per lens</span>
                  )}
                </div>
              </div>

              <div className={styles.preview}>
                <h4 className={styles.previewTitle}>
                  Exposes{dirty ? ' (as edited — unsaved)' : ''}
                </h4>
                {exposure.exposed.length === 0 ? (
                  <p className={styles.hint}>nothing — the window is shut</p>
                ) : (
                  <table className={styles.previewTable}>
                    <tbody>
                      {[...exposure.exposed]
                        .sort((a, b) => nameOf(a.subjectUuid).localeCompare(nameOf(b.subjectUuid)))
                        .map((l) => (
                          <tr key={`${l.subjectUuid}:${l.quality ?? 'x'}`}>
                            <td>{nameOf(l.subjectUuid)}</td>
                            <td className={styles.num}>{l.quality === null ? '—' : `q${l.quality}`}</td>
                            <td className={styles.num}>
                              {formatQty(l.quantity)} {l.unit === 'scu' ? 'SCU' : 'pcs'}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                {exposure.withheld.length > 0 && (
                  <p className={styles.withheld}>
                    kept for you:{' '}
                    {exposure.withheld
                      .map(
                        (l) =>
                          `${nameOf(l.subjectUuid)} ${l.quality === null ? '' : `q${l.quality} `}${formatQty(l.quantity)} ${l.unit === 'scu' ? 'SCU' : 'pcs'}`,
                      )
                      .join(' · ')}
                  </p>
                )}
              </div>

              <div className={styles.shareRow}>
                <button
                  className={styles.ghostBtn}
                  disabled={exposure.exposed.length === 0}
                  onClick={() => setWtsOpen(true)}
                >
                  Sell post…
                </button>
                {share && share.revoked_at === null ? (
                  <>
                    <button className={styles.ghostBtn} disabled={copied} onClick={() => void copyLink(share.slug)}>
                      {copied ? 'Copied ✓' : 'Copy link'}
                    </button>
                    <button
                      className={styles.ghostBtn}
                      disabled={dirty || shareLens.isPending}
                      title={dirty ? 'save first — the link shares the saved lens' : 'freeze a fresh snapshot into the same link'}
                      onClick={() =>
                        shareLens.mutate({
                          lensId: selected.id,
                          versionId,
                          payload: exposureToPayload(name.trim() || selected.name, exposure.exposed),
                        })
                      }
                    >
                      Refresh snapshot
                    </button>
                    <button className={styles.ghostBtn} onClick={() => stopSharing.mutate(selected.id)}>
                      Stop sharing
                    </button>
                    <span className={styles.shareMeta}>
                      snapshot {new Date(share.snapshot_at).toLocaleDateString()}
                    </span>
                  </>
                ) : (
                  <button
                    className={styles.ghostBtn}
                    disabled={dirty || shareLens.isPending}
                    title={
                      dirty
                        ? 'save first — the link shares the saved lens'
                        : 'publish a frozen snapshot of what this lens exposes at a public link'
                    }
                    onClick={() =>
                      shareLens.mutate({
                        lensId: selected.id,
                        versionId,
                        payload: exposureToPayload(name.trim() || selected.name, exposure.exposed),
                      })
                    }
                  >
                    {share && share.revoked_at !== null ? 'Share again (same link)' : 'Share link…'}
                  </button>
                )}
              </div>

              <footer className={styles.foot}>
                {err && <span className={styles.error}>{(err as Error).message}</span>}
                <button className={styles.saveBtn} disabled={!dirty || saveLens.isPending} onClick={save}>
                  {saveLens.isPending ? 'Saving…' : 'Save lens'}
                </button>
              </footer>
            </section>
          )}
        </div>

        {wtsOpen && (
          <WtsDialog rows={exposureToWtsRows(exposure.exposed, nameOf)} onClose={() => setWtsOpen(false)} />
        )}
      </div>
    </div>
  );
}
