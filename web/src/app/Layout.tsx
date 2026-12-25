import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { setRoute } from '@/lib/report';
import { rememberSection } from '@/lib/sectionMemory';
import { AuthMenu } from '@/components/AuthMenu/AuthMenu';
import { useAuth } from '@/lib/auth';
import { AnvilIcon, BackpackIcon, OrgIcon, ScalesIcon, ShipIcon, StarIcon, StorageIcon } from '@/components/Icons/Icons';
import { RouteBoundary } from '@/app/boundaries';
import { OrgNoticeBadge } from '@/app/OrgNoticeBadge';
import { Logo } from '@/components/Logo/Logo';
import { LogbookChip } from '@/components/LogbookChip/LogbookChip';
import { MaintenanceBanner } from '@/components/MaintenanceBanner/MaintenanceBanner';
import { PendingActions } from '@/components/PendingActions/PendingActions';
import { PatchBanner } from '@/components/PatchBanner/PatchBanner';
import { RestockBanner } from '@/components/RestockBanner/RestockBanner';
import { UexMonitorBadge, UexMonitorNotifier } from './UexMonitorNotifier';
import { PatchWatch } from '@/components/PatchWatch/PatchWatch';
import { UpdateBanner } from '@/components/UpdateBanner/UpdateBanner';
import { VersionSelector } from '@/components/VersionSelector/VersionSelector';
import { RouteHelp } from '@/components/PageHelp/PageHelp';
import { DOCS_URL } from '@/lib/docs';
import styles from './Layout.module.scss';

const link = ({ isActive }: { isActive: boolean }) =>
  isActive ? styles.linkActive : styles.link;

export function Layout() {
  // hamburger state only matters under the narrow-header breakpoint;
  // on wide screens .menus renders inline and the burger is hidden
  const [menuOpen, setMenuOpen] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const { session } = useAuth();
  const { pathname, search } = useLocation();
  useEffect(() => setRoute(pathname), [pathname]);
  // sectioned pages reopen on the tab you last had open (this session)
  useEffect(() => rememberSection(pathname, search), [pathname, search]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const close = () => setMenuOpen(false);

  return (
    <div className={styles.shell}>
      <header className={styles.bar} ref={barRef}>
        <NavLink to="/" className={styles.brand} onClick={close}>
          <Logo size={34} className={styles.mark} />
          <span className={styles.wordmark}>BOSUN</span>
        </NavLink>
        <button
          className={styles.burger}
          aria-label="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <svg width={22} height={22} viewBox="0 0 100 100" aria-hidden>
            <g stroke="currentColor" strokeWidth={9} strokeLinecap="round">
              <path d="M15,28 H85" />
              <path d="M15,50 H85" />
              <path d="M15,72 H85" />
            </g>
          </svg>
        </button>
        <div className={menuOpen ? styles.menusOpen : styles.menus}>
          <nav className={styles.nav}>
            <NavLink to="/storage" className={link} onClick={close}>
              <StorageIcon size={20} />
              Storage
            </NavLink>
            <NavLink to="/crafting" className={link} onClick={close}>
              <AnvilIcon size={20} />
              Crafting
            </NavLink>
            <NavLink to="/wishlist" className={link} onClick={close}>
              <StarIcon size={20} />
              Wishlist
            </NavLink>
            <NavLink to="/trade" className={link} onClick={close}>
              <ScalesIcon size={20} />
              Trade
              {session !== null && <UexMonitorBadge />}
            </NavLink>
            <NavLink to="/fleet" className={link} onClick={close}>
              <ShipIcon size={20} />
              Fleet
            </NavLink>
            <NavLink to="/locker" className={link} onClick={close}>
              <BackpackIcon size={20} />
              Locker
            </NavLink>
            <NavLink to="/orgs" className={link} onClick={close}>
              <OrgIcon size={20} />
              Orgs
              {session !== null && <OrgNoticeBadge />}
            </NavLink>
          </nav>
          <div className={styles.spacer} />
          {session !== null && <PendingActions variant="chip" />}
          {session !== null && <LogbookChip />}
          <VersionSelector />
          <AuthMenu onNavigate={close} />
        </div>
      </header>
      <MaintenanceBanner />
      <UpdateBanner />
      <PatchBanner />
      {session !== null && <RestockBanner />}
      {session !== null && <UexMonitorNotifier />}
      <main className={styles.main}>
        <RouteBoundary>
          <Outlet />
        </RouteBoundary>
        {/* every screen has a help button: its own, or this one, which
            points at the screen's page in the docs */}
        <RouteHelp />
      </main>
      <PatchWatch />
      <footer className={styles.footer}>
        <span className={styles.footerNote}>
          Bosun&rsquo;s way of viewing things is{' '}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC-BY-SA
          </a>{' '}
          — any project is welcome to take inspiration, as we did.
        </span>
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
          className={styles.footerLink}
        >
          Discord
        </a>
        <a href={DOCS_URL} target="_blank" rel="noreferrer" className={styles.footerLink}>
          Docs
        </a>
        <NavLink to="/mcp" className={styles.footerLink}>
          MCP
        </NavLink>
        <NavLink to="/thanks" className={styles.footerLink}>
          Thanks
        </NavLink>
        <NavLink to="/privacy" className={styles.footerLink}>
          Privacy
        </NavLink>
        <NavLink to="/terms" className={styles.footerLink}>
          Terms
        </NavLink>
        <NavLink to="/changelog" className={styles.footerLink}>
          Changelog
        </NavLink>
        <a
          className={styles.footerLink}
          href="https://github.com/MightyOwl4/star-citizen-bosun"
          target="_blank"
          rel="noreferrer"
        >
          Source
        </a>
        <span
          className={styles.version}
          title={__APP_COMMIT__ ? `deploy ${__APP_COMMIT__}` : 'local build'}
        >
          v{__APP_VERSION__}
        </span>
      </footer>
    </div>
  );
}
