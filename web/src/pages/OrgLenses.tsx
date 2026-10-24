/**
 * Org lenses on the org page (022, 00072): the 021 rule chain run over
 * the contributions pool, owner-managed, member-visible. Share links
 * ride the 021 machinery — named, live / snapshot / one-off — and are
 * disabled with a reason while the org is a draft. A compact rule
 * editor (kind, subject, quality window, cap, break) with a live
 * "what this exposes" total; the full tinted-grid preview stays the
 * personal Lenses tab's luxury for now (refinement pass).
 */
import { useMemo, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useCurrentBuild } from '@/lib/currentBuild';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { toRuleSpecs, type LensRuleRow } from '@/lib/api/lenses';
import { lensShareUrl, rowsPayload } from '@/lib/api/lensShare';
import {
  MAX_ORG_LENSES,
  useCreateOrgLens,
  useCreateOrgLensShare,
  useDeleteOrgLens,
  useDeleteOrgLensShare,
  useOrgContributions,
  useOrgLenses,
  useSaveOrgLens,
  useOrgLensShares,
} from '@/lib/api/orgs';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import { lensExposure } from '@/lib/lensExposure';
import { contributionsToStock } from '@/lib/orgLensStock';
import { formatQty, round3 } from '@/lib/quantity';
import styles from './OrgLenses.module.scss';

type EditRule = Omit<LensRuleRow, 'id' | 'lens_id' | 'position'> & { key: number };
let ruleKey = 1;

