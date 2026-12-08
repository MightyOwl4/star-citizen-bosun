/**
 * One org (022), worn as tabs under the OrgsArea org row: Materials
 * (your attachment + the pool in the Materials tier-grid voice),
 * Wishlist, Contributors (the hero board — what members actually
 * DELIVERED), Lenses, Members (roster with per-member lens exposure,
 * open to every member; the owner tools — promote, kick, force-detach
 * — and the invite minting only render for owners) and Details
 * carries the profile, rename and the danger zone. Draft status is computed from
 * the roster (fewer than two contributing members) and announced above
 * the tabs: a draft org's share links don't resolve. Destructive
 * actions arm on first click and fire on the second (the admin
 * console's two-step, inlined).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { PencilIcon } from '@/components/Icons/Icons';
import { TabStrip } from '@/components/TabStrip/TabStrip';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { lensesOfKind, useLenses } from '@/lib/api/lenses';
import {
  contributionsOfShelf,
  contributorCount,
  isContributor,
  useDestroyOrg,
  useOrgPledges,
  useDetachLens,
  useKickMember,
  useLeaveOrg,
  inviteUrl,
  useMintInvite,
  useMyOrgs,
  useAttachLens,
  useUpdateOrgProfile,
  type OrgRow,
  useOrgContributions,
  useOrgInvites,
  useOrgMembers,
  useRenameOrg,
  useRevokeInvite,
  useSetMemberRole,
  type MyMembership,
  type OrgContributionRow,
  type OrgMemberRow,
} from '@/lib/api/orgs';
import { displayMaterialName } from '@/lib/elementCodes';
import { formatQty, round3 } from '@/lib/quantity';
import { currentUserId } from '@/lib/session';
import { OrgInventory } from './OrgInventory';
import { OrgStash } from './OrgStash';
import { OrgTrade } from './OrgTrade';
import { OrgLenses } from './OrgLenses';
import { OrgWishlist } from './OrgWishlist';
import styles from './OrgPage.module.scss';

export const ORG_SECTIONS = [
  'materials',
  'stash',
  'trade',
  'wishlist',
  'contributors',
  'lenses',
  'members',
  'details',
] as const;
export type OrgSection = (typeof ORG_SECTIONS)[number];

const fmtSince = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium' });
const fmtWhen = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** two-step destructive button: first click arms (4 s), second fires */
function ArmButton({
  label,
  onFire,
  danger = false,
  disabled = false,
}: {
  label: string;
  onFire: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={disabled}
      className={`${styles.act} ${danger ? styles.actDanger : ''} ${armed ? styles.actArmed : ''}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onFire();
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? 'sure?' : label}
    </button>
  );
}

export function OrgShell({ orgId, section }: { orgId: number; section: OrgSection }) {
  const userId = currentUserId();
  const { data: memberships = [], isPending: orgsPending } = useMyOrgs();
  const mine = memberships.find((m) => m.org_id === orgId);
  const isMember = mine !== undefined;
  const isOwner = mine?.role === 'owner';
  const { data: members = [], isPending: membersPending } = useOrgMembers(isMember ? orgId : null);
  const { data: contributions = [] } = useOrgContributions(isMember ? orgId : null);
  // 050: the pool has two shelves; every reader names the one it means
  const matContributions = useMemo(() => contributionsOfShelf(contributions, 'materials'), [contributions]);
  const gearContributions = useMemo(() => contributionsOfShelf(contributions, 'items'), [contributions]);
  const [error, setError] = useState<string | null>(null);
  const fail = (err: { message: string }) => setError(err.message);

  if (orgsPending) return null;
  if (mine === undefined) {
    return (
      <p className={styles.empty}>
        Not a member of this organisation. <Link to="/orgs/manage">Back to your orgs.</Link>
      </p>
    );
  }

  const base = `/orgs/${orgId}`;
  const contributors = contributorCount(members);
  const isDraft = !membersPending && contributors < 2;
  const owners = members.filter((m) => m.role === 'owner').length;

  return (
    <div className={styles.page}>
      {isDraft && (
        <p className={styles.draftBanner}>
          <strong>draft</strong> — this org has {contributors === 0 ? 'no' : 'one'}{' '}
          contributing member{contributors === 1 ? '' : 's'}. Share links stay
          off until two members attach a lens; everything else works.
        </p>
      )}

      <TabStrip
        tabs={[
          { to: `${base}/materials`, label: 'Materials' },
          { to: `${base}/stash`, label: 'Stash' },
          { to: `${base}/trade`, label: 'Trade' },
          { to: `${base}/wishlist`, label: 'Wishlist' },
          { to: `${base}/contributors`, label: 'Contributors' },
          { to: `${base}/lenses`, label: 'Lenses' },
          { to: `${base}/members`, label: 'Members' },
          { to: `${base}/details`, label: 'Details' },
        ]}
      />

      {error !== null && <p className={styles.error}>{error}</p>}

      {section === 'materials' && (
        <>
          <YourLens orgId={orgId} mine={mine} kind="materials" onError={fail} />
          <OrgInventory contributions={matContributions} members={members} />
        </>
      )}
      {section === 'stash' && (
        <>
          <YourLens orgId={orgId} mine={mine} kind="items" onError={fail} />
          <OrgStash contributions={gearContributions} members={members} />
        </>
      )}
      {section === 'trade' && <OrgTrade contributions={matContributions} />}
      {section === 'wishlist' && (
        <OrgWishlist orgId={orgId} mine={mine} members={members} isOwner={isOwner} onError={fail} />
      )}
      {section === 'contributors' && <Contributors orgId={orgId} members={members} />}
      {section === 'lenses' && (
        <OrgLenses orgId={orgId} isOwner={isOwner} isDraft={isDraft} onError={fail} />
      )}
      {section === 'members' && (
        <>
          <Roster
            orgId={orgId}
            members={members}
            contributions={contributions}
            isOwner={isOwner}
            owners={owners}
            userId={userId}
            onError={fail}
          />
          {isOwner && <Invites orgId={orgId} onError={fail} />}
        </>
      )}
      {section === 'details' && (
        <Details
          orgId={orgId}
          mine={mine}
          isOwner={isOwner}
          owners={owners}
          membersCount={members.length}
          onError={fail}
        />
      )}
    </div>
  );
}

/** Details tab: profile (owner-editable), rename, and the danger zone.
 * Members see it too — the profile block and "leave" live here. */
function Details({
  orgId,
  mine,
  isOwner,
  owners,
  membersCount,
  onError,
}: {
  orgId: number;
  mine: MyMembership;
  isOwner: boolean;
  owners: number;
  membersCount: number;
  onError: (e: { message: string }) => void;
}) {
  const navigate = useNavigate();
  const leaveOrg = useLeaveOrg(orgId);
  const destroyOrg = useDestroyOrg();
  const renameOrg = useRenameOrg(orgId);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <>
      {isOwner && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Name</h2>
          {renaming === null ? (
            <div className={styles.lensRow}>
              <span>{mine.org?.name ?? `org ${orgId}`}</span>
              <button
                type="button"
                className={styles.iconBtn}
                title="rename"
                onClick={() => setRenaming(mine.org?.name ?? '')}
              >
                <PencilIcon size={16} />
              </button>
            </div>
          ) : (
            <form
              className={styles.renameForm}
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                const next = renaming.trim();
                if (next.length > 0) {
                  renameOrg.mutate(next, { onError });
                }
                setRenaming(null);
              }}
            >
              <input
                className={styles.renameInput}
                value={renaming}
                maxLength={80}
                autoFocus
                onChange={(e) => setRenaming(e.target.value)}
              />
              <button type="submit" className={styles.primaryBtn}>save</button>
              <button type="button" onClick={() => setRenaming(null)}>cancel</button>
            </form>
          )}
        </section>
      )}

      {mine.org !== null && (
        <Profile orgId={orgId} org={mine.org} isOwner={isOwner} onError={onError} />
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Danger zone</h2>
        <div className={styles.dangerRow}>
          <ArmButton
            label="leave org"
            danger
            onFire={() =>
              leaveOrg.mutate(undefined, {
                onSuccess: () => void navigate('/orgs'),
                onError,
              })
            }
          />
          {isOwner && (
            <ArmButton
              label="destroy org"
              danger
              onFire={() =>
                destroyOrg.mutate(orgId, {
                  onSuccess: () => void navigate('/orgs'),
                  onError,
                })
              }
            />
          )}
        </div>
        <p className={styles.dangerHint}>
          Leaving takes your stock with you — nothing was ever transferred.
          {isOwner && owners === 1 && membersCount > 1 &&
            ' You are the last owner: leaving promotes the longest-standing contributor.'}
        </p>
      </section>
    </>
  );
}

function Profile({
  orgId,
  org,
  isOwner,
  onError,
}: {
  orgId: number;
  org: OrgRow;
  isOwner: boolean;
  onError: (e: { message: string }) => void;
}) {
  const update = useUpdateOrgProfile(orgId);
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState('');
  const [discord, setDiscord] = useState('');
  const [rsi, setRsi] = useState('');
  const hasAny = org.description !== null || org.discord_url !== null || org.rsi_url !== null;
  if (!hasAny && !isOwner) return null;

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Profile</h2>
      {!editing ? (
        <>
          {org.description !== null && <p className={styles.profileText}>{org.description}</p>}
          <div className={styles.lensRow}>
            {org.discord_url !== null && (
              <a href={org.discord_url} target="_blank" rel="noopener noreferrer" className={styles.profileLink}>
                Discord
              </a>
            )}
            {org.rsi_url !== null && (
              <a href={org.rsi_url} target="_blank" rel="noopener noreferrer" className={styles.profileLink}>
                RSI org page
              </a>
            )}
            {isOwner && (
              <button
                type="button"
                className={styles.act}
                onClick={() => {
                  setDescription(org.description ?? '');
                  setDiscord(org.discord_url ?? '');
                  setRsi(org.rsi_url ?? '');
                  setEditing(true);
                }}
              >
                {hasAny ? 'edit profile' : 'add description & links'}
              </button>
            )}
          </div>
        </>
      ) : (
        <form
          className={styles.profileForm}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            update.mutate(
              {
                description: description.trim() === '' ? null : description.trim(),
                discord_url: discord.trim() === '' ? null : discord.trim(),
                rsi_url: rsi.trim() === '' ? null : rsi.trim(),
              },
              { onSuccess: () => setEditing(false), onError },
            );
          }}
        >
          <textarea
            className={styles.profileTextarea}
            value={description}
            maxLength={500}
            rows={3}
            placeholder="what this org is about (up to 500 chars)"
            onChange={(e) => setDescription(e.target.value)}
          />
          <input
            value={discord}
            placeholder="https://discord.gg/… (optional)"
            onChange={(e) => setDiscord(e.target.value)}
          />
          <input
            value={rsi}
            placeholder="https://robertsspaceindustries.com/… (optional)"
            onChange={(e) => setRsi(e.target.value)}
          />
          <div className={styles.lensRow}>
            <button type="submit" className={styles.primaryBtn} disabled={update.isPending}>save</button>
            <button type="button" onClick={() => setEditing(false)}>cancel</button>
            <span className={styles.hint}>
              only discord.gg / discord.com/invite and robertsspaceindustries.com links are accepted
            </span>
          </div>
        </form>
      )}
    </section>
  );
}

function YourLens({
  orgId,
  mine,
  kind,
  onError,
}: {
  orgId: number;
  mine: { lens_id: number | null; stash_lens_id: number | null };
  /** 050: one attachment per shelf — a materials lens, a stash lens */
  kind: 'materials' | 'items';
  onError: (e: { message: string }) => void;
}) {
  const { data: lensData } = useLenses();
  const attach = useAttachLens(orgId);
  const detach = useDetachLens(orgId);
  const [picked, setPicked] = useState('');
  // each attachment takes a lens of its own shelf
  const lenses = lensesOfKind(lensData?.lenses, kind);
  const attachedId = (kind === 'items' ? mine.stash_lens_id : mine.lens_id) ?? null;
  const attached = lenses.find((l) => l.id === attachedId);
  const stash = kind === 'items';

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{stash ? 'Your stash lens' : 'Your lens'}</h2>
      {attachedId !== null ? (
        <div className={styles.lensRow}>
          <span>
            Contributing through <strong>{attached?.name ?? `lens ${attachedId}`}</strong> —
            {stash
              ? ' the free pieces it lets out show in this org’s Stash. View-only: nobody can claim them.'
              : ' what it exposes feeds this org’s pool.'}
          </span>
          <ArmButton
            label="detach"
            onFire={() => detach.mutate({ kind }, { onError })}
          />
        </div>
      ) : lenses.length === 0 ? (
        <p className={styles.hint}>
          {stash ? 'You share no gear here. To show some, first' : 'You are viewing. To contribute, first'}{' '}
          <Link to="/storage/lenses">build a {stash ? 'stash ' : ''}lens</Link> — it decides exactly
          what of yours this org may see.
        </p>
      ) : (
        <div className={styles.lensRow}>
          <select
            className={styles.lensPick}
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
          >
            <option value="">{stash ? 'pick a stash lens…' : 'pick a lens…'}</option>
            {lenses.map((l) => (
              <option key={l.id} value={String(l.id)}>{l.name}</option>
            ))}
          </select>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={picked === '' || attach.isPending}
            onClick={() => attach.mutate(Number(picked), { onError })}
          >
            attach
          </button>
          <span className={styles.hint}>attaching makes you a contributing member</span>
        </div>
      )}
    </section>
  );
}

/** subject uuid → display name, materials first, items as fallback */
function useSubjectNames(): (uuid: string) => string {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const m of materials) names.set(m.uuid, displayMaterialName(m.name));
    for (const i of items) if (!names.has(i.uuid)) names.set(i.uuid, i.name);
    return (uuid: string) => names.get(uuid) ?? uuid.slice(0, 8);
  }, [materials, items]);
}

function Roster({
  orgId,
  members,
  contributions,
  isOwner,
  owners,
  userId,
  onError,
}: {
  orgId: number;
  members: OrgMemberRow[];
  contributions: OrgContributionRow[];
  isOwner: boolean;
  owners: number;
  userId: string;
  onError: (e: { message: string }) => void;
}) {
  const kick = useKickMember(orgId);
  const setRole = useSetMemberRole(orgId);
  const forceDetach = useDetachLens(orgId);
  const { data: pledges = [] } = useOrgPledges(orgId);

  // per-user hero-board clock: their newest lead-confirmed delivery
  const lastDelivery = useMemo(() => {
    const by = new Map<string, string>();
    for (const p of pledges) {
      if (p.status !== 'confirmed') continue;
      const when = p.confirmed_at ?? '';
      if (when > (by.get(p.user_id) ?? '')) by.set(p.user_id, when);
    }
    return by;
  }, [pledges]);

  // per-member pool stats: what their lens currently exposes (SCU for
  // material lines, piece counts for item lines) and the newest write
  const exposure = useMemo(() => {
    const by = new Map<number, { scu: number; items: number; lines: number; asOf: string }>();
    for (const c of contributions) {
      const r = by.get(c.member_id) ?? { scu: 0, items: 0, lines: 0, asOf: '' };
      if (c.unit === 'scu') r.scu = round3(r.scu + Number(c.quantity));
      else r.items += Number(c.quantity);
      r.lines += 1;
      if (c.updated_at > r.asOf) r.asOf = c.updated_at;
      by.set(c.member_id, r);
    }
    return by;
  }, [contributions]);

  return (
    <section className={styles.section}>
      <table className={styles.rosterTable}>
        <thead>
          <tr>
            <th>member</th>
            <th>role</th>
            <th>state</th>
            <th title="what their lens currently exposes to the pool">exposing</th>
            <th title="their lens's newest pool write — how fresh their exposed stock is">pool updated</th>
            <th title="their newest confirmed delivery off the wishlist — the hero board's clock">last delivery</th>
            <th>joined</th>
            {isOwner && <th aria-label="actions" />}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => {
            const contributing = isContributor(m);
            const exp = exposure.get(m.id);
            const self = m.user_id === userId;
            return (
              <tr key={m.id}>
                <td className={styles.memberHandle}>
                  {m.handle ?? m.user_id.slice(0, 8)}
                  {self && <span className={styles.you}> (you)</span>}
                </td>
                <td>
                  {m.role === 'owner' ? (
                    <span className={styles.roleBadge}>owner</span>
                  ) : (
                    <span className={styles.dimCell}>member</span>
                  )}
                </td>
                <td>
                  <span className={contributing ? styles.contributing : styles.viewing}>
                    {contributing ? 'contributing' : 'viewing'}
                  </span>
                </td>
                <td>
                  {contributing && exp !== undefined ? (
                    <>
                      {formatQty(exp.scu)} SCU
                      {exp.items > 0 && ` + ${exp.items} item${exp.items === 1 ? '' : 's'}`}
                      <span className={styles.dimCell}>
                        {' '}across {exp.lines} line{exp.lines === 1 ? '' : 's'}
                      </span>
                    </>
                  ) : (
                    <span className={styles.dimCell}>—</span>
                  )}
                </td>
                <td className={styles.dimCell}>
                  {contributing && exp !== undefined && exp.asOf !== '' ? fmtWhen(exp.asOf) : '—'}
                </td>
                <td className={styles.dimCell}>
                  {lastDelivery.has(m.user_id) ? fmtWhen(lastDelivery.get(m.user_id)!) : 'n/a'}
                </td>
                <td className={styles.dimCell}>{fmtSince(m.joined_at)}</td>
                {isOwner && (
                  <td>
                    {!self && (
                      <span className={styles.tools}>
                        {m.role === 'member' ? (
                          <button
                            type="button"
                            className={styles.act}
                            onClick={() => setRole.mutate({ memberId: m.id, role: 'owner' }, { onError })}
                          >
                            promote
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.act}
                            disabled={owners <= 1}
                            title={owners <= 1 ? 'the last owner cannot be demoted' : undefined}
                            onClick={() => setRole.mutate({ memberId: m.id, role: 'member' }, { onError })}
                          >
                            demote
                          </button>
                        )}
                        {contributing && (
                          <ArmButton
                            label="detach lens"
                            onFire={() => forceDetach.mutate({ targetUserId: m.user_id }, { onError })}
                          />
                        )}
                        {m.role === 'member' && (
                          <ArmButton
                            label="kick"
                            danger
                            onFire={() => kick.mutate(m.id, { onError })}
                          />
                        )}
                      </span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Contributors tab (022): the org-wide hero board — what each member
 * has actually DELIVERED (lead-confirmed pledges off the wishlist),
 * ranked. What a lens merely exposes lives on the Members roster. */
function Contributors({ orgId, members }: { orgId: number; members: OrgMemberRow[] }) {
  const { data: pledges = [] } = useOrgPledges(orgId);
  const nameOf = useSubjectNames();

  const rows = useMemo(() => {
    const byUser = new Map<
      string,
      { scu: number; items: number; bySubject: Map<string, { qty: number; unit: 'scu' | 'count' }>; last: string }
    >();
    for (const p of pledges) {
      if (p.status !== 'confirmed') continue;
      const r = byUser.get(p.user_id) ?? { scu: 0, items: 0, bySubject: new Map(), last: '' };
      const qty = Number(p.quantity);
      if (p.unit === 'scu') r.scu = round3(r.scu + qty);
      else r.items += qty;
      const s = r.bySubject.get(p.subject_uuid) ?? { qty: 0, unit: p.unit };
      s.qty = round3(s.qty + qty);
      r.bySubject.set(p.subject_uuid, s);
      const when = p.confirmed_at ?? '';
      if (when > r.last) r.last = when;
      byUser.set(p.user_id, r);
    }
    return members
      .map((m) => ({ member: m, stats: byUser.get(m.user_id) }))
      .filter(
        (x): x is { member: OrgMemberRow; stats: NonNullable<typeof x.stats> } =>
          x.stats !== undefined,
      )
      .sort((a, b) => b.stats.scu - a.stats.scu || b.stats.items - a.stats.items);
  }, [members, pledges]);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Hero board</h2>
      <p className={styles.hint}>
        Materials actually handed over to the org — pledges land here once
        the wishlist lead confirms the delivery.
      </p>
      {rows.length === 0 ? (
        <p className={styles.hint}>
          No deliveries yet — the first confirmed pledge starts the board.
        </p>
      ) : (
        <ul className={styles.roster}>
          {rows.map(({ member, stats }) => (
            <li key={member.id} className={styles.dashRow}>
              <span className={styles.memberHandle}>{member.handle ?? member.user_id.slice(0, 8)}</span>
              <span className={styles.dashStats}>
                <span className={styles.delivered}>
                  delivered {formatQty(stats.scu)} SCU
                  {stats.items > 0 && ` + ${stats.items} item${stats.items === 1 ? '' : 's'}`}
                </span>
                <span title="most recent confirmed delivery">last {fmtWhen(stats.last)}</span>
              </span>
              <span className={styles.dashRecent}>
                {[...stats.bySubject.entries()]
                  .sort((a, b) => b[1].qty - a[1].qty)
                  .map(([uuid, s]) => `${formatQty(s.qty)} ${nameOf(uuid)}`)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Invites({
  orgId,
  onError,
}: {
  orgId: number;
  onError: (e: { message: string }) => void;
}) {
  const { data: invites = [] } = useOrgInvites(orgId, true);
  const mint = useMintInvite(orgId);
  const revoke = useRevokeInvite(orgId);
  const [days, setDays] = useState(7);
  const [maxUses, setMaxUses] = useState(10);
  const [copied, setCopied] = useState<number | null>(null);
  const live = invites.filter((i) => new Date(i.expires_at).getTime() > Date.now());

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Invites</h2>
      <div className={styles.lensRow}>
        <label className={styles.hint}>
          expires in{' '}
          <input
            type="number"
            className={styles.numInput}
            min={1}
            max={7}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />{' '}
          d
        </label>
        <label className={styles.hint}>
          max uses{' '}
          <input
            type="number"
            className={styles.numInput}
            min={1}
            max={50}
            value={maxUses}
            onChange={(e) => setMaxUses(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={mint.isPending || days < 1 || days > 7 || maxUses < 1 || maxUses > 50}
          onClick={() => mint.mutate({ days, maxUses }, { onError })}
        >
          mint code
        </button>
      </div>
      {live.length > 0 && (
        <ul className={styles.inviteList}>
          {live.map((i) => (
            <li key={i.id} className={styles.inviteRow}>
              <code className={styles.inviteCode}>{i.code}</code>
              <span className={styles.joined}>
                {i.uses}/{i.max_uses} used · expires {fmtSince(i.expires_at)}
              </span>
              <button
                type="button"
                className={styles.act}
                title={inviteUrl(i.code)}
                onClick={() => {
                  void navigator.clipboard.writeText(inviteUrl(i.code)).then(() => {
                    setCopied(i.id);
                    window.setTimeout(() => setCopied(null), 1500);
                  });
                }}
              >
                {copied === i.id ? 'copied' : 'copy link'}
              </button>
              <a
                className={styles.act}
                href={`${inviteUrl(i.code)}?preview`}
                target="_blank"
                rel="noopener noreferrer"
                title="see the invite page as an invitee would — doesn't count as a use"
              >
                preview
              </a>
              <ArmButton label="revoke" danger onFire={() => revoke.mutate(i.id, { onError })} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
