import { NavLink, Outlet } from 'react-router';
import { VersionSelector } from '@/components/VersionSelector/VersionSelector';
import styles from './Layout.module.scss';

const link = ({ isActive }: { isActive: boolean }) =>
  isActive ? styles.linkActive : styles.link;

export function Layout() {
  return (
    <div className={styles.shell}>
      <header className={styles.bar}>
        <NavLink to="/" className={styles.brand}>
          BOSUN
        </NavLink>
        <nav className={styles.nav}>
          <NavLink to="/inventory" className={link}>
            Inventory
          </NavLink>
          <NavLink to="/crafting" className={link}>
            Crafting
          </NavLink>
          <NavLink to="/materials" className={link}>
            Materials
          </NavLink>
        </nav>
        <div className={styles.spacer} />
        <VersionSelector />
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        Game data &amp; images from the{' '}
        <a href="https://starcitizen.tools" target="_blank" rel="noreferrer">
          Star Citizen Wiki
        </a>{' '}
        (CC-BY-SA). Bosun is an unofficial fan project, not affiliated with
        Cloud Imperium Games.
      </footer>
    </div>
  );
}
