import { NavLink, Outlet } from 'react-router';
import { AnvilIcon, CrateIcon, PickaxeIcon } from '@/components/Icons/Icons';
import { Logo } from '@/components/Logo/Logo';
import { ThemeSwitcher } from '@/components/ThemeSwitcher/ThemeSwitcher';
import { VersionSelector } from '@/components/VersionSelector/VersionSelector';
import styles from './Layout.module.scss';

const link = ({ isActive }: { isActive: boolean }) =>
  isActive ? styles.linkActive : styles.link;

export function Layout() {
  return (
    <div className={styles.shell}>
      <header className={styles.bar}>
        <NavLink to="/" className={styles.brand}>
          <Logo size={34} className={styles.mark} />
          <span className={styles.wordmark}>BOSUN</span>
        </NavLink>
        <nav className={styles.nav}>
          <NavLink to="/materials" className={link}>
            <PickaxeIcon size={20} />
            Materials
          </NavLink>
          <NavLink to="/crafting" className={link}>
            <AnvilIcon size={20} />
            Crafting
          </NavLink>
          <NavLink to="/catalog" className={link}>
            <CrateIcon size={20} />
            Catalog
          </NavLink>
        </nav>
        <div className={styles.spacer} />
        <ThemeSwitcher />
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
