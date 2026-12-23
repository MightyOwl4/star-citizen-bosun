/**
 * Storage → Lenses (021): the lens manager as its own tab — create,
 * order and edit lenses, each a self-contained outbound filter over
 * ONE shelf: Materials, or since 050 the Stash (a lens never mixes
 * shelves, 00063). The stash branches are marked `isStash`: other
 * subjects, pieces only, and the Stash's rows as the preview. Rules read top to bottom, first match decides, reserves
 * always first, nothing exposed until an expose rule says so. The
 * preview is the Materials tier grid lit by the lens: green cells
 * fully exposed, red hidden, amber partial. WTS copy and the share
 * link work from the saved lens (sharing is disabled while edits are
 * unsaved, so the link never diverges from what the editor shows).
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { discordIdentity, useAuth } from '@/lib/auth';
import { useCurrentBuild } from '@/lib/currentBuild';
import {
  QuantityControl,
  effectiveScope,
  type RuleUnits,
} from '@/components/LensRuleControls/QuantityControl';
import { SubjectPicker, categoryLabel } from '@/components/LensRuleControls/SubjectPicker';
import { ApertureIcon } from '@/components/Icons/Icons';
import { UexMark } from '@/components/UexMark/UexMark';
import { PageHelp } from '@/components/PageHelp/PageHelp';
import { TierTable, type TierTableRow } from '@/components/TierTable/TierTable';
import { BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { HandleNote } from '@/components/HandleNote/HandleNote';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useItems, useLocations, useMaterials } from '@/lib/api/crafting';
import { aggregateCraftingMaterials, useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { useAllReservations } from '@/lib/api/reservations';
import {
  LENS_KIND_LABEL,
  MAX_LENSES,
  MAX_RULES,
  lensesOfKind,
  toRuleSpecs,
  useCreateLens,
  useDeleteLens,
  useLenses,
  useLensExposure,
  useSaveLens,
  useSwapLenses,
  type LensKind,
  type LensRuleRow,
  type NewLensRule,
} from '@/lib/api/lenses';
import { useStashLensExposure } from '@/lib/api/stashLens';
import { useStashSets } from '@/lib/api/stashSets';
import { itemCategoryOptions, stashLensLines, statsText, sharedStatsOf, type StashLensLine } from '@/lib/stashLens';
import {
  MAX_SHARES,
  MAX_SHARE_NAME,
  lensShareUrl,
  rowsPayload,
  useCreateLensShare,
  useDeleteLensShare,
  useLensShares,
  stashRowsPayload,
  useUpdateLensShare,
  type LensShareRow,
} from '@/lib/api/lensShare';
import type { StashRow } from '@/lib/stash';
import { useUexFeeds, useUexItemIds } from '@/lib/api/uex';
import { displayMaterialName } from '@/lib/elementCodes';
import {
  exposureToWtsRows,
  freeStock,
  materialsLensStock,
  type LensExposure,
  poolTraces,
  type LensTraceStep,
} from '@/lib/lensExposure';
import { craftingFamilyFor, rawForMap } from '@/lib/materialFamily';
import { tierIndexFor } from '@/lib/quality';
import { formatQty, round3 } from '@/lib/quantity';
import type { HoldingRow } from '@/types/materials';
import { StashLensPreview } from './StashLensPreview';
import { StorageTabs } from './StorageTabs';
import { UexFeedsDialog } from './UexFeedsDialog';
import { WtsDialog } from './WtsDialog';
import styles from './LensesPage.module.scss';

interface SubjectPick {
  uuid: string;
  name: string;
  unit: 'scu' | 'count';
}

interface EditRule {
  key: number;
  kind: 'include' | 'exclude' | 'reserve' | 'cap';
  // uuids only — NAMES resolve at render time, because baking them
  // at load froze "(unknown)" whenever the lenses query beat the
  // catalog queries to the editor (direct-landing race)
  subjectUuids: string[] | null;
  subjectCategory: string | null;
  qMin: string;
  qMax: string;
  cap: string;
  allBut: boolean;
  scope: 'total' | 'each';
  final: boolean;
}

const KIND_LABEL = { include: 'expose', exclude: 'hide', reserve: 'keep', cap: 'cap' } as const;
const KIND_HINT = {
  include: 'let the matching private stock out (best quality first, up to the budget)',
  exclude: 'pull the matching exposed stock back',
  reserve: 'keep this much back for yourself — runs before the chain',
  cap: 'at most this much of the matching stock leaves the lens (best quality kept)',
} as const;
const KINDS = ['include', 'exclude', 'reserve', 'cap'] as const;

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));

type StepTone = 'keep' | 'out' | 'back' | 'trim' | 'quiet';

/** one trace step's effect, told in the editor's own vocabulary —
 * the tone picks the verdict color so the line that DID something
 * stands out from the matched-but-idle ones */
function effectOf(s: LensTraceStep, unit: string): { text: string; tone: StepTone } {
  const qty = `${formatQty(s.quantity)} ${unit}`;
  if (s.action === 'withheld') return { text: `kept ${qty} back for you`, tone: 'keep' };
  if (s.action === 'met') return { text: 'matched — already kept from another row', tone: 'quiet' };
  if (s.action === 'exposed')
    return s.quantity > 0
      ? { text: `let ${qty} out`, tone: 'out' }
      : { text: 'matched — nothing left to let out', tone: 'quiet' };
  if (s.action === 'hidden')
    return s.quantity > 0
      ? { text: `pulled ${qty} back`, tone: 'back' }
      : { text: 'matched — nothing was out', tone: 'quiet' };
  if (s.action === 'trimmed')
    return s.quantity > 0
      ? { text: `trimmed ${qty} off the exposure`, tone: 'trim' }
      : { text: 'matched — within the ceiling', tone: 'quiet' };
  if (s.action === 'bound')
    return { text: `${qty} bound in a locked box — neither free nor claimed`, tone: 'keep' };
  return { text: `${qty} stays private`, tone: 'quiet' };
}