export function OrgLenses({
  orgId,
  isOwner,
  isDraft,
  onError,
}: {
  orgId: number;
  isOwner: boolean;
  isDraft: boolean;
  onError: (e: { message: string }) => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: lensData } = useOrgLenses(orgId);
  const { data: contributions = [] } = useOrgContributions(orgId);
  const { data: items = [] } = useItems(versionId);
  const lenses = lensData?.lenses ?? [];
  const { data: shares = [] } = useOrgLensShares(orgId, lenses.map((l) => l.id));
  const createLens = useCreateOrgLens(orgId);
  const deleteLens = useDeleteOrgLens(orgId);
  const createShare = useCreateOrgLensShare(orgId);
  const deleteShare = useDeleteOrgLensShare(orgId);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const itemCommodity = useMemo(
    () => new Map(items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  const stock = useMemo(() => contributionsToStock(contributions), [contributions]);

  if (!isOwner && lenses.length === 0) return null;

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Org lenses</h2>
      {lenses.length === 0 && (
        <p className={styles.hint}>
          An org lens decides what of the pool a share link shows —
          {isOwner ? ' name one below to start.' : ' none defined yet.'}
        </p>
      )}
      <ul className={styles.lensList}>
        {lenses.map((lens) => {
          const specs = toRuleSpecs(lensData?.rules ?? [], lens.id);
          const exposure = lensExposure(specs, stock, itemCommodity);
          const total = round3(exposure.exposed.reduce((a, l) => a + l.quantity, 0));
          const lensShares = shares.filter((s) => s.lens_id === lens.id);
          return (
            <li key={lens.id} className={styles.lens}>
              <div className={styles.lensHead}>
                <span className={styles.lensName}>{lens.name}</span>
                <span className={styles.hint}>
                  exposes {exposure.exposed.length} line{exposure.exposed.length === 1 ? '' : 's'} · {formatQty(total)} total
                </span>
                {isOwner && (
                  <span className={styles.lensActs}>
                    <button type="button" className={styles.act} onClick={() => setEditing(editing === lens.id ? null : lens.id)}>
                      {editing === lens.id ? 'close' : 'edit rules'}
                    </button>
                    <button type="button" className={styles.act} onClick={() => deleteLens.mutate(lens.id, { onError })}>
                      delete
                    </button>
                  </span>
                )}
              </div>

              {editing === lens.id && (
                <RuleEditor
                  orgId={orgId}
                  lensId={lens.id}
                  lensName={lens.name}
                  existing={(lensData?.rules ?? []).filter((r) => r.lens_id === lens.id)}
                  onDone={() => setEditing(null)}
                  onError={onError}
                />
              )}

              {isOwner && (
                <div className={styles.shareRow}>
                  {isDraft ? (
                    <span className={styles.hint}>
                      share links are off while the org is a draft (two contributing members required)
                    </span>
                  ) : (
                    <ShareMint
                      disabled={createShare.isPending}
                      onMint={(name, mode) =>
                        createShare.mutate(
                          {
                            lens_id: lens.id,
                            name,
                            live: mode === 'live',
                            one_off: mode === 'one-off',
                            payload: rowsPayload(exposure.exposed),
                            game_version_id: versionId,
                            recorded_build: currentBuild || null,
                          },
                          { onError },
                        )
                      }
                    />
                  )}
                </div>
              )}

              {lensShares.length > 0 && (
                <ul className={styles.shareList}>
                  {lensShares.map((s) => (
                    <li key={s.id} className={styles.share}>
                      <span className={styles.shareName}>{s.name}</span>
                      <span className={styles.badge}>
                        {s.one_off ? (s.consumed_at !== null ? 'burned' : 'one-off') : s.live ? 'live' : 'snapshot'}
                      </span>
                      {isDraft && <span className={styles.badgeDark}>dark (draft)</span>}
                      <button
                        type="button"
                        className={styles.act}
                        onClick={() => {
                          void navigator.clipboard.writeText(lensShareUrl(s.slug)).then(() => {
                            setCopied(s.id);
                            window.setTimeout(() => setCopied(null), 1500);
                          });
                        }}
                      >
                        {copied === s.id ? 'copied' : 'copy link'}
                      </button>
                      {isOwner && (
                        <button type="button" className={styles.act} onClick={() => deleteShare.mutate(s.id, { onError })}>
                          delete
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {isOwner && lenses.length < MAX_ORG_LENSES && (
        <form
          className={styles.addRow}
          onSubmit={(e) => {
            e.preventDefault();
            const name = newName.trim();
            if (name.length === 0) return;
            createLens.mutate({ name, position: lenses.length }, { onError });
            setNewName('');
          }}
        >
          <input
            value={newName}
            maxLength={80}
            placeholder="new org lens name"
            onChange={(e) => setNewName(e.target.value)}
          />
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={newName.trim().length === 0 || createLens.isPending}
          >
            create
          </button>
        </form>
      )}
    </section>
  );
}

function ShareMint({
  disabled,
  onMint,
}: {
  disabled: boolean;
  onMint: (name: string, mode: 'live' | 'snapshot' | 'one-off') => void;
}) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'live' | 'snapshot' | 'one-off'>('live');
  return (
    <>
      <input
        value={name}
        maxLength={20}
        placeholder="link name"
        onChange={(e) => setName(e.target.value)}
      />
      <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
        <option value="live">live</option>
        <option value="snapshot">snapshot</option>
        <option value="one-off">one-off</option>
      </select>
      <button
        type="button"
        disabled={disabled || name.trim().length === 0}
        onClick={() => {
          onMint(name.trim(), mode);
          setName('');
        }}
      >
        mint link
      </button>
    </>
  );
}

function RuleEditor({
  orgId,
  lensId,
  lensName,
  existing,
  onDone,
  onError,
}: {
  orgId: number;
  lensId: number;
  lensName: string;
  existing: LensRuleRow[];
  onDone: () => void;
  onError: (e: { message: string }) => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const save = useSaveOrgLens(orgId);
  const [rules, setRules] = useState<EditRule[]>(
    existing.map((r) => ({
      key: ruleKey++,
      kind: r.kind,
      subject_uuid: r.subject_uuid,
      quality_min: r.quality_min,
      quality_max: r.quality_max,
      max_quantity: r.max_quantity,
      unit: r.unit,
      is_final: r.is_final,
    })),
  );
  const [query, setQuery] = useState('');
  const nameOf = useMemo(() => {
    const m = new Map(materials.map((x) => [x.uuid, displayMaterialName(x.name)]));
    return (uuid: string | null) => (uuid === null ? 'everything' : (m.get(uuid) ?? uuid.slice(0, 8)));
  }, [materials]);
  const hits = useMemo(
    () => (query.trim() === '' ? [] : fuzzyFilter(query, materials, (m) => displayMaterialName(m.name), 8)),
    [materials, query],
  );

  const patch = (key: number, p: Partial<EditRule>) =>
    setRules((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  return (
    <div className={styles.editor}>
      <ul className={styles.ruleList}>
        {rules.map((r, i) => (
          <li key={r.key} className={styles.rule}>
            <select value={r.kind} onChange={(e) => patch(r.key, { kind: e.target.value as EditRule['kind'] })}>
              <option value="include">expose</option>
              <option value="exclude">hide</option>
              <option value="reserve">keep</option>
              <option value="cap">cap</option>
            </select>
            <span className={styles.ruleSubject}>{nameOf(r.subject_uuid)}</span>
            <input
              type="number" min={0} max={1000} placeholder="q min"
              className={styles.qInput}
              value={r.quality_min ?? ''}
              onChange={(e) => patch(r.key, { quality_min: e.target.value === '' ? null : Number(e.target.value) })}
            />
            <input
              type="number" min={0} max={1000} placeholder="q max"
              className={styles.qInput}
              value={r.quality_max ?? ''}
              onChange={(e) => patch(r.key, { quality_max: e.target.value === '' ? null : Number(e.target.value) })}
            />
            <input
              type="number" min={0} step="0.001" placeholder="qty cap"
              className={styles.qInput}
              value={r.max_quantity ?? ''}
              onChange={(e) =>
                patch(r.key, {
                  max_quantity: e.target.value === '' ? null : Number(e.target.value),
                  unit: e.target.value === '' ? null : (r.unit ?? 'scu'),
                })
              }
            />
            <label className={styles.breakChk}>
              <input
                type="checkbox"
                checked={r.is_final}
                onChange={(e) => patch(r.key, { is_final: e.target.checked })}
              />
              break
            </label>
            <span className={styles.ruleActs}>
              <button type="button" disabled={i === 0} onClick={() => setRules((rs) => { const c = [...rs]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>↑</button>
              <button type="button" disabled={i === rules.length - 1} onClick={() => setRules((rs) => { const c = [...rs]; [c[i], c[i + 1]] = [c[i + 1], c[i]]; return c; })}>↓</button>
              <button type="button" onClick={() => setRules((rs) => rs.filter((x) => x.key !== r.key))}>×</button>
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.addRule}>
        <Autocomplete
          placeholder="add a rule for… (pick 'everything' below)"
          query={query}
          onQuery={setQuery}
          hits={hits}
          keyOf={(m) => m.uuid}
          renderHit={(m) => displayMaterialName(m.name)}
          onPick={(m) => {
            setRules((rs) => [
              ...rs,
              { key: ruleKey++, kind: 'include', subject_uuid: m.uuid, quality_min: null, quality_max: null, max_quantity: null, unit: null, is_final: false },
            ]);
            setQuery('');
          }}
        />
        <button
          type="button"
          onClick={() =>
            setRules((rs) => [
              ...rs,
              { key: ruleKey++, kind: 'include', subject_uuid: null, quality_min: null, quality_max: null, max_quantity: null, unit: null, is_final: false },
            ])
          }
        >
          + everything rule
        </button>
      </div>
      <div className={styles.editorActs}>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              {
                lensId,
                name: lensName,
                rules: rules.map(({ key: _k, ...r }) => r),
                oldRuleIds: existing.map((r) => r.id),
              },
              { onSuccess: onDone, onError },
            )
          }
        >
          save rules
        </button>
        <button type="button" onClick={onDone}>cancel</button>
      </div>
    </div>
  );
}
