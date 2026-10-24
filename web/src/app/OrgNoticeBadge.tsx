/**
 * The Orgs nav badge (022): in-app notices only, derived from queries
 * — org needs you haven't pledged to (as a contributor), and
 * hand-overs awaiting your confirmation (as a lead).
 */
import { useMyOrgs, useOrgNotices } from '@/lib/api/orgs';
import styles from './OrgNoticeBadge.module.scss';

export function OrgNoticeBadge() {
  const { data: memberships = [] } = useMyOrgs();
  const { data: notices } = useOrgNotices(memberships);
  const n = (notices?.awaitingConfirm ?? 0) + (notices?.unpledgedEntries ?? 0);
  if (n === 0) return null;
  const parts = [
    notices!.awaitingConfirm > 0 ? `${notices!.awaitingConfirm} hand-over(s) to confirm` : null,
    notices!.unpledgedEntries > 0 ? `${notices!.unpledgedEntries} org need(s) you haven't pledged to` : null,
  ].filter(Boolean);
  return (
    <span className={styles.badge} title={parts.join(' · ')}>
      {n}
    </span>
  );
}
