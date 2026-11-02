/**
 * The Orgs nav badge (022): the open wishlist goals across all your
 * orgs — the collaboration surface you joined for — plus hand-overs
 * awaiting your confirmation as a lead. Derived from queries, no push.
 */
import { useMyOrgs, useOrgNotices } from '@/lib/api/orgs';
import styles from './OrgNoticeBadge.module.scss';

export function OrgNoticeBadge() {
  const { data: memberships = [] } = useMyOrgs();
  const { data: notices } = useOrgNotices(memberships);
  const n = (notices?.awaitingConfirm ?? 0) + (notices?.openEntries ?? 0);
  if (n === 0) return null;
  const parts = [
    notices!.awaitingConfirm > 0 ? `${notices!.awaitingConfirm} hand-over(s) to confirm` : null,
    notices!.openEntries > 0
      ? `${notices!.openEntries} open goal(s) on your orgs' wishlists`
      : null,
  ].filter(Boolean);
  return (
    <span className={styles.badge} title={parts.join(' · ')}>
      {n}
    </span>
  );
}
