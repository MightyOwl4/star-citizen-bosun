/**
 * The org wishlist (022): owner-curated crafting goals worn as the
 * PERSONAL wishlist cards — same stylesheet, same chevron ladders,
 * same tier sections — but the "stock" filling the ladders is the
 * org's PLEDGES (consent-based, never auto-drained) and the quality
 * targets come from preset SNAPSHOTS carried on the entry (00073).
 * A chevron click pledges AT that tier: the minimum fulfils the
 * range's floor, better tiers push the craft further. Hand-over
 * offers to deduct the goods from the pledger's holdings; the entry's
 * lead confirms receipt, and confirmed rows stay on the board forever.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { BoxSelector } from '@/components/BoxSelector/BoxSelector';
import { BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { TierMark } from '@/components/TierMark/TierMark';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { isStale, mergeBoxes, sumBoxes, toSpec, type BoxSpec } from '@/lib/boxes';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useLocations,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { deductFromHoldings, holdingsChanged } from '@/lib/api/holdingsMutations';
import { useAllQualityTiers, useHoldings, useUpsertHolding } from '@/lib/api/materials';
import { fuzzyFilter } from '@/lib/fuzzy';
import {
  useConfirmPledge,
  useHandOverPledge,
  contributionsOfShelf,
  useOrgContributions,
  useOrgPledges,
  useOrgWishlist,
  usePledge,
  useRemoveOrgWishlistEntry,
  useUpdateOrgWishlistEntry,
  useWithdrawPledge,
  type MyMembership,
  type OrgMemberRow,
  type OrgPledgeRow,
} from '@/lib/api/orgs';
import { useLeadCustody, useWishlistReservations } from '@/lib/api/reservations';
import { evaluatePiecewise, formatDelta, modifierDelta } from '@/lib/craftQuality';
import { orgWishlistCards, type OrgEntryCard, type OrgNeedLine } from '@/lib/orgNeeds';
import { pledgeClaims, sumClaims } from '@/lib/orgPledges';
import { boxesCovering, freeOf } from '@/lib/freeOf';
import { formatQty, round3 } from '@/lib/quantity';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { buildSlotMeta } from '@/lib/slotMeta';
import {
  bestFulfillableQuality,
  dynamicStep,
  slotSteps,
  type DynamicStep,
  type SlotStep,
} from '@/lib/wishlistAllocation';
import { makeStopsFor } from '@/lib/wishlistResolve';
import wl from './WishlistPage.module.scss';
import styles from './OrgWishlist.module.scss';

const TIER_LABEL = ['must have', 'desired', 'nice to have'];

/** quantities in the house voice: SCU spelled out, pieces as ×N */
const fmtQtyUnit = (qty: number, unit: 'scu' | 'count') =>
  unit === 'scu' ? `${formatQty(qty)} SCU` : `×${formatQty(qty)}`;
/** the unit as a word, for prose and input labels */
const unitWord = (unit: 'scu' | 'count') => (unit === 'scu' ? 'SCU' : 'pieces');

interface PledgeTarget {
  card: OrgEntryCard;
  line: OrgNeedLine;
  /** chevron-click prefill — pledge AT this tier */
  quality?: number;
}