const TONE_CLASS: Record<StepTone, string> = {
  keep: styles.toneKeep,
  out: styles.toneOut,
  back: styles.toneBack,
  trim: styles.toneTrim,
  quiet: styles.toneQuiet,
};

function StepLine({ label, step, unit }: { label: string | null; step: LensTraceStep; unit: string }) {
  const e = effectOf(step, unit);
  return (
    <>
      {label !== null && (
        <>
          <span className={styles.chainRule}>{label}</span>
          {' — '}
        </>
      )}
      <span className={TONE_CLASS[e.tone]}>{e.text}</span>
      {step.broke && <span className={styles.chainBreak}> · break — the chain stopped here</span>}
    </>
  );
}

// the Materials page's own split — same groups, same order, so the
// preview never scrambles the muscle memory built on that grid
const GROUPS = [
  { key: 'mineral', title: 'Minerals (refined ship-mining output)' },
  { key: 'hand', title: 'Harvestables (hand & ROC)' },
] as const;

function fromRows(rows: LensRuleRow[], keyFrom: number): EditRule[] {
  return rows.map((r, i) => ({
    key: keyFrom + i,
    kind: r.kind,
    subjectUuids: r.subject_uuids,
    subjectCategory: r.subject_category,
    qMin: r.quality_min === null ? '' : String(r.quality_min),
    qMax: r.quality_max === null ? '' : String(r.quality_max),
    cap: r.max_quantity === null ? '' : String(Number(r.max_quantity)),
    allBut: r.all_but,
    scope: r.quantity_scope,
    final: r.is_final,
  }));
}

/** what Save would write — also the dirty-check fingerprint. The
 * saved scope is the EFFECTIVE one (an all-but locks to each), so
 * the stored rule never disagrees with the editor row. */
function toNewRules(rules: EditRule[], unitsFor: (r: EditRule) => RuleUnits): NewLensRule[] {
  return rules.map((r) => {
    const units = unitsFor(r);
    const hasQty = r.cap.trim() !== '';
    return {
      kind: r.kind,
      subject_uuids: r.subjectUuids,
      subject_category: r.subjectCategory,
      quality_min: num(r.qMin),
      quality_max: num(r.qMax),
      max_quantity: num(r.cap),
      all_but: r.kind === 'include' ? r.allBut : false,
      quantity_scope: effectiveScope(r.kind, r.allBut, r.scope),
      unit: hasQty && (units === 'scu' || units === 'count') ? units : null,
      is_final: r.final,
    };
  });
}

/** The lens basics, told once — the empty-state notice and the help
 * dialog share it so the two never drift apart. */
function LensPrimer() {
  return (
    <>
      <p className={styles.helpText}>
        A <strong>lens</strong> is a saved selection over your own materials — “Iron up to
        q900, all Aluminum, keep 0.5 of the q970 for me” — for viewing, sell posts and
        share links. Each lens is an independent window: lenses never interact, and a new
        lens exposes <strong>nothing</strong> until an expose rule opens it.
      </p>
      <p className={styles.helpText}>What a lens sees, in order:</p>
      <ol className={styles.helpList}>
        <li>
          <strong>Wishlist first</strong> — amounts your crafting plans reserved never
          reach any lens. A lens filters free stock only.
        </li>
        <li>
          <strong>“keep” rules</strong> run next — each holds its quantity back for you,
          best quality first within its window.
        </li>
        <li>
          <strong>The chain</strong> — “expose”, “hide” and “cap” rules apply top to
          bottom, each reshaping the result: expose lets matching stock out (best quality
          first, up to its budget), hide pulls it back, cap ceilings how much of the
          matching stock may leave. The chain always runs to the end; what stands then is
          what the lens exposes. A rule marked <strong>break</strong> ends the chain early
          for the stock it matches — and gates everything below it, “keep” rules
          included, despite their queue-jumping.
        </li>
      </ol>
    </>
  );
}

/** Create or edit one share link (00065). Live links follow the
 * saved lens (the app refreshes them while the owner is signed in);
 * snapshots freeze what the lens exposes right now; a one-off burns
 * on its first open by anyone but the owner. Delete wipes the link
 * for good — slugs are never reused. */
