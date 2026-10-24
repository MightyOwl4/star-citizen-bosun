/**
 * One org (022), worn as tabs under the OrgsArea org row: Materials
 * (your attachment + the pool in the Materials tier-grid voice),
 * Wishlist, Contributors (the leaderboard), Lenses, and for owners
 * Members (roster, invites, force-detach) and Details carries the
 * profile, rename and the danger zone. Draft status is computed from
 * the roster (fewer than two contributing members) and announced above
 * the tabs: a draft org's share links don't resolve. Destructive
 * actions arm on first click and fire on the second (the admin
 * console's two-step, inlined).
 */
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { PencilIcon } from '@/components/Icons/Icons';
import { TabStrip } from '@/components/TabStrip/TabStrip';
import { TierTable, type TierCell, type TierTableRow } from '@/components/TierTable/TierTable';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useLenses } from '@/lib/api/lenses';
import {
  contributorCount,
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
import { tierIndexFor } from '@/lib/quality';
import { currentUserId } from '@/lib/session';
import { OrgLenses } from './OrgLenses';
import { OrgWishlist } from './OrgWishlist';
import styles from './OrgPage.module.scss';

export const ORG_SECTIONS = [
  'materials',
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
  // owner-only sections bounce members back to the pool
  if (!isOwner && section === 'members') return <Navigate to={`${base}/materials`} replace />;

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
          { to: `${base}/wishlist`, label: 'Wishlist' },
          { to: `${base}/contributors`, label: 'Contributors' },
          { to: `${base}/lenses`, label: 'Lenses' },
          ...(isOwner ? [{ to: `${base}/members`, label: 'Members' }] : []),
          { to: `${base}/details`, label: 'Details' },
        ]}
      />

      {error !== null && <p className={styles.error}>{error}</p>}

      {section === 'materials' && (
        <>
          <YourLens orgId={orgId} mine={mine} onError={fail} />
          <Inventory contributions={contributions} />
        </>
      )}
      {section === 'wishlist' && (
        <OrgWishlist orgId={orgId} mine={mine} members={members} isOwner={isOwner} onError={fail} />
      )}
      {section === 'contributors' && (
        <Dashboard orgId={orgId} members={members} contributions={contributions} />
      )}
      {section === 'lenses' && (
        <OrgLenses orgId={orgId} isOwner={isOwner} isDraft={isDraft} onError={fail} />
      )}
      {section === 'members' && isOwner && (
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
          <Invites orgId={orgId} onError={fail} />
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
              <button type="submit">save</button>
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
            <button type="submit" disabled={update.isPending}>save</button>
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
  onError,
}: {
  orgId: number;
  mine: { lens_id: number | null };
  onError: (e: { message: string }) => void;
}) {
  const { data: lensData } = useLenses();
  const attach = useAttachLens(orgId);
  const detach = useDetachLens(orgId);
  const [picked, setPicked] = useState('');
  const lenses = lensData?.lenses ?? [];
  const attached = lenses.find((l) => l.id === mine.lens_id);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Your lens</h2>
      {mine.lens_id !== null ? (
        <div className={styles.lensRow}>
          <span>
            Contributing through <strong>{attached?.name ?? `lens ${mine.lens_id}`}</strong> —
            what it exposes feeds this org's pool.
          </span>
          <ArmButton
            label="detach"
            onFire={() => detach.mutate(undefined, { onError })}
          />
        </div>
      ) : lenses.length === 0 ? (
        <p className={styles.hint}>
          You are viewing. To contribute, first{' '}
          <Link to="/storage/lenses">build a lens</Link> — it decides exactly
          what of yours this org may see.
        </p>
      ) : (
        <div className={styles.lensRow}>
          <select
            className={styles.lensPick}
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
          >
            <option value="">pick a lens…</option>
            {lenses.map((l) => (
              <option key={l.id} value={String(l.id)}>{l.name}</option>
            ))}
          </select>
          <button
            type="button"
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

function Inventory({ contributions }: { contributions: OrgContributionRow[] }) {
  const nameOf = useSubjectNames();

  const { rows, offGrid } = useMemo(() => {
    const bySubject = new Map<string, { perTier: Array<TierCell | null>; total: number; unit: 'scu' | 'count' }>();
    const offGrid: Array<{ key: string; label: string }> = [];
    for (const c of contributions) {
      const qty = round3(Number(c.quantity));
      const idx = c.quality === null ? -1 : tierIndexFor(c.quality);
      if (idx === -1) {
        offGrid.push({
          key: `${c.id}`,
          label: `${nameOf(c.subject_uuid)} — ${c.quality === null ? 'unspecified quality' : `q${c.quality}`} — ${qty} ${c.unit}`,
        });
        continue;
      }
      const row = bySubject.get(c.subject_uuid) ?? {
        perTier: Array.from({ length: 8 }, (): TierCell | null => null),
        total: 0,
        unit: c.unit,
      };
      const cell = row.perTier[idx] ?? { quantity: 0, qualityValue: c.quality };
      cell.quantity = round3(cell.quantity + qty);
      row.perTier[idx] = cell;
      row.total = round3(row.total + qty);
      bySubject.set(c.subject_uuid, row);
    }
    const rows: TierTableRow[] = [...bySubject.entries()]
      .map(([uuid, r]) => ({
        key: uuid,
        header: nameOf(uuid) as ReactNode,
        perTier: r.perTier,
        total: r.total,
        unit: r.unit,
      }))
      .sort((a, b) => String(a.header).localeCompare(String(b.header)));
    return { rows, offGrid };
  }, [contributions, nameOf]);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Org inventory</h2>
      {rows.length === 0 && offGrid.length === 0 ? (
        <p className={styles.hint}>
          Nothing in the pool yet — it fills as contributing members' lenses
          expose stock. Locations are aggregated away by design: members see
          what, not where.
        </p>
      ) : (
        <>
          {rows.length > 0 && <TierTable rows={rows} headerLabel="Material" />}
          {offGrid.length > 0 && (
            <ul className={styles.offGrid}>
              {offGrid.map((l) => (
                <li key={l.key}>{l.label}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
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

  // per-member freshness: the newest write among their pool rows
  const freshness = useMemo(() => {
    const newest = new Map<number, string>();
    for (const c of contributions) {
      const seen = newest.get(c.member_id);
      if (seen === undefined || c.updated_at > seen) newest.set(c.member_id, c.updated_at);
    }
    return newest;
  }, [contributions]);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Members</h2>
      <ul className={styles.roster}>
        {members.map((m) => {
          const contributing = m.lens_id !== null;
          const asOf = freshness.get(m.id);
          const self = m.user_id === userId;
          return (
            <li key={m.id} className={styles.memberRow}>
              <span className={styles.memberHandle}>
                {m.handle ?? m.user_id.slice(0, 8)}
                {self && <span className={styles.you}> (you)</span>}
              </span>
              <span className={styles.badges}>
                {m.role === 'owner' && <span className={styles.roleBadge}>owner</span>}
                <span className={contributing ? styles.contributing : styles.viewing}>
                  {contributing ? 'contributing' : 'viewing'}
                </span>
                {contributing && asOf !== undefined && (
                  <span className={styles.joined} title="newest pool write">as of {fmtWhen(asOf)}</span>
                )}
                <span className={styles.joined}>since {fmtSince(m.joined_at)}</span>
              </span>
              {isOwner && !self && (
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
                      onFire={() => forceDetach.mutate(m.user_id, { onError })}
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
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** the contribution dashboard (022): per member, current exposure and
 * confirmed delivery history — the same social-accountability loop as
 * the hero board, org-wide */
function Dashboard({
  orgId,
  members,
  contributions,
}: {
  orgId: number;
  members: OrgMemberRow[];
  contributions: OrgContributionRow[];
}) {
  const { data: pledges = [] } = useOrgPledges(orgId);
  const nameOf = useSubjectNames();

  const rows = useMemo(() => {
    const byUser = new Map<string, { exposure: number; lines: number; delivered: number; recent: typeof pledges }>();
    const rec = (uid: string) => {
      const r = byUser.get(uid) ?? { exposure: 0, lines: 0, delivered: 0, recent: [] };
      byUser.set(uid, r);
      return r;
    };
    for (const c of contributions) {
      const r = rec(c.user_id);
      r.exposure = round3(r.exposure + Number(c.quantity));
      r.lines += 1;
    }
    const confirmed = pledges
      .filter((p) => p.status === 'confirmed')
      .sort((a, b) => (b.confirmed_at ?? '').localeCompare(a.confirmed_at ?? ''));
    for (const p of confirmed) {
      const r = rec(p.user_id);
      r.delivered = round3(r.delivered + Number(p.quantity));
      if (r.recent.length < 3) r.recent.push(p);
    }
    return members
      .map((m) => ({ member: m, stats: byUser.get(m.user_id) }))
      .filter((x) => x.stats !== undefined);
  }, [members, contributions, pledges]);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Contribution dashboard</h2>
      {rows.length === 0 ? (
        <p className={styles.hint}>
          Nothing to rank yet — this becomes the org's leaderboard once
          lenses expose stock and pledges are delivered.
        </p>
      ) : (
        <ul className={styles.roster}>
          {rows.map(({ member, stats }) => (
            <li key={member.id} className={styles.dashRow}>
              <span className={styles.memberHandle}>{member.handle ?? member.user_id.slice(0, 8)}</span>
              <span className={styles.dashStats}>
                {stats!.lines > 0 && (
                  <span>exposing {formatQty(stats!.exposure)} across {stats!.lines} line{stats!.lines === 1 ? '' : 's'}</span>
                )}
                {stats!.delivered > 0 && (
                  <span className={styles.delivered}>delivered {formatQty(stats!.delivered)}</span>
                )}
              </span>
              {stats!.recent.length > 0 && (
                <span className={styles.dashRecent}>
                  {stats!.recent
                    .map((p) => `${formatQty(Number(p.quantity))} ${nameOf(p.subject_uuid)}`)
                    .join(' · ')}
                </span>
              )}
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
              <ArmButton label="revoke" danger onFire={() => revoke.mutate(i.id, { onError })} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