export function OrgWishlist({
  orgId,
  mine,
  members,
  isOwner,
  onError,
}: {
  orgId: number;
  mine: MyMembership;
  members: OrgMemberRow[];
  isOwner: boolean;
  onError: (e: { message: string }) => void;
}) {
  const userId = currentUserId();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: entries = [] } = useOrgWishlist(orgId);
  const { data: pledges = [] } = useOrgPledges(orgId);
  // the wishlist is about materials: the gear shelf (050) stays out
  const { data: allContributions } = useOrgContributions(orgId);
  const contributions = useMemo(() => contributionsOfShelf(allContributions ?? [], 'materials'), [allContributions]);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: slots = [] } = useBlueprintSlots(versionId);
  const { data: options = [] } = useSlotOptions(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
  const removeEntry = useRemoveOrgWishlistEntry(orgId);
  const [pledging, setPledging] = useState<PledgeTarget | null>(null);

  const cards = useMemo(
    () =>
      orgWishlistCards(
        entries, pledges, blueprints, slots, options, items, materials,
        makeStopsFor(allTiers, materials, items),
      ),
    [entries, pledges, blueprints, slots, options, items, materials, allTiers],
  );
  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const propNameByKey = useMemo(
    () => new Map(properties.map((p) => [p.key, p.name ?? p.key])),
    [properties],
  );
  const handleOf = (uid: string) =>
    members.find((m) => m.user_id === uid)?.handle ?? uid.slice(0, 8);
  const iAmContributor = mine.lens_id !== null;
  // per-subject headcount: how many members actually EXPOSE the
  // material — the equal-share chip splits between them, not the whole
  // contributor roll ("of the N who have it, an equal split is…")
  const exposersBySubject = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    for (const c of contributions) {
      if (!(Number(c.quantity) > 0)) continue;
      const s = sets.get(c.subject_uuid) ?? new Set<string>();
      s.add(c.user_id);
      sets.set(c.subject_uuid, s);
    }
    return sets;
  }, [contributions]);
  const byTier = useMemo(
    () =>
      [0, 1, 2].map((tier) =>
        cards
          .filter((c) => c.row.tier === tier)
          .sort((a, b) => a.row.position - b.row.position || a.row.id - b.row.id),
      ),
    [cards],
  );
  // entries whose blueprint fell out of the catalog still need a
  // remove affordance for the owner
  const orphanEntries = entries.filter((e) => !cards.some((c) => c.row.id === e.id));

  return (
    <section className={styles.section}>
      {entries.length === 0 && (
        <p className={styles.hint}>
          Nothing on the list yet
          {isOwner ? (
            <>
              {' '}— goals are added from <Link to="/crafting">Crafting</Link>:
              the &ldquo;+ Org&rdquo; button on a preset card puts it here.
            </>
          ) : (
            '.'
          )}
        </p>
      )}

      {byTier.map((list, tier) =>
        list.length === 0 ? null : (
          <section key={tier} className={wl.tierSection}>
            <header className={wl.tierHead}>
              <h2 className={wl.tierTitle}>{TIER_LABEL[tier]}</h2>
              <span className={wl.tierTotal}>
                {(() => {
                  const open = list.reduce(
                    (acc, c) => acc + c.lines.filter((l) => l.remaining > 0).length,
                    0,
                  );
                  return open > 0
                    ? `${open} need${open === 1 ? '' : 's'} open`
                    : 'fully pledged';
                })()}
              </span>
            </header>
            {list.map((card) => (
              <OrgEntryCardView
                key={card.row.id}
                card={card}
                orgId={orgId}
                mine={mine}
                members={members}
                isOwner={isOwner}
                userId={userId}
                canPledge={iAmContributor}
                pledges={pledges.filter((p) => p.entry_id === card.row.id)}
                propNameByKey={propNameByKey}
                outputType={itemsByUuid.get(card.outputItemUuid)?.type ?? null}
                slots={slots}
                modifiers={modifiers}
                handleOf={handleOf}
                onPledge={(line, quality) => setPledging({ card, line, quality })}
                onError={onError}
              />
            ))}
          </section>
        ),
      )}

      {orphanEntries.length > 0 && (
        <ul className={styles.needs}>
          {orphanEntries.map((e) => (
            <li key={e.id} className={styles.needLine}>
              <span>blueprint {e.blueprint_uuid.slice(0, 8)}… (not in this catalog)</span>
              {isOwner && (
                <button
                  type="button"
                  className={styles.act}
                  onClick={() => removeEntry.mutate(e.id, { onError })}
                >
                  remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {pledging !== null && (
        <PledgeDialog
          orgId={orgId}
          card={pledging.card}
          line={pledging.line}
          initialQuality={pledging.quality}
          exposers={exposersBySubject.get(pledging.line.subjectUuid)?.size ?? 0}
          myOpenPledges={pledges.filter((p) => p.user_id === userId && p.status === 'pledged')}
          onClose={() => setPledging(null)}
          onError={onError}
        />
      )}
    </section>
  );
}

/** one org goal as the personal wishlist card: same look, pledges as
 * the stock behind the chevrons */
function OrgEntryCardView({
  card,
  orgId,
  mine,
  members,
  isOwner,
  userId,
  canPledge,
  pledges,
  propNameByKey,
  outputType,
  slots,
  modifiers,
  handleOf,
  onPledge,
  onError,
}: {
  card: OrgEntryCard;
  orgId: number;
  mine: MyMembership;
  members: OrgMemberRow[];
  isOwner: boolean;
  userId: string;
  canPledge: boolean;
  pledges: OrgPledgeRow[];
  propNameByKey: Map<string, string>;
  outputType: string | null;
  slots: Parameters<typeof buildSlotMeta>[1];
  modifiers: Parameters<typeof buildSlotMeta>[2];
  handleOf: (uid: string) => string;
  onPledge: (line: OrgNeedLine, quality?: number) => void;
  onError: (e: { message: string }) => void;
}) {
  const updateEntry = useUpdateOrgWishlistEntry(orgId);
  const removeEntry = useRemoveOrgWishlistEntry(orgId);
  const [hoverStep, setHoverStep] = useState<{ ordinal: number; quality: number } | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);

  const slotMeta = useMemo(
    () => buildSlotMeta(card.row.blueprint_uuid, slots, modifiers, propNameByKey, outputType),
    [card.row.blueprint_uuid, slots, modifiers, propNameByKey, outputType],
  );

  const lead = card.row.lead_user_id ?? mine.org?.default_lead_user_id ?? null;
  // no lead resolvable → the owners act as lead (00075) — otherwise a
  // fresh org's handed-over pledges could never be confirmed by anyone
  const iAmLead = lead !== null ? lead === userId : isOwner;
  const alloc = card.allocation;

  const fmt = fmtQtyUnit;

  // a click is as available as its scarcest slot (the personal card's
  // product-quality ladder, pledges underneath)
  const requiredByOrdinal = new Map(alloc.slots.map((s) => [s.ordinal, s.required]));
  const clickCoverage = (c: NonNullable<typeof alloc.clicks>[number]): number =>
    c.slots.length === 0
      ? 1
      : Math.min(
          ...c.slots.map((s) => {
            const req = requiredByOrdinal.get(s.ordinal) ?? 0;
            return req > 0 ? Math.min(1, s.usable / req) : 1;
          }),
        );

  return (
    <article className={wl.card}>
      <header className={wl.cardHead}>
        <Link className={wl.cardName} to={`/crafting/${card.row.blueprint_uuid}`}>
          {card.outputName}
        </Link>
        <span className={wl.presetChip}>{card.presetName ?? 'T3 baseline'}</span>
        <span className={wl.counter}>
          {isOwner && (
            <button
              className={wl.counterBtn}
              disabled={card.row.count <= 1}
              onClick={() =>
                updateEntry.mutate({ id: card.row.id, patch: { count: card.row.count - 1 } }, { onError })
              }
            >
              −
            </button>
          )}
          ×{card.row.count}
          {isOwner && (
            <button
              className={wl.counterBtn}
              onClick={() =>
                updateEntry.mutate({ id: card.row.id, patch: { count: card.row.count + 1 } }, { onError })
              }
            >
              +
            </button>
          )}
        </span>
        {card.mode === 'range' ? (
          <span className={wl.productSteps}>
            {alloc.clicks?.map((c) => {
              const ratio = clickCoverage(c);
              const covered = ratio >= 1;
              return (
                <span key={c.click} className={wl.step}>
                  <span
                    className={covered ? wl.stepOk : wl.stepMiss}
                    title={c.slots.map((s) => `q${s.quality}`).join(' · ')}
                  >
                    q{c.productQuality}
                    {(covered || ratio > 0) && (
                      <span className={wl.stepTip}>
                        {covered ? '✓' : `${Math.round(ratio * 100)}%`}
                      </span>
                    )}
                  </span>
                </span>
              );
            })}
          </span>
        ) : (
          <span className={wl.q}>q{alloc.productQuality}</span>
        )}
        <span className={styles.lead}>
          lead:{' '}
          {isOwner ? (
            <select
              className={styles.leadPick}
              value={card.row.lead_user_id ?? ''}
              onChange={(ev) =>
                updateEntry.mutate(
                  { id: card.row.id, patch: { lead_user_id: ev.target.value === '' ? null : ev.target.value } },
                  { onError },
                )
              }
            >
              <option value="">
                org default (
                {mine.org?.default_lead_user_id != null
                  ? handleOf(mine.org.default_lead_user_id)
                  : 'the owners'}
                )
              </option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.handle ?? m.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
          ) : lead !== null ? (
            handleOf(lead)
          ) : (
            'the owners'
          )}
        </span>
        {isOwner && (
          <span className={wl.headControls}>
            <select
              className={wl.tierSelect}
              value={card.row.tier}
              onChange={(e) =>
                updateEntry.mutate({ id: card.row.id, patch: { tier: Number(e.target.value) } }, { onError })
              }
            >
              {TIER_LABEL.map((label, t) => (
                <option key={t} value={t}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className={wl.ctlDanger}
              title="remove from the org wishlist"
              onClick={() => removeEntry.mutate(card.row.id, { onError })}
            >
              ✕
            </button>
          </span>
        )}
      </header>

      <div className={wl.slots}>
        {alloc.slots.map((s) => {
          const def = card.alloc.slots.find((d) => d.ordinal === s.ordinal)!;
          const line = card.lines.find((l) => l.subjectUuid === s.subjectUuid)!;
          const meta = slotMeta.get(s.ordinal);
          const pctAt = (quality: number): string | null => {
            if (!meta || meta.segs.length === 0) return null;
            const m = evaluatePiecewise(meta.segs, quality);
            return m === null ? null : formatDelta(meta.key, modifierDelta(meta.key, m), 1);
          };
          const nameCellFor = (valQ: number | null, hovered: boolean) => {
            const pct = valQ !== null ? pctAt(valQ) : null;
            return (
              <span className={wl.slotName}>
                <span className={wl.slotNameText}>
                  {s.name}
                  {meta?.propName && (
                    <span className={wl.slotProp}>
                      {' / '}
                      <TierMark tier={meta.tier} />
                      {meta.propName}
                    </span>
                  )}
                </span>
                {pct !== null && (
                  <span
                    key={`${valQ}|${hovered}`}
                    className={hovered ? wl.propValHover : wl.propVal}
                    title={hovered ? `at q${valQ}` : `at q${valQ} — the best pledged tier`}
                  >
                    {pct}
                  </span>
                )}
              </span>
            );
          };
          if (def.max <= def.min) {
            // precise slot: a small pledge button rides the name row
            return (
              <div key={s.ordinal} className={wl.slotRow}>
                <span className={styles.nameWithPledge}>
                  {nameCellFor(s.missing > 0 ? null : s.targetQuality, false)}
                  {canPledge && (
                    <button
                      type="button"
                      className={styles.pledgeMini}
                      title={
                        line.remaining > 0
                          ? 'pledge toward this material'
                          : 'covered — pledge more or a higher tier'
                      }
                      onClick={() => onPledge(line)}
                    >
                      pledge
                    </button>
                  )}
                </span>
                <span className={wl.slotTarget}>q{s.targetQuality}</span>
                <span
                  className={`${wl.slotHave} ${styles.haveTight}`}
                  title="pledged / required"
                >
                  {formatQty(s.reservedTotal)} / {fmt(s.required, s.unit)}
                </span>
                <span className={s.missing > 0 ? wl.slotMissing : wl.slotOk}>
                  {s.missing > 0 ? `unpledged ${fmt(s.missing, s.unit)}` : 'pledged'}
                </span>
              </div>
            );
          }

          // ranged slot: the personal chevron ladder, pledges as the
          // reserve — a chevron click pledges AT that tier
          const dyn = dynamicStep(def, s);
          const steps = slotSteps(def, s);
          const ladder: Array<
            | { kind: 'stop'; quality: number; st: SlotStep }
            | { kind: 'calc'; quality: number; dyn: DynamicStep }
          > = [
            ...steps.map((st) => ({ kind: 'stop' as const, quality: st.quality, st })),
            ...(dyn ? [{ kind: 'calc' as const, quality: dyn.quality, dyn }] : []),
          ].sort((a, b) => a.quality - b.quality || (a.kind === 'calc' ? 1 : -1));
          const bestQ = bestFulfillableQuality(def, s);
          const hovered = hoverStep !== null && hoverStep.ordinal === s.ordinal;
          const hoverFor = (quality: number) => ({
            onMouseEnter: () => setHoverStep({ ordinal: s.ordinal, quality }),
            onMouseLeave: () => setHoverStep(null),
          });
          return (
            <div key={s.ordinal} className={wl.slotRowRange}>
              {nameCellFor(hovered ? hoverStep.quality : bestQ, hovered)}
              <span className={wl.steps}>
                {ladder.map((stepItem) => {
                  if (stepItem.kind === 'calc') {
                    const { dyn: d } = stepItem;
                    const full = d.coverage >= 1;
                    const mixed = d.mix.length > 1;
                    const propPct = pctAt(d.quality);
                    const mixText = d.mix
                      .map((m) => `${fmt(m.qty, s.unit)} q${m.quality}`)
                      .join(' + ');
                    return (
                      <span key="calc" className={wl.step}>
                        <span
                          className={full ? wl.stepNow : wl.stepPart}
                          {...hoverFor(d.quality)}
                          title={
                            (mixed
                              ? `calculated — the fabricator averages the pledged mix: ${mixText} → q${d.quality}`
                              : `the pledges sit entirely at q${d.quality}, off the preset's ladder`) +
                            (full
                              ? ''
                              : ` — ${fmt(s.reservedTotal, s.unit)} of ${fmt(s.required, s.unit)} pledged`)
                          }
                        >
                          {mixed ? 'Σ' : ''}q{d.quality}
                          {propPct ? ` → ${propPct}` : ''}
                          <span className={wl.stepTip}>
                            {full ? '✓' : `${Math.round(d.coverage * 100)}%`}
                          </span>
                        </span>
                      </span>
                    );
                  }
                  const { st } = stepItem;
                  const covered = st.missing <= 0;
                  const surpassed =
                    !covered && dyn !== null && dyn.coverage >= 1 && st.quality <= dyn.quality;
                  const partial = !covered && st.reservedAt > 0;
                  const propPct = pctAt(st.quality);
                  const sharePct =
                    s.required > 0
                      ? Math.round(Math.min(1, st.reservedAt / s.required) * 100)
                      : 100;
                  const clickable = canPledge;
                  return (
                    <span key={st.quality} className={wl.step}>
                      <span
                        className={`${
                          covered || surpassed
                            ? wl.stepOk
                            : partial
                              ? wl.stepPart
                              : wl.stepMiss
                        }${clickable ? ` ${styles.pledgeable}` : ''}`}
                        {...hoverFor(st.quality)}
                        onClick={clickable ? () => onPledge(line, st.quality) : undefined}
                        title={
                          (covered
                            ? st.anchored
                              ? `q${st.quality} — pledges cover this stop (${fmt(st.usable, s.unit)} usable)`
                              : `q${st.quality} — covered by higher-tier pledges; nothing pledged exactly at q${st.quality}`
                            : surpassed
                              ? `q${st.quality} — the pledged mix crafts past this stop (Σq${dyn.quality})`
                              : `q${st.quality} — ${fmt(st.reservedAt, s.unit)} pledged at this tier; ` +
                                `${fmt(st.usable, s.unit)} of ${fmt(s.required, s.unit)} usable toward the stop`) +
                          (clickable ? ' · click to pledge at this tier' : '')
                        }
                      >
                        q{st.quality}
                        {propPct ? ` → ${propPct}` : ''}
                        {covered ? (
                          st.anchored ? (
                            <span className={wl.stepTip}>✓</span>
                          ) : (
                            <span className={wl.stepTipX}>✗</span>
                          )
                        ) : surpassed ? (
                          st.reservedAt > 0 ? (
                            <span className={wl.stepTipWarn}>{sharePct}%</span>
                          ) : (
                            <span className={wl.stepTipX}>✗</span>
                          )
                        ) : (
                          partial && <span className={wl.stepTip}>{sharePct}%</span>
                        )}
                      </span>
                    </span>
                  );
                })}
              </span>
              <span
                className={`${wl.slotHave} ${styles.haveTight}`}
                title="pledged / required"
              >
                {formatQty(s.reservedTotal)} / {fmt(s.required, s.unit)}
              </span>
            </div>
          );
        })}
      </div>

      {pledges.length > 0 && (
        <PledgeFooter
          pledges={pledges}
          handleOf={handleOf}
          iAmLead={iAmLead}
          userId={userId}
          onOpen={() => setRosterOpen(true)}
        />
      )}
      {rosterOpen && (
        <PledgeRosterDialog
          orgId={orgId}
          card={card}
          pledges={pledges}
          handleOf={handleOf}
          nameOf={(uuid) =>
            card.lines.find((l) => l.subjectUuid === uuid)?.name ?? uuid.slice(0, 8)
          }
          iAmLead={iAmLead}
          userId={userId}
          onError={onError}
          onClose={() => setRosterOpen(false)}
        />
      )}
    </article>
  );
}

/** how many pledge rows wait on THIS viewer: their own open pledges
 * (theirs to hand over) and, for the lead, hand-overs to confirm */
function needsMe(pledges: OrgPledgeRow[], userId: string, iAmLead: boolean): number {
  return pledges.filter(
    (p) =>
      (p.user_id === userId && p.status === 'pledged') ||
      (iAmLead && p.status === 'handed_over'),
  ).length;
}

const FOOTER_NAMES_MAX = 8;

/** the goal card's quiet footer: who is in, and the door to the full
 * roster — the per-pledge list lives in the dialog, not on the card */
function PledgeFooter({
  pledges,
  handleOf,
  iAmLead,
  userId,
  onOpen,
}: {
  pledges: OrgPledgeRow[];
  handleOf: (uid: string) => string;
  iAmLead: boolean;
  userId: string;
  onOpen: () => void;
}) {
  // participants by how much they bring (nobody cares about anything
  // but the quantity) — sum across units, it only orders the names
  const participants = useMemo(() => {
    const by = new Map<string, number>();
    for (const p of pledges) {
      by.set(p.user_id, (by.get(p.user_id) ?? 0) + Number(p.quantity));
    }
    return [...by.entries()]
      .sort((a, b) => b[1] - a[1] || handleOf(a[0]).localeCompare(handleOf(b[0])))
      .map(([uid]) => uid);
  }, [pledges, handleOf]);
  const shown = participants.slice(0, FOOTER_NAMES_MAX);
  const more = participants.length - shown.length;
  const pending = needsMe(pledges, userId, iAmLead);

  return (
    <div className={styles.pledgeFooter}>
      <span className={styles.footWho}>
        {shown.map((uid) => handleOf(uid)).join(', ')}
        {more > 0 && <span className={styles.footMore}> … and {more} more</span>}
      </span>
      <button
        type="button"
        className={pending > 0 ? styles.rosterBtnPending : styles.rosterBtn}
        title="the full pledge roster — every tier, every participant, every status"
        onClick={onOpen}
      >
        roster{pending > 0 && ` · ${pending} need${pending === 1 ? 's' : ''} you`}
      </button>
    </div>
  );
}

/**
 * The full pledge roster, one goal deep: segments per material × exact
 * tier (slot order, best quality first), one SUMMED row per
 * participant inside each — nobody cares about anything but how much
 * each would provide. Actions ride the participant row when a single
 * pledge carries them, and unroll per pledge only when several do.
 */
function PledgeRosterDialog({
  orgId,
  card,
  pledges,
  handleOf,
  nameOf,
  iAmLead,
  userId,
  onError,
  onClose,
}: {
  orgId: number;
  card: OrgEntryCard;
  pledges: OrgPledgeRow[];
  handleOf: (uid: string) => string;
  nameOf: (uuid: string) => string;
  iAmLead: boolean;
  userId: string;
  onError: (e: { message: string }) => void;
  onClose: () => void;
}) {
  const withdraw = useWithdrawPledge(orgId);
  const confirm = useConfirmPledge(orgId);
  const handOver = useHandOverPledge(orgId);
  const deduct = useDeductFromHoldings();
  const [deducting, setDeducting] = useState<OrgPledgeRow | null>(null);
  const [storing, setStoring] = useState<OrgPledgeRow | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  interface Participant {
    userId: string;
    pledged: number;
    inFlight: number;
    delivered: number;
    unit: 'scu' | 'count';
    /** the rows this viewer can act on, in id order */
    actionable: OrgPledgeRow[];
  }
  interface Segment {
    key: string;
    subjectUuid: string;
    quality: number | null;
    unit: 'scu' | 'count';
    pledged: number;
    inFlight: number;
    delivered: number;
    participants: Participant[];
  }

  const segments = useMemo<Segment[]>(() => {
    const slotOrder = new Map(card.lines.map((l, i) => [l.subjectUuid, i]));
    const byKey = new Map<string, Segment>();
    for (const p of [...pledges].sort((a, b) => a.id - b.id)) {
      const key = `${p.subject_uuid}:${p.quality ?? 'x'}`;
      const seg =
        byKey.get(key) ??
        {
          key,
          subjectUuid: p.subject_uuid,
          quality: p.quality,
          unit: p.unit,
          pledged: 0,
          inFlight: 0,
          delivered: 0,
          participants: [],
        };
      byKey.set(key, seg);
      let part = seg.participants.find((x) => x.userId === p.user_id);
      if (!part) {
        part = { userId: p.user_id, pledged: 0, inFlight: 0, delivered: 0, unit: p.unit, actionable: [] };
        seg.participants.push(part);
      }
      const qty = Number(p.quantity);
      if (p.status === 'pledged') {
        seg.pledged = round3(seg.pledged + qty);
        part.pledged = round3(part.pledged + qty);
      } else if (p.status === 'handed_over') {
        seg.inFlight = round3(seg.inFlight + qty);
        part.inFlight = round3(part.inFlight + qty);
      } else {
        seg.delivered = round3(seg.delivered + qty);
        part.delivered = round3(part.delivered + qty);
      }
      if (
        (p.user_id === userId && p.status === 'pledged') ||
        (iAmLead && p.status === 'handed_over')
      ) {
        part.actionable.push(p);
      }
    }
    const segs = [...byKey.values()];
    for (const s of segs) {
      s.participants.sort(
        (a, b) =>
          b.delivered + b.inFlight + b.pledged - (a.delivered + a.inFlight + a.pledged) ||
          handleOf(a.userId).localeCompare(handleOf(b.userId)),
      );
    }
    // slot order first, then best quality leading — the chevron
    // ladder unrolled
    segs.sort(
      (a, b) =>
        (slotOrder.get(a.subjectUuid) ?? 99) - (slotOrder.get(b.subjectUuid) ?? 99) ||
        (b.quality ?? -1) - (a.quality ?? -1),
    );
    return segs;
  }, [pledges, card.lines, userId, iAmLead, handleOf]);

  const sums = (p: { pledged: number; inFlight: number; delivered: number }, unit: 'scu' | 'count') =>
    [
      p.pledged > 0 ? `${fmtQtyUnit(p.pledged, unit)} pledged` : null,
      p.inFlight > 0 ? `${fmtQtyUnit(p.inFlight, unit)} in flight` : null,
      p.delivered > 0 ? `${fmtQtyUnit(p.delivered, unit)} delivered` : null,
    ].filter(Boolean);

  const actionsFor = (p: OrgPledgeRow) =>
    p.status === 'handed_over' ? (
      <button
        type="button"
        className={styles.act}
        onClick={() => confirm.mutate(p.id, { onSuccess: (row) => setStoring(row), onError })}
      >
        confirm receipt
      </button>
    ) : (
      <>
        {iAmLead ? (
          // pledger IS the lead: handing over to yourself is a no-op
          // for the ledger — one click walks the pledge to delivered,
          // holdings untouched (custody takes over the backing rows)
          <button
            type="button"
            className={styles.act}
            disabled={handOver.isPending || confirm.isPending}
            title="you are pledger and lead — the goods stay in your hangar, earmarked for the goal; no deduct, no stow"
            onClick={() => {
              void (async () => {
                try {
                  await handOver.mutateAsync(p.id);
                  await confirm.mutateAsync(p.id);
                } catch (e) {
                  onError(e as { message: string });
                }
              })();
            }}
          >
            deliver in place
          </button>
        ) : (
          <button
            type="button"
            className={styles.act}
            onClick={() => handOver.mutate(p.id, { onSuccess: () => setDeducting(p), onError })}
          >
            mark handed over
          </button>
        )}
        <button type="button" className={styles.act} onClick={() => withdraw.mutate(p.id, { onError })}>
          withdraw
        </button>
      </>
    );

  return (
    <div className={styles.dialogScrim} onClick={onClose}>
      <div
        className={`${styles.dialog} ${styles.rosterDialog}`}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.rosterHead}>
          <h3 className={styles.dialogTitle}>Pledge roster — {card.outputName}</h3>
          <button type="button" className={styles.act} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        {segments.map((seg) => (
          <section key={seg.key} className={styles.rosterSeg}>
            <div className={styles.segHead}>
              <span className={styles.segName}>
                {nameOf(seg.subjectUuid)}
                {seg.quality !== null && <span className={styles.segQ}> q{seg.quality}</span>}
              </span>
              <span className={styles.segSums}>{sums(seg, seg.unit).join(' · ')}</span>
            </div>
            <ul className={styles.segRows}>
              {seg.participants.map((part) => (
                <li key={part.userId} className={styles.partRow}>
                  <span className={styles.heroWho}>{handleOf(part.userId)}</span>
                  <span className={styles.partSums}>{sums(part, part.unit).join(' · ')}</span>
                  {part.actionable.length === 1 && (
                    <span className={styles.heroActs}>{actionsFor(part.actionable[0])}</span>
                  )}
                  {part.actionable.length > 1 && (
                    <ul className={styles.subActs}>
                      {part.actionable.map((p) => (
                        <li key={p.id} className={styles.subActRow}>
                          <span>{fmtQtyUnit(Number(p.quantity), p.unit)}</span>
                          <span className={styles.heroActs}>{actionsFor(p)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {deducting !== null && (
          <DeductPrompt
            pledge={deducting}
            backing={deduct.backing(deducting)}
            nameOf={nameOf}
            onConfirm={(chosen) => {
              deduct.mutation.mutate({ pledge: deducting, chosen }, { onError });
              setDeducting(null);
            }}
            onClose={() => setDeducting(null)}
          />
        )}
        {storing !== null && (
          <StorePrompt
            pledge={storing}
            nameOf={nameOf}
            onError={onError}
            onDone={() => setStoring(null)}
          />
        )}
      </div>
    </div>
  );
}

/** the lead's half of the hand-over: the goods just became theirs to
 * hold FOR the org — offer to stow them into their own holdings,
 * where lead custody (the claim ladder's top stage) earmarks them
 * until the goal is fulfilled and removed */
function StorePrompt({
  pledge,
  nameOf,
  onError,
  onDone,
}: {
  pledge: OrgPledgeRow;
  nameOf: (uuid: string) => string;
  onError: (e: { message: string }) => void;
  onDone: () => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: locations = [] } = useLocations(versionId);
  const { data: materials = [] } = useMaterials(versionId);
  const upsert = useUpsertHolding();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<{ uuid: string; name: string } | null>(null);
  const storable = useMemo(() => locations.filter((l) => l.has_storage), [locations]);
  const hits = useMemo(
    () => (query.trim() === '' ? [] : fuzzyFilter(query, storable, (l) => l.name, 8)),
    [storable, query],
  );
  const isMaterial = useMemo(
    () => materials.some((m) => m.uuid === pledge.subject_uuid),
    [materials, pledge.subject_uuid],
  );

  return (
    <div className={styles.deductPrompt}>
      <span>
        Received {fmtQtyUnit(Number(pledge.quantity), pledge.unit)}{' '}
        {nameOf(pledge.subject_uuid)}
        {pledge.quality !== null && ` q${pledge.quality}`} — stow it into your
        holdings? It stays earmarked for the goal until the goal is removed.
      </span>
      <Autocomplete
        placeholder="where did you stow it…"
        query={query}
        onQuery={(q) => {
          setQuery(q);
          setPicked(null);
        }}
        hits={hits}
        keyOf={(l) => l.uuid}
        renderHit={(l) => l.name}
        onPick={(l) => {
          setPicked(l);
          setQuery(l.name);
        }}
      />
      <button
        type="button"
        className={styles.primaryBtn}
        disabled={picked === null || upsert.isPending}
        onClick={() =>
          upsert.mutate(
            {
              material_uuid: isMaterial ? pledge.subject_uuid : null,
              item_uuid: isMaterial ? null : pledge.subject_uuid,
              location_uuid: picked!.uuid,
              quality: pledge.quality,
              quantity: Number(pledge.quantity),
              unit: pledge.unit,
              recorded_build: '',
            },
            { onSuccess: onDone, onError },
          )
        }
      >
        stow it
      </button>
      <button type="button" onClick={onDone}>
        leave the ledger alone
      </button>
    </div>
  );
}

/** one holding a hand-over deduction draws on: the exact take, and the
 * holding's boxes when they are known and not stale (043: the boxes
 * that actually left can then be named) */
interface Backing {
  holdingId: number;
  take: number;
  boxes: BoxSpec[] | null;
}

/** hand-over deduction: take the pledged quantity from the same rows
 * the claim was backed by (exact subject+quality, wishlist claims
 * respected), then let every holdings consumer revalidate. By box
 * (043) where the prompt chose boxes: the take becomes their fill and
 * the box rows shrink with the holding; by quantity otherwise. */
function useDeductFromHoldings() {
  const userId = currentUserId();
  const qc = useQueryClient();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: holdings = [] } = useHoldings();
  const { data: items = [] } = useItems(versionId);
  const wishlistReserved = useWishlistReservations(versionId);
  const boxes = useHoldingBoxes().data;
  const backing = (pledge: OrgPledgeRow): Backing[] => {
    const bridge = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const takes = pledgeClaims(
      [{ id: pledge.id, subject_uuid: pledge.subject_uuid, quality: pledge.quality, quantity: pledge.quantity, unit: pledge.unit }],
      holdings,
      wishlistReserved,
      bridge,
    );
    return [...takes].map(([holdingId, take]) => {
      const h = holdings.find((x) => x.id === holdingId);
      const rows = h && h.unit === 'scu' ? boxes?.get(h.id) : undefined;
      const specs = rows && rows.length > 0 ? rows.map(toSpec) : null;
      return {
        holdingId,
        take,
        boxes: h && specs && !isStale(Number(h.quantity), specs) ? specs : null,
      };
    });
  };
  const mutation = useMutation({
    mutationFn: async ({ pledge, chosen }: { pledge: OrgPledgeRow; chosen: Record<number, BoxSpec[]> }) => {
      await deductFromHoldings(
        backing(pledge).map((b) => {
          const c = chosen[b.holdingId];
          return c && c.length > 0
            ? { holdingId: b.holdingId, take: sumBoxes(c), boxes: c }
            : { holdingId: b.holdingId, take: b.take };
        }),
      );
      holdingsChanged(qc, userId);
      void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
    },
  });
  return { backing, mutation };
}

/** "Handed over. Deduct … too?" — with the by-box selector for every
 * backing holding whose boxes are known, pre-filled with the smallest
 * boxes that cover the take ("that 0.682 box"); cleared, the row
 * deducts by quantity and its boxes go stale (043 rule 4) */
function DeductPrompt({
  pledge,
  backing,
  nameOf,
  onConfirm,
  onClose,
}: {
  pledge: OrgPledgeRow;
  backing: Backing[];
  nameOf: (uuid: string) => string;
  onConfirm: (chosen: Record<number, BoxSpec[]>) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Record<number, BoxSpec[]>>(() => {
    const init: Record<number, BoxSpec[]> = {};
    for (const b of backing) {
      if (b.boxes) {
        const cover = boxesCovering(b.boxes, b.take);
        if (cover.length > 0) init[b.holdingId] = cover;
      }
    }
    return init;
  });
  const boxed = backing.filter((b) => b.boxes !== null);
  return (
    <div className={styles.deductPrompt}>
      <span>
        Handed over. Deduct {fmtQtyUnit(Number(pledge.quantity), pledge.unit)}{' '}
        {nameOf(pledge.subject_uuid)} from your holdings too?
      </span>
      {boxed.map((b) => {
        const picked = chosen[b.holdingId] ?? [];
        return (
          <div key={b.holdingId} className={styles.deductBoxes}>
            <BoxSelector
              boxes={b.boxes!}
              value={picked}
              onChange={(next) =>
                setChosen((c) => {
                  const n = { ...c };
                  if (next.length > 0) n[b.holdingId] = next;
                  else delete n[b.holdingId];
                  return n;
                })
              }
            />
            <span className={styles.deductHow}>
              {picked.length > 0
                ? `by box: ${formatQty(sumBoxes(picked))} SCU leaves`
                : `by quantity: ${formatQty(b.take)} SCU — the holding's boxes go stale`}
            </span>
          </div>
        );
      })}
      <button type="button" className={styles.primaryBtn} onClick={() => onConfirm(chosen)}>
        yes, deduct
      </button>
      <button type="button" onClick={onClose}>
        leave the ledger alone
      </button>
    </div>
  );
}

function PledgeDialog({
  orgId,
  card,
  line,
  initialQuality,
  exposers,
  myOpenPledges,
  onClose,
  onError,
}: {
  orgId: number;
  card: OrgEntryCard;
  line: OrgNeedLine;
  initialQuality?: number;
  /** members whose lenses expose this subject — the equal-share headcount */
  exposers: number;
  myOpenPledges: OrgPledgeRow[];
  onClose: () => void;
  onError: (e: { message: string }) => void;
}) {
  const pledge = usePledge(orgId);
  const equalShare = exposers > 0 ? round3(line.remaining / exposers) : 0;
  const [qty, setQty] = useState('');
  const ranged = line.maxQuality > line.minQuality;
  // ranged: a tier is always picked (the preset's floor by default);
  // precise: pinned to the preset's exact ask; quality-less lines
  // (no floor) pledge without one
  const [quality, setQuality] = useState(
    initialQuality !== undefined
      ? String(initialQuality)
      : ranged || line.minQuality > 0
        ? String(line.minQuality)
        : '',
  );

  // a pledge is a promise the holdings must back: exact quality, after
  // lead custody (goods already DELIVERED to an org must never back a
  // new promise), the personal wishlist's reservations and my
  // already-open pledges (the full claim ladder, top to bottom)
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: holdings = [] } = useHoldings();
  const { data: items = [] } = useItems(versionId);
  const custody = useLeadCustody(versionId);
  const wishlistReserved = useWishlistReservations(versionId);
  const bridge = useMemo(
    () =>
      new Map(
        items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
      ),
    [items],
  );
  const openClaims = useMemo(
    () => pledgeClaims(myOpenPledges, holdings, sumClaims(custody, wishlistReserved), bridge),
    [myOpenPledges, holdings, custody, wishlistReserved, bridge],
  );
  const canon = (u: string) => bridge.get(u) ?? u;
  // catalog counting semantics, same as pledgeClaims: a gem material's
  // holdings are piece-counted though the schema stamps them 'scu'
  const gems = useMemo(() => new Set(bridge.values()), [bridge]);
  const effective = (unit: 'scu' | 'count', canonUuid: string) =>
    gems.has(canonUuid) ? 'count' : unit;
  // ranged slots pick from a list, not a free number: the preset's
  // ladder stops inside the window, the window's own ends, and the
  // exact qualities the hangar holds (backing is exact-quality — a
  // stop you hold nothing at cannot be backed anyway)
  const { data: dlgMaterials = [] } = useMaterials(versionId);
  const { data: dlgTiers = [] } = useAllQualityTiers(versionId);
  const dlgBoxes = useHoldingBoxes().data;
  const qualityChoices = useMemo(() => {
    if (!ranged) return [];
    const stopsFor = makeStopsFor(dlgTiers, dlgMaterials, items);
    const isItem = !dlgMaterials.some((m) => m.uuid === line.subjectUuid);
    const { stops } = stopsFor(line.subjectUuid, isItem);
    const set = new Set<number>(
      stops.filter((s) => s >= line.minQuality && s <= line.maxQuality),
    );
    set.add(line.minQuality);
    set.add(line.maxQuality);
    for (const h of holdings) {
      if (h.quality === null || h.quality < line.minQuality) continue;
      const hCanon = canon(h.material_uuid ?? h.item_uuid!);
      if (hCanon !== canon(line.subjectUuid)) continue;
      if (effective(h.unit, hCanon) !== effective(line.unit, hCanon)) continue;
      set.add(h.quality);
    }
    if (initialQuality !== undefined) set.add(initialQuality);
    return [...set].sort((a, b) => b - a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranged, dlgTiers, dlgMaterials, items, holdings, gems, bridge, line, initialQuality]);
  const backable = (q: number | null): number =>
    round3(
      holdings.reduce((acc, h) => {
        if (h.quality !== q) return acc;
        const hCanon = canon(h.material_uuid ?? h.item_uuid!);
        if (hCanon !== canon(line.subjectUuid)) return acc;
        if (effective(h.unit, hCanon) !== effective(line.unit, hCanon)) return acc;
        // exact, continuous — a pledge is a rung of the ladder (043 rule 1)
        const locked =
          (custody.get(h.id) ?? 0) + (wishlistReserved.get(h.id) ?? 0) + (openClaims.get(h.id) ?? 0);
        return acc + freeOf(Number(h.quantity), locked).free;
      }, 0),
    );
  const q = quality.trim() === '' ? null : Number(quality);
  const avail = backable(q);
  // 043: the boxes the backing holdings hold, as a hint beside the
  // number — a pledge is exact, the hand-over is by box (rule 4)
  const backingBoxes = mergeBoxes(
    holdings.flatMap((h) => {
      if (h.quality !== q || h.unit !== 'scu') return [];
      const hCanon = canon(h.material_uuid ?? h.item_uuid!);
      if (hCanon !== canon(line.subjectUuid)) return [];
      const rows = dlgBoxes?.get(h.id);
      if (!rows || rows.length === 0) return [];
      const specs = rows.map(toSpec);
      return isStale(Number(h.quantity), specs) ? [] : specs;
    }),
    [],
  );
  const over = Number(qty) > avail;
  // nothing at ANY offered tier could back a pledge: the dialog is a
  // dead end — one plain sentence beats four chips of tiny numbers
  const deadEnd = ranged ? qualityChoices.every((qc) => backable(qc) <= 0) : avail <= 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const quantity = round3(Number(qty));
    if (!(quantity > 0) || quantity > avail) return;
    pledge.mutate(
      {
        entry_id: card.row.id,
        subject_uuid: line.subjectUuid,
        quality: quality.trim() === '' ? null : Number(quality),
        quantity,
        unit: line.unit,
      },
      { onSuccess: onClose, onError },
    );
  };

  return (
    <div className={styles.dialogScrim} onClick={onClose}>
      <form className={styles.dialog} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h3 className={styles.dialogTitle}>
          Pledge {line.name} — {card.outputName}
        </h3>
        {deadEnd ? (
          <>
            <p className={styles.error}>
              You have no {line.name} free to pledge
              {ranged
                ? ` at any tier of the preset's q${line.minQuality}–q${line.maxQuality} window`
                : line.minQuality > 0
                  ? ` at q${line.minQuality}`
                  : ''}{' '}
              — org goods in your custody, your wishlist and your open
              pledges all come first.
            </p>
            <div className={styles.dialogRow}>
              <button type="button" onClick={onClose}>
                close
              </button>
            </div>
          </>
        ) : (
          <>
        <p className={styles.hint}>
          The number is yours to give: pledge what you can actually hand
          over, boxes and all.
          {ranged &&
            ` The preset ranges q${line.minQuality}–q${line.maxQuality} — better tiers push the craft further.`}
        </p>
        <div className={styles.hints}>
          <button type="button" onClick={() => setQty(String(line.remaining))}>
            remaining: {formatQty(line.remaining)}
          </button>
          <button
            type="button"
            title={`the remaining need split between the ${exposers} member${exposers === 1 ? '' : 's'} whose lenses expose this material`}
            disabled={exposers === 0}
            onClick={() => setQty(String(equalShare))}
          >
            equal share of {exposers}: {formatQty(equalShare)}
          </button>
          <button
            type="button"
            title="what your holdings can actually back at this quality, after your wishlist and your open pledges"
            disabled={avail <= 0}
            onClick={() => setQty(String(round3(Math.min(avail, line.remaining))))}
          >
            you can back: {formatQty(avail)}
            {q !== null && ` at q${q}`}
          </button>
          {backingBoxes.length > 0 && (
            <span className={styles.backBoxes} title="the boxes those holdings are in — the hand-over will be by box">
              <BoxesStrip boxes={backingBoxes} />
            </span>
          )}
        </div>
        <div className={styles.dialogRow}>
          <label>
            quantity ({unitWord(line.unit)})
            <input
              className={styles.qtyInput}
              type="number"
              step="0.001"
              min="0.001"
              value={qty}
              autoFocus
              onChange={(e) => setQty(e.target.value)}
            />
          </label>
          {ranged ? (
            <label>
              quality (preset q{line.minQuality}–q{line.maxQuality})
              <select value={quality} onChange={(e) => setQuality(e.target.value)}>
                {qualityChoices.map((qc) => (
                  <option key={qc} value={String(qc)}>
                    q{qc}
                    {qc > line.maxQuality ? ' · above range' : ''}
                    {` — backs ${formatQty(backable(qc))}`}
                  </option>
                ))}
              </select>
            </label>
          ) : line.minQuality > 0 ? (
            <span className={styles.fixedQ}>
              quality
              <span
                className={styles.fixedQVal}
                title="the preset asks for this exact tier — nothing to choose"
              >
                q{line.minQuality}
              </span>
            </span>
          ) : null}
        </div>
        {over && (
          <p className={styles.error}>
            You hold only {formatQty(avail)} {unitWord(line.unit)} unreserved
            {q !== null ? ` at q${q}` : ' without a quality'} — org goods in
            your custody, your wishlist and your open pledges all come first.
            A pledge is a promise your holdings can keep.
          </p>
        )}
        <div className={styles.dialogRow}>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={pledge.isPending || !(Number(qty) > 0) || over}
          >
            pledge it
          </button>
          <button type="button" onClick={onClose}>cancel</button>
        </div>
          </>
        )}
      </form>
    </div>
  );
}
