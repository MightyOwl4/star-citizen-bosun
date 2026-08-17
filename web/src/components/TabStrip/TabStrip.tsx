/**
 * Second-tier tab strip (020): the shared strip for sectioned pages —
 * NavLink tabs with the reserve-width data-label trick (the mixin's
 * ::after reads it, so labels never shift when the active weight
 * changes), an optional count badge per tab, and an action slot at the
 * strip's right end. Extracted from MaterialsPage's local copy;
 * Storage adopts it first, Trade/Settings keep theirs for now.
 */
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import styles from './TabStrip.module.scss';

export interface TabDef {
  to: string;
  label: string;
  /** count rendered as a superscript badge when > 0 */
  badge?: number;
}

export function TabStrip({ tabs, action }: { tabs: TabDef[]; action?: ReactNode }) {
  return (
    <nav className={styles.tabs}>
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          data-label={t.label}
          className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
        >
          {t.label}
          {t.badge !== undefined && t.badge > 0 && (
            <span className={styles.tabBadge}>{t.badge}</span>
          )}
        </NavLink>
      ))}
      {action !== undefined && action !== null && (
        <span className={styles.tabAction}>{action}</span>
      )}
    </nav>
  );
}
