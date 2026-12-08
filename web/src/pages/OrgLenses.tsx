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
import {
  QuantityControl,
  effectiveScope,
  type RuleUnits,
} from '@/components/LensRuleControls/QuantityControl';
import { SubjectPicker } from '@/components/LensRuleControls/SubjectPicker';
import { useCurrentBuild } from '@/lib/currentBuild';
import { useBlueprints, useItems, useMaterials } from '@/lib/api/crafting';
import { toRuleSpecs, type LensRuleRow } from '@/lib/api/lenses';
import { lensShareUrl, rowsPayload } from '@/lib/api/lensShare';
import {
  MAX_ORG_LENSES,
  contributionsOfShelf,
  type OrgContributionRow,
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
import { categoryMap, lensExposure } from '@/lib/lensExposure';
import { contributionsToStock, orgGearCategories, orgStashPayload } from '@/lib/orgLensStock';
import { itemCategoryOptions, stashTypeOf } from '@/lib/stashLens';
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
  const { data: materials = [] } = useMaterials(versionId);
  const lenses = lensData?.lenses ?? [];
  const { data: shares = [] } = useOrgLensShares(orgId, lenses.map((l) => l.id));
  const createLens = useCreateOrgLens(orgId);
  const deleteLens = useDeleteOrgLens(orgId);
  const createShare = useCreateOrgLensShare(orgId);
  const deleteShare = useDeleteOrgLensShare(orgId);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<'materials' | 'items'>('materials');
  const [editing, setEditing] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const itemCommodity = useMemo(
    () => new Map(items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  // 050: an org lens runs over ONE shelf of the pool, by its kind
  const stock = useMemo(() => contributionsToStock(contributionsOfShelf(contributions, 'materials')), [contributions]);
  const gear = useMemo(() => contributionsOfShelf(contributions, 'items'), [contributions]);
  const gearStock = useMemo(() => contributionsToStock(gear), [gear]);
  const anyStash = lenses.some((l) => l.kind === 'items');
  const { data: blueprints = [] } = useBlueprints(anyStash ? versionId : null);
  const itemCategories = useMemo(() => orgGearCategories(items, blueprints, gear), [items, blueprints, gear]);
  const noBridge = useMemo(() => new Map<string, string>(), []);
  const fullKinds = (['materials', 'items'] as const).filter(
    (k) => lenses.filter((l) => l.kind === k).length >= MAX_ORG_LENSES,
  );

  if (!isOwner && lenses.length === 0) return null;

  return (
    <section className={styles.section}>
      {lenses.length === 0 && (
        <p className={styles.hint}>
          An org lens decides what of the pool a share link shows —
          {isOwner ? ' name one below to start.' : ' none defined yet.'}
        </p>
      )}
      <ul className={styles.lensList}>
        {lenses.map((lens) => {
          const specs = toRuleSpecs(lensData?.rules ?? [], lens.id);
          const isStash = lens.kind === 'items';
          const exposure = isStash
            ? lensExposure(specs, gearStock, noBridge, itemCategories)
            : lensExposure(specs, stock, itemCommodity, categoryMap(materials));
          const total = round3(exposure.exposed.reduce((a, l) => a + l.quantity, 0));
          const lensShares = shares.filter((s) => s.lens_id === lens.id);
          return (
            <li key={lens.id} className={styles.lens}>
              <div className={styles.lensHead}>
                <span className={styles.lensName}>{lens.name}</span>
                <span className={styles.hint}>{isStash ? 'stash' : 'materials'} ·</span>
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
                  gear={isStash ? gear : null}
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
                            payload: isStash ? orgStashPayload(exposure.exposed, gear) : rowsPayload(exposure.exposed),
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

      {isOwner && fullKinds.length < 2 && (
        <form
          className={styles.addRow}
          onSubmit={(e) => {
            e.preventDefault();
            const name = newName.trim();
            if (name.length === 0) return;
            createLens.mutate({ name, position: lenses.length, kind: newKind }, { onError });
            setNewName('');
          }}
        >
          <select
            aria-label="lens shelf"
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as typeof newKind)}
          >
            <option value="materials" disabled={fullKinds.includes('materials')}>materials</option>
            <option value="items" disabled={fullKinds.includes('items')}>stash</option>
          </select>
          <input
            value={newName}
            maxLength={80}
            placeholder="new org lens name"
            onChange={(e) => setNewName(e.target.value)}
          />
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={newName.trim().length === 0 || createLens.isPending || fullKinds.includes(newKind)}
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
  gear,
  existing,
  onDone,
  onError,
}: {
  orgId: number;
  lensId: number;
  lensName: string;
  /** 050: the gear shelf when this is a STASH lens (subjects are the
   * pooled items and their types), null for a materials lens */
  gear: OrgContributionRow[] | null;
  existing: LensRuleRow[];
  onDone: () => void;
  onError: (e: { message: string }) => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: blueprints = [] } = useBlueprints(gear !== null ? versionId : null);
  const save = useSaveOrgLens(orgId);
  const [rules, setRules] = useState<EditRule[]>(
    existing.map((r) => ({
      key: ruleKey++,
      kind: r.kind,
      subject_uuids: r.subject_uuids,
      subject_category: r.subject_category,
      quality_min: r.quality_min,
      quality_max: r.quality_max,
      max_quantity: r.max_quantity,
      all_but: r.all_but,
      quantity_scope: r.quantity_scope,
      unit: r.unit,
      is_final: r.is_final,
    })),
  );
  const nameOf = useMemo(() => {
    const m = new Map(materials.map((x) => [x.uuid, displayMaterialName(x.name)]));
    if (gear !== null) {
      for (const i of items) if (!m.has(i.uuid)) m.set(i.uuid, i.name);
      // 051: a member's set names itself in its pool row
      for (const c of gear) if (c.stats?.set) m.set(c.subject_uuid, `${c.stats.set.name} (set)`);
    }
    return (uuid: string) => m.get(uuid) ?? uuid.slice(0, 8);
  }, [materials, items, gear]);
  // a stash lens picks among what the pool holds, and their types
  const pooled = useMemo(() => {
    if (gear === null) return null;
    const byUuid = new Map(items.map((i) => [i.uuid, i]));
    const bpByOutput = new Map(blueprints.map((b) => [b.output_item_uuid, b]));
    const uuids = [...new Set(gear.map((c) => c.subject_uuid))];
    const setNames = new Map(gear.flatMap((c) => (c.stats?.set ? [[c.subject_uuid, `${c.stats.set.name} (set)`] as const] : [])));
    return {
      candidates: uuids
        .map((uuid) => ({ uuid, name: setNames.get(uuid) ?? byUuid.get(uuid)?.name ?? uuid.slice(0, 8), unit: 'count' as const }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      categories: itemCategoryOptions(
        uuids.filter((u) => !setNames.has(u)).map((uuid) => stashTypeOf(byUuid.get(uuid), bpByOutput.get(uuid))),
        false,
        setNames.size > 0,
      ),
    };
  }, [gear, items, blueprints]);
  const itemCommodity = useMemo(
    () => new Map(items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  const candidates = useMemo(() => {
    if (pooled !== null) return pooled.candidates;
    const gemCommodities = new Set(itemCommodity.values());
    return materials.map((m) => ({
      uuid: m.uuid,
      name: displayMaterialName(m.name),
      unit: gemCommodities.has(m.uuid) ? ('count' as const) : ('scu' as const),
    }));
  }, [materials, itemCommodity, pooled]);
  const unitByUuid = useMemo(() => new Map(candidates.map((c) => [c.uuid, c.unit])), [candidates]);
  const ruleUnits = (r: EditRule): RuleUnits => {
    // gear is counted in pieces, whatever the rule names
    if (pooled !== null) return 'count';
    if (r.subject_category === 'mineral') return 'scu';
    if (r.subject_category === 'hand') return 'count';
    if (!r.subject_uuids || r.subject_uuids.length === 0) return 'mixed';
    const us = new Set(r.subject_uuids.map((u) => unitByUuid.get(u) ?? 'scu'));
    return us.size === 1 ? [...us][0] : 'mixed';
  };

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
            <SubjectPicker
              subjectUuids={r.subject_uuids}
              subjectCategory={r.subject_category}
              candidates={candidates}
              nameOf={nameOf}
              {...(pooled !== null
                ? { quickCategories: [], searchCategories: pooled.categories, noun: 'item' as const }
                : {})}
              onChange={(p) =>
                patch(r.key, { subject_uuids: p.subjectUuids, subject_category: p.subjectCategory })
              }
            />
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
            <QuantityControl
              kind={r.kind}
              value={r.max_quantity === null ? '' : String(r.max_quantity)}
              onValue={(v) => {
                const u = ruleUnits(r);
                patch(r.key, {
                  max_quantity: v.trim() === '' ? null : Number(v),
                  unit: v.trim() !== '' && (u === 'scu' || u === 'count') ? u : null,
                });
              }}
              allBut={r.all_but}
              onAllBut={(b) => patch(r.key, { all_but: b })}
              scope={effectiveScope(r.kind, r.all_but, r.quantity_scope)}
              onScope={(sc) => patch(r.key, { quantity_scope: sc })}
              units={ruleUnits(r)}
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
        <button
          type="button"
          onClick={() =>
            setRules((rs) => [
              ...rs,
              {
                key: ruleKey++,
                kind: 'include',
                subject_uuids: null,
                subject_category: null,
                quality_min: null,
                quality_max: null,
                max_quantity: null,
                all_but: false,
                quantity_scope: 'total',
                unit: null,
                is_final: false,
              },
            ])
          }
        >
          + rule (everything — narrow it in the row)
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
                rules: rules.map(({ key: _k, ...r }) => ({
                  ...r,
                  quantity_scope: effectiveScope(r.kind, r.all_but, r.quantity_scope),
                })),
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
