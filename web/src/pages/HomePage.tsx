import styles from './HomePage.module.scss';

export function HomePage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Bosun</h1>
      <p className={styles.tagline}>Star Citizen player companion — gear, crafting, inventory</p>
    </main>
  );
}
