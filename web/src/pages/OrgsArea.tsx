/**
 * The Orgs area (022 refinement): two nested tab levels. The top row
 * wears the page-header styling — each org you belong to is a
 * title-sized tab (most people have one, so it reads as a plain
 * header), with a trailing "+" for create/join and cross-org drain
 * priority. The selected org's sections live in a regular tab strip
 * below (OrgPage). Landing on /orgs goes straight to your first org —
 * one org, zero extra clicks.
 */
import { Navigate, NavLink, useParams } from 'react-router';
import { useMyOrgs } from '@/lib/api/orgs';
import { ORG_SECTIONS, OrgShell, type OrgSection } from './OrgPage';
import { OrgsPage } from './OrgsPage';
import styles from './OrgsArea.module.scss';

export function OrgsArea() {
  const params = useParams<{ orgId?: string; section?: string }>();
  const { data: memberships = [], isPending } = useMyOrgs();

  const manage = params.orgId === 'manage';
  const orgId = manage || params.orgId === undefined ? null : Number(params.orgId);
  const section =
    params.section !== undefined && (ORG_SECTIONS as readonly string[]).includes(params.section)
      ? (params.section as OrgSection)
      : null;

  if (orgId !== null && Number.isNaN(orgId)) return <Navigate to="/orgs/manage" replace />;
  if (isPending) return null;

  // the front door lands on your first org
  if (orgId === null && !manage) {
    return memberships.length > 0 ? (
      <Navigate to={`/orgs/${memberships[0].org_id}/materials`} replace />
    ) : (
      <Navigate to="/orgs/manage" replace />
    );
  }
  // an org without a (valid) section settles on materials, so the
  // section tabs always have an active one
  if (orgId !== null && section === null) {
    return <Navigate to={`/orgs/${orgId}/materials`} replace />;
  }

  return (
    <div className={styles.area}>
      <nav className={styles.orgTabs} aria-label="your organisations">
        {memberships.map((m) => {
          const active = m.org_id === orgId;
          return (
            <NavLink
              key={m.org_id}
              to={`/orgs/${m.org_id}/${section ?? 'materials'}`}
              className={active ? styles.orgTabActive : styles.orgTab}
            >
              {m.org?.name ?? `org ${m.org_id}`}
              {active && m.role === 'owner' && <span className={styles.roleBadge}>owner</span>}
            </NavLink>
          );
        })}
        <NavLink
          to="/orgs/manage"
          className={manage ? styles.manageTabActive : styles.manageTab}
          title="create or join an organisation"
        >
          +
        </NavLink>
      </nav>
      {manage || orgId === null ? (
        <OrgsPage />
      ) : (
        <OrgShell key={orgId} orgId={orgId} section={section ?? 'materials'} />
      )}
    </div>
  );
}
