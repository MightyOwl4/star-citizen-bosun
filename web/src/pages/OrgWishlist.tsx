/**
 * The org wishlist (022): owner-curated crafting goals, derived
 * material needs, consent-based pledges, and the hero board. Every
 * suggested number is a hint — the pledger types the final quantity
 * (3 decimals welcome). Hand-over offers to deduct the goods from the
 * pledger's holdings (yes-with-confirm); the entry's lead confirms
 * receipt, and confirmed rows stay on the board forever.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import {
  useBlueprints,
  useBlueprintSlots,
  useItems,
  useMaterials,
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
import { useWishlistReservations } from '@/lib/api/reservations';
import { fuzzyFilter } from '@/lib/fuzzy';
import { orgEntryNeeds, type OrgEntryNeeds, type OrgNeedLine } from '@/lib/orgNeeds';
import { pledgeClaims } from '@/lib/orgPledges';
import { formatQty, round3 } from '@/lib/quantity';
import { currentUserId } from '@/lib/session';
import { makeStopsFor } from '@/lib/wishlistResolve';
import styles from './OrgWishlist.module.scss';

const TIER_LABEL = ['must-have', 'desired', 'nice-to-have'];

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
  const removeEntry = useRemoveOrgWishlistEntry(orgId);
  const updateEntry = useUpdateOrgWishlistEntry(orgId);
  const [pledging, setPledging] = useState<{ entry: OrgEntryNeeds; line: OrgNeedLine } | null>(null);

  const needs = useMemo(
    () =>
      orgEntryNeeds(
        entries, pledges, blueprints, slots, options, items, materials,
        makeStopsFor(allTiers, materials, items),
      ),
    [entries, pledges, blueprints, slots, options, items, materials, allTiers],
  );
  const needsById = new Map(needs.map((n) => [n.entryId, n]));
  const handleOf = (uid: string) =>
    members.find((m) => m.user_id === uid)?.handle ?? uid.slice(0, 8);
  const contributorCountHere = members.filter((m) => m.lens_id !== null).length;
  const myExposure = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of contributions) {
      if (c.user_id !== userId) continue;
      map.set(c.subject_uuid, round3((map.get(c.subject_uuid) ?? 0) + Number(c.quantity)));
    }
    return map;
  }, [contributions, userId]);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Org wishlist</h2>
      {entries.length === 0 && (
        <p className={styles.hint}>
          Nothing on the list{isOwner ? ' — add a crafting goal below.' : ' yet.'}
        </p>
      )}
      <ul className={styles.entries}>
        {entries.map((e) => {
          const need = needsById.get(e.id);
          const entryPledges = pledges.filter((p) => p.entry_id === e.id);
          const lead = e.lead_user_id ?? mine.org?.default_lead_user_id ?? null;
          const iAmLead = lead === userId;
          return (
            <li key={e.id} className={styles.entry}>
              <div className={styles.entryHead}>
                <span className={styles.entryName}>
                  {need?.outputName ?? e.blueprint_uuid.slice(0, 8)} ×{e.count}
                </span>
                <span className={styles.tierChip}>{TIER_LABEL[e.tier]}</span>
                <span className={styles.lead}>
                  lead:{' '}
                  {isOwner ? (
                    <select
                      className={styles.leadPick}
                      value={e.lead_user_id ?? ''}
                      onChange={(ev) =>
                        updateEntry.mutate(
                          { id: e.id, patch: { lead_user_id: ev.target.value === '' ? null : ev.target.value } },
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
                  <button
                    type="button"
                    className={styles.act}
                    onClick={() => removeEntry.mutate(e.id, { onError })}
                  >
                    remove
                  </button>
                )}
              </div>

              {need !== undefined && need.lines.length > 0 && (
                <ul className={styles.needs}>
                  {need.lines.map((l) => (
                    <li key={l.subjectUuid} className={styles.needLine}>
                      <span>
                        {l.name} — needs {formatQty(l.required)} {l.unit}
                        {l.minQuality > 0 && ` (q${l.minQuality}+)`}
                      </span>
                      <span className={l.remaining > 0 ? styles.remaining : styles.covered}>
                        {l.remaining > 0 ? `${formatQty(l.remaining)} unpledged` : 'covered'}
                      </span>
                      {mine.lens_id !== null && l.remaining > 0 && (
                        <button
                          type="button"
                          className={styles.act}
                          onClick={() => setPledging({ entry: need, line: l })}
                        >
                          pledge
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {entryPledges.length > 0 && (
                <HeroBoard
                  orgId={orgId}
                  pledges={entryPledges}
                  handleOf={handleOf}
                  nameOf={(uuid) =>
                    need?.lines.find((l) => l.subjectUuid === uuid)?.name ?? uuid.slice(0, 8)
                  }
                  iAmLead={iAmLead}
                  userId={userId}
                  onError={onError}
                />
              )}
            </li>
          );
        })}
      </ul>

      {isOwner && <AddEntry orgId={orgId} entryCount={entries.length} onError={onError} />}

      {pledging !== null && (
        <PledgeDialog
          orgId={orgId}
          entry={pledging.entry}
          line={pledging.line}
          contributors={contributorCountHere}
          myExposure={myExposure.get(pledging.line.subjectUuid) ?? 0}
          onClose={() => setPledging(null)}
          onError={onError}
        />
      )}
    </section>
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
  const add = useAddOrgWishlistEntry(orgId);
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(1);
  const [tier, setTier] = useState(1);

  const named = useMemo(() => {
    const itemName = new Map(items.map((i) => [i.uuid, i.name]));
    return blueprints
      .map((b) => ({ uuid: b.uuid, name: itemName.get(b.output_item_uuid) ?? '' }))
      .filter((b) => b.name !== '');
  }, [blueprints, items]);
  const hits = useMemo(
    () => (query.trim() === '' ? [] : fuzzyFilter(query, named, (b) => b.name, 8)),
    [named, query],
  );

  return (
    <div className={styles.addRow}>
      <Autocomplete
        placeholder="add a crafting goal…"
        query={query}
        onQuery={setQuery}
        hits={hits}
        keyOf={(b) => b.uuid}
        renderHit={(b) => b.name}
        onPick={(b) => {
          add.mutate(
            { blueprint_uuid: b.uuid, count, tier, lead_user_id: null, position: entryCount },
            { onError },
          );
          setQuery('');
        }}
      />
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
    </div>
  );
}

function PledgeDialog({
  orgId,
  entry,
  line,
  contributors,
  myExposure,
  onClose,
  onError,
}: {
  orgId: number;
  entry: OrgEntryNeeds;
  line: OrgNeedLine;
  contributors: number;
  myExposure: number;
  onClose: () => void;
  onError: (e: { message: string }) => void;
}) {
  const pledge = usePledge(orgId);
  const equalShare = contributors > 0 ? round3(line.remaining / contributors) : 0;
  const [qty, setQty] = useState('');
  const [quality, setQuality] = useState(line.minQuality > 0 ? String(line.minQuality) : '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const quantity = round3(Number(qty));
    if (!(quantity > 0)) return;
    pledge.mutate(
      {
        entry_id: entry.entryId,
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
          Pledge {line.name} — {entry.outputName}
        </h3>
        <p className={styles.hint}>
          The number is yours to give: pledge what you can actually hand
          over, boxes and all.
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
          <button type="submit" disabled={pledge.isPending || !(Number(qty) > 0)}>
            pledge it
          </button>
          <button type="button" onClick={onClose}>cancel</button>
        </div>
      </form>
    </div>
  );
}