function ShareDialog({
  lensId,
  lensName,
  share,
  exposure,
  stashRows,
  versionId,
  recordedBuild,
  onClose,
}: {
  lensId: number;
  lensName: string;
  share: LensShareRow | null;
  /** 050: set for a stash lens — the payload is a gear list with the
   * rows' crafted stats, and there are no boxes to offer */
  stashRows: readonly StashRow[] | null;
  /** what the saved lens exposes now — the payload is built here, per
   * the boxes switch (044) */
  exposure: LensExposure;
  versionId: number | null;
  /** the owner's inventory patch (currentBuild) — stamped with every
   * payload write so the public footer can advertise the right patch */
  recordedBuild: string;
  onClose: () => void;
}) {
  const createShare = useCreateLensShare();
  const updateShare = useUpdateLensShare();
  const deleteShare = useDeleteLensShare();
  const { session } = useAuth();
  // the linked Discord identity, offered as an opt-in contact on the
  // public page — default ON when the account has one (00066)
  const discord = session ? discordIdentity(session) : null;
  const [shareName, setShareName] = useState(share?.name ?? '');
  const [desc, setDesc] = useState(share?.description ?? '');
  const [live, setLive] = useState(share?.live ?? true);
  const [oneOff, setOneOff] = useState(share?.one_off ?? false);
  const [withDiscord, setWithDiscord] = useState(share ? share.discord_id !== null : true);
  // 044: boxes on the public page — explicit opt-in, personal links only
  const [withBoxes, setWithBoxes] = useState(share?.with_boxes ?? false);
  const payload =
    stashRows !== null
      ? stashRowsPayload(exposure.exposed, stashRows)
      : rowsPayload(exposure.exposed, withBoxes ? exposure.trace : undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const burned = share !== null && share.consumed_at !== null;
  const busy = createShare.isPending || updateShare.isPending || deleteShare.isPending;
  const err = createShare.error ?? updateShare.error ?? deleteShare.error;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // the name is optional: empty wears the lens's own name (the
  // placeholder says so by BEING it)
  const fallbackName = lensName.slice(0, MAX_SHARE_NAME).trim() || 'share';
  const submit = () => {
    const n = shareName.trim() || fallbackName;
    if (share === null) {
      createShare.mutate(
        {
          lensId,
          name: n,
          description: desc.trim() || null,
          live,
          oneOff,
          discord: withDiscord && discord ? discord : null,
          versionId,
          recordedBuild,
          withBoxes,
          payload,
        },
        { onSuccess: onClose },
      );
    } else {
      updateShare.mutate(
        {
          id: share.id,
          patch: {
            name: n,
            description: desc.trim() || null,
            live,
            one_off: oneOff,
            with_boxes: withBoxes,
            // on: refresh from the live identity (keep stored values
            // if the identity is gone) · off: scrub the contact
            ...(withDiscord
              ? discord
                ? { discord_id: discord.id, discord_name: discord.name }
                : {}
              : { discord_id: null, discord_name: null }),
            // turning live off freezes the link at what the saved
            // lens exposes right now; flipping the boxes switch
            // rewrites the payload the new way at once (a live link
            // would catch up by itself, a snapshot never would)
            ...((share.live && !live) || share.with_boxes !== withBoxes
              ? {
                  payload,
                  snapshot_at: new Date().toISOString(),
                  game_version_id: versionId,
                  recorded_build: recordedBuild || null,
                }
              : {}),
          },
        },
        { onSuccess: onClose },
      );
    }
  };

  const copyLink = async () => {
    if (!share) return;
    await navigator.clipboard.writeText(lensShareUrl(share.slug));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className={styles.chainOverlay} onClick={onClose}>
      <div
        className={styles.chainDialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h4 className={styles.chainTitle}>
          <span>{share === null ? 'New share link' : 'Share link'}</span>
          <button className={styles.tinyBtn} title="close" onClick={onClose}>
            ✕
          </button>
        </h4>

        <input
          className={styles.nameInput}
          placeholder={fallbackName}
          title="the link’s name in the side column — optional, empty takes the lens name"
          maxLength={MAX_SHARE_NAME}
          value={shareName}
          onChange={(e) => setShareName(e.target.value)}
        />
        <textarea
          className={styles.descInput}
          placeholder="note to visitors (optional) — timezone, availability, trade minimums…"
          maxLength={500}
          rows={8}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />

        <label
          className={styles.switchWrap}
          title="on: the link follows your stock — your app keeps it fresh while you are signed in · off: a snapshot frozen until you refresh it"
        >
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={live}
            disabled={burned}
            onChange={(e) => setLive(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          live — follows your stock (off: frozen snapshot)
        </label>
        <label
          className={styles.switchWrap}
          title="the link burns on its first open by anyone but you — a burned link cannot be reshared"
        >
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={oneOff}
            disabled={burned}
            onChange={(e) => setOneOff(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          one-off — burns after the first outside open
        </label>
        {/* gear is not boxed: a stash lens has no boxes to offer (050) */}
        {stashRows === null && <label
          className={styles.switchWrap}
          title="visitors click any cell to see the boxes this lens releases, biggest first — for the ad that links here"
        >
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={withBoxes}
            onChange={(e) => setWithBoxes(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          boxes on the page — a click on any cell shows box availability
        </label>}
        {(discord !== null || (share !== null && share.discord_id !== null)) && (
          <label
            className={styles.switchWrap}
            title="show your Discord on the public page so visitors can reach you about the stock"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={withDiscord}
              onChange={(e) => setWithDiscord(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            Discord contact on the page{discord ? ` — @${discord.name}` : ''}
          </label>
        )}
        <p className={styles.hint}>
          <HandleNote
            lead={withDiscord ? 'The page names your Discord contact. Without it, it names your handle,' : 'The page names its owner: your handle,'}
          />
        </p>

        {share !== null && (
          <div className={styles.linkRow}>
            <code className={styles.linkText}>{lensShareUrl(share.slug)}</code>
            <button
              className={styles.ghostBtn}
              disabled={burned || copied}
              onClick={() => void copyLink()}
            >
              {copied ? 'Copied ✓' : 'Copy'}
            </button>
          </div>
        )}
        {burned && (
          <p className={styles.hint}>
            burned {new Date(share.consumed_at!).toLocaleString()} — a one-off can’t be
            reshared; delete it and make a new link
          </p>
        )}
        {share !== null && !share.live && !burned && (
          <button
            className={styles.ghostBtn}
            disabled={busy}
            onClick={() =>
              updateShare.mutate({
                id: share.id,
                patch: {
                  payload,
                  snapshot_at: new Date().toISOString(),
                  game_version_id: versionId,
                  recorded_build: recordedBuild || null,
                },
              })
            }
          >
            Refresh snapshot now
          </button>
        )}

        <div className={styles.shareRow}>
          {share !== null &&
            (confirmDelete ? (
              <button
                className={styles.dangerBtn}
                disabled={busy}
                onClick={() => deleteShare.mutate(share.id, { onSuccess: onClose })}
              >
                delete for sure — the link dies
              </button>
            ) : (
              <button className={styles.tinyBtn} onClick={() => setConfirmDelete(true)}>
                ✕ delete
              </button>
            ))}
          <span className={styles.spacer} />
          {err && <span className={styles.error}>{(err as Error).message}</span>}
          <button className={styles.saveBtn} disabled={busy} onClick={submit}>
            {share === null ? 'Create link' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LensesPage() {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: holdings = [] } = useHoldings();
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const reserved = useAllReservations(versionId);
  const boxes = useHoldingBoxes().data;

  const { data } = useLenses();
  const lenses = data?.lenses ?? [];
  const createLens = useCreateLens();
  const deleteLens = useDeleteLens();
  const swapLenses = useSwapLenses();
  const saveLens = useSaveLens();
  // burned one-offs: the dead link's row swaps copy for a one-click
  // delete — the link cannot be reshared, so nothing is lost and the
  // open → delete → confirm dance would be pure friction
  const deleteBurnedShare = useDeleteLensShare();
  const { data: allShares = [] } = useLensShares();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [rules, setRules] = useState<EditRule[]>([]);
  const [baseline, setBaseline] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // preview quantities: on = what the lens exposes, off = your stock
  const [showFiltered, setShowFiltered] = useState(true);
  // the clicked preview cell whose decision chain is on display
  const [chainCell, setChainCell] = useState<{ uuid: string; tier: number } | null>(null);
  // 050: a stash row has no tier column — its chain is keyed by quality
  const [chainItem, setChainItem] = useState<{ uuid: string; quality: number | null } | null>(null);
  const closeChain = () => {
    setChainCell(null);
    setChainItem(null);
  };
  const [wtsOpen, setWtsOpen] = useState(false);
  // 045: the lens's UEX ties — the dialog works on the SAVED rules
  const [uexOpen, setUexOpen] = useState(false);
  const { uexLensId, uexStashLensId } = usePreferences();
  const { data: uexFeeds = [] } = useUexFeeds();
  const { data: uexItemIds } = useUexItemIds();
  const uexItemIdOf = (uuid: string): number | null => uexItemIds?.get(uuid) ?? null;
  // the share side section: the row being edited, or create mode
  const [shareEdit, setShareEdit] = useState<LensShareRow | null>(null);
  const [shareCreate, setShareCreate] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const nextKey = useRef(1);

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const itemCommodity = useMemo(
    () =>
      new Map(items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  // 051: a set is a subject too — its id names it in a rule
  const { data: stashSets = [] } = useStashSets();
  const setsById = useMemo(() => new Map(stashSets.map((s) => [s.id, s])), [stashSets]);
  const nameOf = (uuid: string): string => {
    const m = materialsByUuid.get(uuid);
    if (m) return displayMaterialName(m.name);
    return itemsByUuid.get(uuid)?.name ?? setsById.get(uuid)?.name ?? '(unknown)';
  };
  // effective unit of what a rule's subject can match — categories pin
  // it (Ore = SCU shelf, Mineral = pieces), sets derive from members
  const unitByUuid = useMemo(() => {
    const gemCommodities = new Set(itemCommodity.values());
    return (uuid: string): 'scu' | 'count' =>
      gemCommodities.has(itemCommodity.get(uuid) ?? uuid) ? 'count' : 'scu';
  }, [itemCommodity]);
  const ruleUnits = (r: EditRule): RuleUnits => {
    // 050: gear is counted, whatever the subject
    if (isStash) return 'count';
    if (r.subjectCategory === 'mineral') return 'scu';
    if (r.subjectCategory === 'hand') return 'count';
    if (!r.subjectUuids || r.subjectUuids.length === 0) return 'mixed';
    const us = new Set(r.subjectUuids.map(unitByUuid));
    return us.size === 1 ? [...us][0] : 'mixed';
  };

  // the page lands on the first lens; a deleted selection falls back
  const selected = lenses.find((l) => l.id === selectedId) ?? lenses[0] ?? null;
  const isStash = selected?.kind === 'items';
  const storedRules = useMemo(
    () => (data?.rules ?? []).filter((r) => r.lens_id === selected?.id),
    [data, selected],
  );

  // (re)load the editor when the selection changes — never while the
  // user is mid-edit on the same lens (refetches must not clobber)
  const loadedFor = useRef<number | null>(null);
  useEffect(() => {
    if (selected === null || loadedFor.current === selected.id) return;
    loadedFor.current = selected.id;
    const edit = fromRows(storedRules, nextKey.current);
    nextKey.current += edit.length;
    setName(selected.name);
    setRules(edit);
    setBaseline(JSON.stringify({ name: selected.name, rules: toNewRules(edit, ruleUnits) }));
    setConfirmDelete(false);
    setShareEdit(null);
    setShareCreate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, storedRules]);

  const dirty =
    selected !== null && JSON.stringify({ name, rules: toNewRules(rules, ruleUnits) }) !== baseline;

  // live preview: free stock through the rules AS EDITED
  const specs = useMemo(
    () => (selected ? toRuleSpecs(
      toNewRules(rules, ruleUnits).map((r, i) => ({ ...r, id: i, lens_id: selected.id, position: i })),
      selected.id,
    ) : null),
    [rules, selected],
  );
  // one lens, one shelf: only the selected lens's own engine input runs
  const materialsExposure = useLensExposure(isStash ? null : specs, versionId);
  const stash = useStashLensExposure(isStash ? specs : null, versionId);
  const exposure = isStash ? stash.exposure : materialsExposure;

  const lensShares = allShares.filter((s) => s.lens_id === selected?.id);
  const copyShareLink = async (s: LensShareRow) => {
    await navigator.clipboard.writeText(lensShareUrl(s.slug));
    setCopiedId(s.id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  // subject candidates: the materials shelf only (00063 — these are
  // materials lenses); gem commodities count in pieces, and gem items
  // are reachable through their commodity spelling
  const materialCandidates = useMemo<SubjectPick[]>(() => {
    const rawFor = rawForMap(materials);
    const gemCommodities = new Set(itemCommodity.values());
    return materials
      .filter((m) => craftingFamilyFor(m, rawFor) !== null)
      .map((m) => ({
        uuid: m.uuid,
        name: displayMaterialName(m.name),
        unit: gemCommodities.has(m.uuid) ? ('count' as const) : ('scu' as const),
      }));
  }, [materials, itemCommodity]);
  // 050: a stash lens names what the Stash holds — one pick per item
  const stashCandidates = useMemo<SubjectPick[]>(() => {
    const seen = new Map<string, SubjectPick>();
    // 051: every set, complete right now or not — a rule outlives the stock
    for (const s of stashSets) seen.set(s.id, { uuid: s.id, name: `${s.name} (set)`, unit: 'count' });
    for (const r of stash.inputs.rows) {
      if (!r.set) seen.set(r.itemUuid, { uuid: r.itemUuid, name: r.name, unit: 'count' });
    }
    return [...seen.values()];
  }, [stash.inputs.rows, stashSets]);
  const stashCategories = useMemo(
    () => itemCategoryOptions(stash.inputs.rows, true, stashSets.length > 0),
    [stash.inputs.rows, stashSets.length],
  );
  const candidates = isStash ? stashCandidates : materialCandidates;
  // the Stash's rows lit by the lens, grouped the way the eye reads gear
  const stashLines = useMemo<StashLensLine[]>(
    () =>
      stashLensLines(stash.inputs.rows, stash.inputs.stock, exposure.exposed, stash.inputs.inSets).sort(
        (a, b) =>
          a.row.type.localeCompare(b.row.type) ||
          a.row.subtype.localeCompare(b.row.subtype) ||
          a.row.name.localeCompare(b.row.name) ||
          (b.row.quality ?? -1) - (a.row.quality ?? -1),
      ),
    [stash.inputs, exposure],
  );
  const stashSellText = useMemo(
    () =>
      stashLines
        .filter((l) => l.exposed > 0)
        .map((l) => {
          const stats = statsText(sharedStatsOf(l.row));
          return `${l.row.name}${l.row.quality === null ? '' : ` q${l.row.quality}`} ×${formatQty(l.exposed)}${stats ? ` — ${stats}` : ''}`;
        })
        .join('\n'),
    [stashLines],
  );

  // ---- the preview grid: the Materials layout lit by the lens ------
  // held = free stock on the materials shelf (what the lens gets to
  // decide about), exposed = what the edited rules let through
  const heldRows = useMemo(() => {
    const stock = materialsLensStock(freeStock(holdings, reserved, boxes), materials, itemCommodity);
    const synthetic: HoldingRow[] = stock.map((s, i) => ({
      id: -1 - i,
      user_id: '',
      material_uuid: materialsByUuid.has(s.subjectUuid) ? s.subjectUuid : null,
      item_uuid: materialsByUuid.has(s.subjectUuid) ? null : s.subjectUuid,
      location_uuid: '',
      quality: s.quality,
      quantity: s.quantity,
      unit: s.unit,
      recorded_build: '',
      updated_at: '',
    }));
    return aggregateCraftingMaterials(synthetic, materials, items, allTiers).filter(
      (r) => r.total > 0,
    );
  }, [holdings, reserved, boxes, materials, items, allTiers, materialsByUuid, itemCommodity]);

  const previewRows = useMemo<Array<{ group: 'mineral' | 'hand'; row: TierTableRow }>>(() => {
    // exposed quantities folded onto the same (material, tier) cells
    const exposedByCell = new Map<string, number>();
    const exposedByMaterial = new Map<string, number>();
    for (const l of exposure.exposed) {
      const uuid = itemCommodity.get(l.subjectUuid) ?? l.subjectUuid;
      exposedByMaterial.set(uuid, (exposedByMaterial.get(uuid) ?? 0) + l.quantity);
      if (l.quality === null) continue;
      const tier = tierIndexFor(l.quality);
      if (tier === -1) continue;
      const key = `${uuid}:${tier}`;
      exposedByCell.set(key, (exposedByCell.get(key) ?? 0) + l.quantity);
    }
    return heldRows.map((r) => ({
      group: r.group,
      row: {
        key: r.material.uuid,
        header: displayMaterialName(r.material.name),
        perTier: r.perTier.map((cell, tier) => {
          if (cell === null) return null;
          const exposed = round3(exposedByCell.get(`${r.material.uuid}:${tier}`) ?? 0);
          const held = round3(cell.quantity);
          const verdict = exposed <= 0 ? 'none' : exposed >= held ? 'full' : 'part';
          return {
            // the switch flips what the numbers mean; the verdict
            // marks stay either way
            quantity: showFiltered ? exposed : held,
            qualityValue: cell.qualityValue,
            verdict,
            hint:
              verdict === 'full'
                ? 'fully exposed'
                : verdict === 'none'
                  ? 'hidden from this lens'
                  : `exposes ${formatQty(exposed)} of ${formatQty(held)}`,
          };
        }),
        total: showFiltered
          ? round3(exposedByMaterial.get(r.material.uuid) ?? 0)
          : round3(r.total),
        unit: r.unit,
      },
    }));
  }, [heldRows, exposure, itemCommodity, showFiltered]);

  // unspecified-quality exposure has no tier column — footnote it
  const offGrid = exposure.exposed.filter(
    (l) => l.quality === null || tierIndexFor(l.quality) === -1,
  );

  // a chain is one line — the same quality at two places is summed
  // (poolTraces) — and says where that stock lies
  const { data: allLocations = [] } = useLocations(versionId);
  const placeOfHolding = useMemo(() => {
    const names = new Map(allLocations.map((l) => [l.uuid, l.name]));
    return new Map(holdings.map((h) => [h.id, names.get(h.location_uuid) ?? '']));
  }, [allLocations, holdings]);

  // the clicked cell's stock rows, straight from the engine's trace
  const chainRows = useMemo(() => {
    if (chainItem) {
      return exposure.trace.filter(
        (t) => t.row.subjectUuid === chainItem.uuid && t.row.quality === chainItem.quality,
      );
    }
    if (!chainCell) return [];
    return exposure.trace.filter((t) => {
      const uuid = itemCommodity.get(t.row.subjectUuid) ?? t.row.subjectUuid;
      return (
        uuid === chainCell.uuid &&
        t.row.quality !== null &&
        tierIndexFor(t.row.quality) === chainCell.tier
      );
    });
  }, [chainCell, chainItem, exposure, itemCommodity]);

  // trace rule indexes line up with the edited rule list (toRuleSpecs
  // keeps order), so the chain can speak in the editor's own rows
  const ruleName = (i: number): string => {
    const r = rules[i];
    if (!r) return `#${i + 1}`;
    const subject =
      r.subjectCategory !== null
        ? categoryLabel(r.subjectCategory)
        : r.subjectUuids && r.subjectUuids.length > 0
          ? r.subjectUuids.map(nameOf).join(' + ')
          : 'everything';
    const bits = [`#${i + 1}`, KIND_LABEL[r.kind], subject];
    if (r.qMin !== '') bits.push(`q≥${r.qMin}`);
    if (r.qMax !== '') bits.push(`q≤${r.qMax}`);
    if (r.cap !== '') {
      bits.push(r.kind === 'include' && r.allBut ? `all but ${r.cap}` : `×${r.cap}`);
      // an all-but lock is per material by definition; a reserve says
      // 'each' only when the toggle turned its pooled default off
      if (r.kind === 'include' && r.allBut) bits.push('each');
      else if (r.kind === 'reserve' && r.scope === 'each') bits.push('each');
    }
    return bits.join(' ');
  };

  const patch = (key: number, p: Partial<EditRule>) =>
    setRules((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const addRule = (kind: EditRule['kind']) =>
    setRules((rs) => [
      ...rs,
      {
        key: nextKey.current++,
        kind,
        subjectUuids: null,
        subjectCategory: null,
        qMin: '',
        qMax: '',
        cap: '',
        allBut: false,
        scope: 'total',
        final: false,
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
        rules: toNewRules(rules, ruleUnits),
        oldRuleIds: storedRules.map((r) => r.id),
      },
      {
        onSuccess: () =>
          setBaseline(JSON.stringify({ name: name.trim() || selected.name, rules: toNewRules(rules, ruleUnits) })),
      },
    );
  };

  const err = saveLens.error ?? createLens.error ?? deleteLens.error;

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;

  // one button per shelf: the kind is chosen at birth and never changes
  const newLensFor = (kind: LensKind) => {
    const full = lensesOfKind(lenses, kind).length >= MAX_LENSES;
    return (
      <button
        key={kind}
        className={styles.newBtn}
        disabled={full || createLens.isPending}
        title={
          full
            ? `up to ${MAX_LENSES} ${LENS_KIND_LABEL[kind].toLowerCase()} lenses`
            : `a lens over your ${LENS_KIND_LABEL[kind]} — it never touches the other shelf`
        }
        onClick={() =>
          createLens.mutate(
            { name: kind === 'items' ? 'New stash lens' : 'New lens', position: lenses.length, kind },
            { onSuccess: (row) => setSelectedId(row.id) },
          )
        }
      >
        + {LENS_KIND_LABEL[kind]} lens
      </button>
    );
  };
  const newLensBtn = <div className={styles.newRow}>{newLensFor('materials')}{newLensFor('items')}</div>;

  return (
    <div className={styles.page}>
      <StorageTabs />
      <PageHelp title="Lenses — what of yours the world may see">
        <LensPrimer />
        <p className={styles.helpText}>
          Preview legend — your free stock, each cell marked by the lens glyph:
        </p>
        <ul className={styles.helpList}>
          <li>
            <span className={`${styles.mark} ${styles.markFull}`}><ApertureIcon size={12} /></span>{' '}
            fully exposed
          </li>
          <li>
            <span className={`${styles.mark} ${styles.markNone}`}><ApertureIcon size={12} /></span>{' '}
            hidden
          </li>
          <li>
            <span className={`${styles.mark} ${styles.markPart}`}><ApertureIcon size={12} /></span>{' '}
            partially exposed (hover for how much)
          </li>
        </ul>
        <p className={styles.helpText}>
          The Total column sums what the lens exposes per material. Click any stocked
          preview cell to see its decision chain — what every rule did to that stock,
          step by step. On the Materials tab, the lens row under the filters views your
          stock through a saved lens.
        </p>
        <p className={styles.helpText}>
          A lens belongs to one shelf. A <strong>materials</strong> lens never touches your
          gear; a <strong>stash</strong> lens runs the same rules over the Stash — whole
          pieces, by item or by type, and only the free ones: what is mounted on a ship
          or worn is never offered. A <strong>set</strong> (grouped on the Stash tab) is one
          line to a lens: its complete sets leave whole — by a rule naming the set,{' '}
          <strong>All sets</strong>, or everything — and rules over items and types see
          only the spare pieces. Gear a stored kit lists stays free — the preview marks
          it “in kit”, and the <strong>Stored kits</strong> subject names those pieces in
          a rule (hide them, or expose nothing else). Its share links, its UEX listings and its org
          attachment work the same way; others see the crafted stats of a piece, never
          the materials behind them.
        </p>
      </PageHelp>

      {lenses.length === 0 ? (
        <section className={styles.notice}>
          <h3 className={styles.noticeTitle}>No lenses yet</h3>
          <LensPrimer />
          <p className={styles.helpText}>
            Lenses live outside any org too: post a sell list to Discord, or publish
            share links — live ones that follow your stock, frozen snapshots, even
            one-off links that burn after a single read. Start with one:
          </p>
          {newLensBtn}
        </section>
      ) : (
        <div className={styles.columns}>
          <aside className={styles.list}>
            {lenses.map((l, i) => (
              <div key={l.id} className={l.id === selected?.id ? styles.lensRowActive : styles.lensRow}>
                <button className={styles.lensName} onClick={() => setSelectedId(l.id)}>
                  {l.name}
                  {l.kind === 'items' && <span className={styles.shelfTag}>stash</span>}
                  {(l.id === uexLensId || l.id === uexStashLensId) && <UexMark />}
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
            {newLensBtn}

            {selected !== null && (
              <section className={styles.sideSection}>
                <h4 className={styles.sideTitle}>Shares</h4>
                <div className={styles.sharesGrid}>
                  {lensShares.map((s) => (
                    <Fragment key={s.id}>
                      <button
                        className={styles.shareBtn}
                        title={`${s.live ? 'live — follows your stock' : `snapshot ${new Date(s.snapshot_at).toLocaleDateString()}`}${s.one_off ? (s.consumed_at ? ' · one-off, burned' : ' · one-off') : ''} — click to edit`}
                        onClick={() => {
                          setShareCreate(false);
                          setShareEdit(s);
                        }}
                      >
                        <span className={s.live ? styles.badgeLive : styles.badgeSnap}>
                          {s.live ? 'live' : 'snap'}
                        </span>
                        <span className={s.consumed_at ? styles.shareLabelBurned : styles.shareLabel}>
                          {s.name}
                        </span>
                        {s.one_off && (
                          <span className={s.consumed_at ? styles.badgeBurned : styles.badgeOnce}>
                            1×
                          </span>
                        )}
                      </button>
                      {s.consumed_at !== null ? (
                        <button
                          className={styles.tinyBtn}
                          title="burned — remove the dead link (no confirmation)"
                          disabled={deleteBurnedShare.isPending}
                          onClick={() => deleteBurnedShare.mutate(s.id)}
                        >
                          ✕
                        </button>
                      ) : (
                        <button
                          className={styles.tinyBtn}
                          title="copy link"
                          onClick={() => void copyShareLink(s)}
                        >
                          {copiedId === s.id ? '✓' : '⧉'}
                        </button>
                      )}
                    </Fragment>
                  ))}
                </div>
                <button
                  className={styles.newBtn}
                  disabled={lensShares.length >= MAX_SHARES || dirty}
                  title={
                    dirty
                      ? 'save first — links share the saved lens'
                      : lensShares.length >= MAX_SHARES
                        ? `up to ${MAX_SHARES} links per lens`
                        : 'publish a link to what this lens exposes'
                  }
                  onClick={() => {
                    setShareEdit(null);
                    setShareCreate(true);
                  }}
                >
                  + Share…
                </button>
              </section>
            )}
          </aside>

          {selected !== null && (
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
                      {KINDS.map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    <div className={styles.subject}>
                      <SubjectPicker
                        subjectUuids={r.subjectUuids}
                        subjectCategory={r.subjectCategory}
                        candidates={candidates}
                        nameOf={nameOf}
                        onChange={(p) => patch(r.key, p)}
                        {...(isStash
                          ? { quickCategories: [], searchCategories: stashCategories, noun: 'item' as const }
                          : {})}
                      />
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
                    <QuantityControl
                      kind={r.kind}
                      value={r.cap}
                      onValue={(v) => patch(r.key, { cap: v })}
                      allBut={r.allBut}
                      onAllBut={(b) => patch(r.key, { allBut: b })}
                      scope={effectiveScope(r.kind, r.allBut, r.scope)}
                      onScope={(sc) => patch(r.key, { scope: sc })}
                      units={ruleUnits(r)}
                    />
                    {r.kind === 'reserve' ? (
                      <span className={styles.breakSpacer} />
                    ) : (
                      <button
                        className={r.final ? styles.breakBtnOn : styles.breakBtn}
                        title="break: stock this rule matches is decided here — rules below never touch it"
                        onClick={() => patch(r.key, { final: !r.final })}
                      >
                        break
                      </button>
                    )}
                    <button className={styles.orderUp} title="earlier" disabled={i === 0} onClick={() => moveRule(r.key, -1)}>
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
                  {KINDS.map((k) => (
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
                  Preview{dirty ? ' (as edited — unsaved)' : ''}
                  <span className={styles.previewLegend}>
                    <span className={`${styles.mark} ${styles.markFull}`}><ApertureIcon size={13} /></span> exposed
                    <span className={`${styles.mark} ${styles.markNone}`}><ApertureIcon size={13} /></span> hidden
                    <span className={`${styles.mark} ${styles.markPart}`}><ApertureIcon size={13} /></span> partial
                  </span>
                  <label
                    className={styles.switchWrap}
                    title="on: quantities as the lens exposes them · off: your free stock"
                  >
                    <input
                      type="checkbox"
                      className={styles.switchInput}
                      checked={showFiltered}
                      onChange={(e) => setShowFiltered(e.target.checked)}
                    />
                    <span className={styles.switchTrack}>
                      <span className={styles.switchKnob} />
                    </span>
                    filtered quantities
                  </label>
                </h4>
                {isStash ? (
                  stashLines.length === 0 ? (
                    <p className={styles.hint}>nothing in the Stash to filter</p>
                  ) : (
                    <StashLensPreview
                      lines={stashLines}
                      showFiltered={showFiltered}
                      onRowClick={(l) => setChainItem({ uuid: l.row.itemUuid, quality: l.row.quality })}
                    />
                  )
                ) : heldRows.length === 0 ? (
                  <p className={styles.hint}>no free materials stock to filter</p>
                ) : (
                  GROUPS.map((g) => {
                    const rows = previewRows.filter((p) => p.group === g.key).map((p) => p.row);
                    if (rows.length === 0) return null;
                    return (
                      <section key={g.key} className={styles.group}>
                        <h5 className={styles.groupTitle}>{g.title}</h5>
                        <TierTable
                          headerLabel="Material"
                          headerLabelCompact="Mat."
                          rows={rows}
                          onCellClick={(trow, tier) => setChainCell({ uuid: trow.key, tier })}
                        />
                      </section>
                    );
                  })
                )}
                {exposure.exposed.length === 0 && (isStash ? stashLines.some((l) => l.held > 0) : heldRows.length > 0) && (
                  <p className={styles.hint}>the window is shut — nothing exposed yet</p>
                )}
                {!isStash && offGrid.length > 0 && (
                  <p className={styles.withheld}>
                    also exposed (no quality tier):{' '}
                    {offGrid
                      .map(
                        (l) =>
                          `${nameOf(l.subjectUuid)} ${formatQty(l.quantity)} ${l.unit === 'scu' ? 'SCU' : 'pcs'}`,
                      )
                      .join(' · ')}
                  </p>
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
                <button
                  className={styles.ghostBtn}
                  disabled={dirty || (exposure.exposed.length === 0 && !uexFeeds.some((f) => f.lens_id === selected?.id))}
                  title={dirty ? 'save the lens first — feeds follow the saved rules' : 'tie UEX marketplace listings to what this lens releases'}
                  onClick={() => setUexOpen(true)}
                >
                  UEX listings…{uexFeeds.some((f) => f.lens_id === selected?.id) ? ` (${uexFeeds.filter((f) => f.lens_id === selected?.id).length})` : ''}
                </button>
                <span className={styles.spacer} />
                {err && <span className={styles.error}>{(err as Error).message}</span>}
                <button className={styles.saveBtn} disabled={!dirty || saveLens.isPending} onClick={save}>
                  {saveLens.isPending ? 'Saving…' : 'Save lens'}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {wtsOpen &&
        (isStash ? (
          <WtsDialog rows={[]} text={stashSellText} onClose={() => setWtsOpen(false)} />
        ) : (
          <WtsDialog rows={exposureToWtsRows(exposure.exposed, nameOf)} onClose={() => setWtsOpen(false)} />
        ))}
      {uexOpen && selected !== null && (
        <UexFeedsDialog
          lensId={selected.id}
          lensName={selected.name}
          exposure={exposure}
          nameOf={nameOf}
          uexItemIdOf={uexItemIdOf}
          stash={isStash}
          onClose={() => setUexOpen(false)}
        />
      )}

      {selected !== null && (shareCreate || shareEdit !== null) && (
        <ShareDialog
          lensId={selected.id}
          lensName={selected.name}
          share={shareEdit}
          exposure={exposure}
          stashRows={isStash ? stash.inputs.rows : null}
          versionId={versionId}
          recordedBuild={currentBuild}
          onClose={() => {
            setShareCreate(false);
            setShareEdit(null);
          }}
        />
      )}

      {(chainCell || chainItem) && (
        <div className={styles.chainOverlay} onClick={closeChain}>
          <div
            className={styles.chainDialog}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className={styles.chainTitle}>
              <span>
                {chainItem
                  ? `${nameOf(chainItem.uuid)}${chainItem.quality === null ? '' : ` · q${chainItem.quality}`}`
                  : `${nameOf(chainCell!.uuid)} · T${chainCell!.tier}`}{' '}
                — decision chain
              </span>
              <button className={styles.tinyBtn} title="close" onClick={closeChain}>
                ✕
              </button>
            </h4>
            {chainRows.length === 0 ? (
              <p className={styles.hint}>no free stock {chainItem ? 'on this line' : 'in this cell'}</p>
            ) : (
              poolTraces(chainRows).map((t) => {
                const unit = t.unit === 'scu' ? 'SCU' : 'pcs';
                const places = [...new Set(t.holdingIds.map((id) => placeOfHolding.get(id) ?? '').filter(Boolean))];
                // every rule gets its line in defined order — the
                // trace fills the ones that touched this stock
                const stepByRule = new Map(
                  t.steps.filter((s) => s.ruleIndex !== null).map((s) => [s.ruleIndex!, s]),
                );
                const brokeAt = t.steps.find((s) => s.broke)?.ruleIndex ?? null;
                const tail = t.steps.filter((s) => s.ruleIndex === null);
                return (
                  <div key={t.key} className={styles.chainRow}>
                    <strong className={styles.chainHead}>
                      q{t.quality} · {formatQty(t.quantity)} {unit} free
                      {/* 043: by box — the three numbers and the boxes that may leave */}
                      {t.boxes ? (
                        <span className={styles.chainBoxes}>
                          {' '}· locked {formatQty(t.boxes.locked)} · bound {formatQty(t.boxes.bound)} ·{' '}
                          <BoxesStrip boxes={t.boxes.free} />
                        </span>
                      ) : t.unit === 'scu' ? (
                        <span className={styles.chainBoxes}> · by quantity (boxes unknown / stale)</span>
                      ) : null}
                      {places.length > 1 && (
                        <span className={styles.chainBoxes}> · at {places.join(' + ')}</span>
                      )}
                    </strong>
                    <ul className={styles.chainSteps}>
                      {rules.map((r, i) => {
                        const s = stepByRule.get(i);
                        if (s)
                          return (
                            <li key={r.key}>
                              <StepLine label={ruleName(i)} step={s} unit={unit} />
                            </li>
                          );
                        // break gates keeps below it too (2026-10-24)
                        const skipped = brokeAt !== null && i > brokeAt;
                        return (
                          <li key={r.key} className={styles.chainMiss}>
                            <span className={styles.chainRule}>{ruleName(i)}</span> —{' '}
                            {skipped ? 'skipped (break above)' : 'does not match'}
                          </li>
                        );
                      })}
                      {tail.map((s, i) => (
                        <li key={`tail-${i}`}>
                          <StepLine label={null} step={s} unit={unit} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
            <p className={styles.chainFoot}>
              rules as edited · keeps run first · break gates all below it · the chain
              reads top to bottom
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
