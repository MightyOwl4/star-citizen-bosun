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
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { TierMark } from '@/components/TierMark/TierMark';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItems,
  useMaterials,
  useSlotModifiers,
  useSlotOptions,
} from '@/lib/api/crafting';
import { deductFromHoldings, holdingsChanged } from '@/lib/api/holdingsMutations';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import {
  useAddOrgWishlistEntry,
  useConfirmPledge,
  useHandOverPledge,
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
import { useAllPresets, type WishlistPreset } from '@/lib/api/wishlist';
import { useWishlistReservations } from '@/lib/api/reservations';
import { evaluatePiecewise, formatDelta, modifierDelta } from '@/lib/craftQuality';
import { fuzzyFilter } from '@/lib/fuzzy';
import { orgWishlistCards, type OrgEntryCard, type OrgNeedLine } from '@/lib/orgNeeds';
import { pledgeClaims } from '@/lib/orgPledges';
import { formatQty, round3 } from '@/lib/quantity';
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
  const { data: contributions = [] } = useOrgContributions(orgId);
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
  const contributorCountHere = members.filter((m) => m.lens_id !== null).length;
  const iAmContributor = mine.lens_id !== null;
  const myExposure = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of contributions) {
      if (c.user_id !== userId) continue;
      map.set(c.subject_uuid, round3((map.get(c.subject_uuid) ?? 0) + Number(c.quantity)));
    }
    return map;
  }, [contributions, userId]);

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
      <h2 className={styles.sectionTitle}>Org wishlist</h2>
      {entries.length === 0 && (
        <p className={styles.hint}>
          Nothing on the list{isOwner ? ' — add a crafting goal below.' : ' yet.'}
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

      {isOwner && <AddEntry orgId={orgId} entryCount={entries.length} onError={onError} />}

      {pledging !== null && (
        <PledgeDialog
          orgId={orgId}
          card={pledging.card}
          line={pledging.line}
          initialQuality={pledging.quality}
          contributors={contributorCountHere}
          myExposure={myExposure.get(pledging.line.subjectUuid) ?? 0}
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

  const slotMeta = useMemo(
    () => buildSlotMeta(card.row.blueprint_uuid, slots, modifiers, propNameByKey, outputType),
    [card.row.blueprint_uuid, slots, modifiers, propNameByKey, outputType],
  );

  const lead = card.row.lead_user_id ?? mine.org?.default_lead_user_id ?? null;
  const iAmLead = lead === userId;
  const alloc = card.allocation;

  const fmt = (qty: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(qty)} SCU` : `×${formatQty(qty)}`;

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
              <option value="">org default</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.handle ?? m.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
          ) : lead !== null ? (
            handleOf(lead)
          ) : (
            'none yet'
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
          const pledgeBtn = canPledge && (
            <button
              type="button"
              className={styles.act}
              title={
                line.remaining > 0
                  ? 'pledge toward this material'
                  : 'covered — pledge more or a higher tier'
              }
              onClick={() => onPledge(line)}
            >
              pledge
            </button>
          );

          if (def.max <= def.min) {
            return (
              <div key={s.ordinal} className={wl.slotRow}>
                {nameCellFor(s.missing > 0 ? null : s.targetQuality, false)}
                <span className={wl.slotTarget}>q{s.targetQuality}</span>
                <span className={wl.slotHave}>
                  {fmt(s.reservedTotal, s.unit)} / {fmt(s.required, s.unit)}
                </span>
                <span className={s.missing > 0 ? wl.slotMissing : wl.slotOk}>
                  {s.missing > 0 ? `unpledged ${fmt(s.missing, s.unit)}` : 'pledged'}
                </span>
                {pledgeBtn}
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
              <span className={wl.slotHave}>
                {fmt(s.reservedTotal, s.unit)} / {fmt(s.required, s.unit)}
              </span>
              {pledgeBtn}
            </div>
          );
        })}
      </div>

      {pledges.length > 0 && (
        <HeroBoard
          orgId={orgId}
          pledges={pledges}
          handleOf={handleOf}
          nameOf={(uuid) =>
            card.lines.find((l) => l.subjectUuid === uuid)?.name ?? uuid.slice(0, 8)
          }
          iAmLead={iAmLead}
          userId={userId}
          onError={onError}
        />
      )}
    </article>
  );
}

function HeroBoard({
  orgId,
  pledges,
  handleOf,
  nameOf,
  iAmLead,
  userId,
  onError,
}: {
  orgId: number;
  pledges: OrgPledgeRow[];
  handleOf: (uid: string) => string;
  nameOf: (uuid: string) => string;
  iAmLead: boolean;
  userId: string;
  onError: (e: { message: string }) => void;
}) {
  const withdraw = useWithdrawPledge(orgId);
  const confirm = useConfirmPledge(orgId);
  const handOver = useHandOverPledge(orgId);
  const deduct = useDeductFromHoldings();
  const [deducting, setDeducting] = useState<OrgPledgeRow | null>(null);

  const STATUS_LABEL: Record<OrgPledgeRow['status'], string> = {
    pledged: 'consented',
    handed_over: 'handed over',
    confirmed: 'delivered',
  };

  return (
    <>
      <ul className={styles.heroBoard}>
        {pledges.map((p) => (
          <li key={p.id} className={styles.heroRow}>
            <span className={styles.heroWho}>{handleOf(p.user_id)}</span>
            <span>
              {formatQty(Number(p.quantity))} {p.unit} {nameOf(p.subject_uuid)}
              {p.quality !== null && ` q${p.quality}`}
            </span>
            <span className={`${styles.status} ${styles[`status_${p.status}`]}`}>
              {STATUS_LABEL[p.status]}
            </span>
            {p.user_id === userId && p.status === 'pledged' && (
              <span className={styles.heroActs}>
                <button
                  type="button"
                  className={styles.act}
                  onClick={() =>
                    handOver.mutate(p.id, {
                      onSuccess: () => setDeducting(p),
                      onError,
                    })
                  }
                >
                  mark handed over
                </button>
                <button
                  type="button"
                  className={styles.act}
                  onClick={() => withdraw.mutate(p.id, { onError })}
                >
                  withdraw
                </button>
              </span>
            )}
            {iAmLead && p.status === 'handed_over' && (
              <button
                type="button"
                className={styles.act}
                onClick={() => confirm.mutate(p.id, { onError })}
              >
                confirm receipt
              </button>
            )}
          </li>
        ))}
      </ul>
      {deducting !== null && (
        <div className={styles.deductPrompt}>
          <span>
            Handed over. Deduct {formatQty(Number(deducting.quantity))} {deducting.unit} from
            your holdings too?
          </span>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              deduct.mutate(deducting, { onError });
              setDeducting(null);
            }}
          >
            yes, deduct
          </button>
          <button type="button" onClick={() => setDeducting(null)}>
            leave the ledger alone
          </button>
        </div>
      )}
    </>
  );
}

/** hand-over deduction: take the pledged quantity from the same rows
 * the claim was backed by (exact subject+quality, wishlist claims
 * respected), then let every holdings consumer revalidate */
function useDeductFromHoldings() {
  const userId = currentUserId();
  const qc = useQueryClient();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: holdings = [] } = useHoldings();
  const { data: items = [] } = useItems(versionId);
  const wishlistReserved = useWishlistReservations(versionId);
  return useMutation({
    mutationFn: async (pledge: OrgPledgeRow) => {
      const bridge = new Map(
        items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
      );
      const takes = pledgeClaims(
        [{ id: pledge.id, subject_uuid: pledge.subject_uuid, quality: pledge.quality, quantity: pledge.quantity, unit: pledge.unit }],
        holdings,
        wishlistReserved,
        bridge,
      );
      await deductFromHoldings(
        [...takes].map(([holdingId, take]) => ({
          holdingId,
          take,
          current: Number(holdings.find((h) => h.id === holdingId)?.quantity ?? 0),
        })),
      );
      holdingsChanged(qc, userId);
    },
  });
}

/** the owner's add row: blueprint, then count / tier / one of YOUR
 * presets to snapshot onto the entry (00073) */
function AddEntry({
  orgId,
  entryCount,
  onError,
}: {
  orgId: number;
  entryCount: number;
  onError: (e: { message: string }) => void;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: presets = [] } = useAllPresets();
  const add = useAddOrgWishlistEntry(orgId);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<{ uuid: string; name: string; itemUuid: string } | null>(null);
  const [presetId, setPresetId] = useState('');
  const [count, setCount] = useState(1);
  const [tier, setTier] = useState(1);

  const named = useMemo(() => {
    const itemName = new Map(items.map((i) => [i.uuid, i.name]));
    return blueprints
      .map((b) => ({
        uuid: b.uuid,
        itemUuid: b.output_item_uuid,
        name: itemName.get(b.output_item_uuid) ?? '',
      }))
      .filter((b) => b.name !== '');
  }, [blueprints, items]);
  const hits = useMemo(
    () => (query.trim() === '' ? [] : fuzzyFilter(query, named, (b) => b.name, 8)),
    [named, query],
  );
  const myPresets = picked === null ? [] : presets.filter((p) => p.item_uuid === picked.itemUuid);

  const snapshotOf = (p: WishlistPreset | undefined) =>
    p === undefined
      ? { preset_name: null, preset_mode: null, preset_values: null }
      : {
          preset_name: p.name,
          preset_mode: p.mode,
          preset_values: [...p.values.entries()].map(([ordinal, v]) => ({
            ordinal,
            min: v.min,
            max: v.max,
          })),
        };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (picked === null) return;
    add.mutate(
      {
        blueprint_uuid: picked.uuid,
        count,
        tier,
        lead_user_id: null,
        position: entryCount,
        ...snapshotOf(myPresets.find((p) => String(p.id) === presetId)),
      },
      {
        onSuccess: () => {
          setPicked(null);
          setQuery('');
          setPresetId('');
          setCount(1);
        },
        onError,
      },
    );
  };

  return (
    <form className={styles.addRow} onSubmit={submit}>
      {picked === null ? (
        <Autocomplete
          placeholder="add a crafting goal…"
          query={query}
          onQuery={setQuery}
          hits={hits}
          keyOf={(b) => b.uuid}
          renderHit={(b) => b.name}
          onPick={(b) => {
            setPicked(b);
            setQuery(b.name);
          }}
        />
      ) : (
        <button
          type="button"
          className={styles.act}
          title="pick another blueprint"
          onClick={() => {
            setPicked(null);
            setQuery('');
            setPresetId('');
          }}
        >
          {picked.name} ✕
        </button>
      )}
      <label className={styles.hint}>
        ×
        <input
          type="number"
          className={styles.numInput}
          min={1}
          value={count}
          onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
        />
      </label>
      <select value={tier} onChange={(e) => setTier(Number(e.target.value))}>
        {TIER_LABEL.map((t, i) => (
          <option key={t} value={i}>{t}</option>
        ))}
      </select>
      {picked !== null && (
        <select
          value={presetId}
          title="snapshot one of your craft presets onto this goal — members see its quality targets"
          onChange={(e) => setPresetId(e.target.value)}
        >
          <option value="">T3 baseline</option>
          {myPresets.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name} ({p.mode})
            </option>
          ))}
        </select>
      )}
      {picked !== null && (
        <button type="submit" className={styles.primaryBtn} disabled={add.isPending}>
          add
        </button>
      )}
    </form>
  );
}

function PledgeDialog({
  orgId,
  card,
  line,
  initialQuality,
  contributors,
  myExposure,
  onClose,
  onError,
}: {
  orgId: number;
  card: OrgEntryCard;
  line: OrgNeedLine;
  initialQuality?: number;
  contributors: number;
  myExposure: number;
  onClose: () => void;
  onError: (e: { message: string }) => void;
}) {
  const pledge = usePledge(orgId);
  const equalShare = contributors > 0 ? round3(line.remaining / contributors) : 0;
  const [qty, setQty] = useState('');
  const [quality, setQuality] = useState(
    initialQuality !== undefined
      ? String(initialQuality)
      : line.minQuality > 0
        ? String(line.minQuality)
        : '',
  );
  const ranged = line.maxQuality > line.minQuality;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const quantity = round3(Number(qty));
    if (!(quantity > 0)) return;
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
          <button type="button" onClick={() => setQty(String(equalShare))}>
            equal share: {formatQty(equalShare)}
          </button>
          <button
            type="button"
            disabled={myExposure <= 0}
            onClick={() => setQty(String(round3(Math.min(myExposure, line.remaining))))}
          >
            your exposure: {formatQty(myExposure)}
          </button>
        </div>
        <div className={styles.dialogRow}>
          <label>
            quantity ({line.unit})
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={qty}
              autoFocus
              onChange={(e) => setQty(e.target.value)}
            />
          </label>
          <label>
            quality (optional)
            <input
              type="number"
              min={0}
              max={1000}
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
            />
          </label>
        </div>
        <div className={styles.dialogRow}>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={pledge.isPending || !(Number(qty) > 0)}
          >
            pledge it
          </button>
          <button type="button" onClick={onClose}>cancel</button>
        </div>
      </form>
    </div>
  );
}
