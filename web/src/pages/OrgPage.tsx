/**
 * One org (022). This page is the org's whole surface: the pool
 * (contributions), the roster, and — as the arc lands — wishlist,
 * pledges, org lenses, dashboard. Draft status is computed from the
 * roster (fewer than two contributing members) and announced loudly:
 * a draft org's share links don't resolve.
 */
import { Link, useParams } from 'react-router';
import { OrgIcon } from '@/components/Icons/Icons';
import {
  contributorCount,
  useMyOrgs,
  useOrgMembers,
} from '@/lib/api/orgs';
import { currentUserId } from '@/lib/session';
import styles from './OrgPage.module.scss';

const fmtSince = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium' });

export function OrgPage() {
  const params = useParams();
  const orgId = Number(params.orgId);
  const userId = currentUserId();
  const { data: memberships = [], isPending: orgsPending } = useMyOrgs();
  const mine = memberships.find((m) => m.org_id === orgId);
  const { data: members = [], isPending: membersPending } = useOrgMembers(
    mine !== undefined ? orgId : null,
  );

  if (orgsPending) return null;
  if (mine === undefined) {
    return (
      <div className={styles.page}>
        <p className={styles.empty}>
          Not a member of this organisation. <Link to="/orgs">Back to your orgs.</Link>
        </p>
      </div>
    );
  }

  const contributors = contributorCount(members);
  const isDraft = !membersPending && contributors < 2;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>
          <OrgIcon size={22} className={styles.titleIcon} />
          {mine.org?.name ?? `org ${orgId}`}
        </h1>
        {mine.role === 'owner' && <span className={styles.roleBadge}>owner</span>}
        <Link to="/orgs" className={styles.backLink}>all orgs</Link>
      </header>

      {isDraft && (
        <p className={styles.draftBanner}>
          <strong>draft</strong> — this org has {contributors === 0 ? 'no' : 'one'}{' '}
          contributing member{contributors === 1 ? '' : 's'}. Share links stay
          off until two members attach a lens; everything else works.
        </p>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Members</h2>
        <ul className={styles.roster}>
          {members.map((m) => (
            <li key={m.id} className={styles.memberRow}>
              <span className={styles.memberHandle}>
                {m.handle ?? m.user_id.slice(0, 8)}
                {m.user_id === userId && <span className={styles.you}> (you)</span>}
              </span>
              <span className={styles.badges}>
                {m.role === 'owner' && <span className={styles.roleBadge}>owner</span>}
                <span className={m.lens_id !== null ? styles.contributing : styles.viewing}>
                  {m.lens_id !== null ? 'contributing' : 'viewing'}
                </span>
                <span className={styles.joined}>since {fmtSince(m.joined_at)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
