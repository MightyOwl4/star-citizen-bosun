import { Link } from 'react-router';
import { Logo } from '@/components/Logo/Logo';
import {
  AnvilIcon,
  ChestIcon,
  CrateIcon,
  PickaxeIcon,
  ReticleIcon,
  ScalesIcon,
  StarIcon,
} from '@/components/Icons/Icons';
import { useOptionalAuth } from '@/lib/auth';
import styles from './HomePage.module.scss';

const SECTIONS = [
  {
    to: '/materials',
    title: 'Materials',
    blurb: 'Your ores, gems and refined stock — where they sit, and at which quality tier.',
    Icon: PickaxeIcon,
  },
  {
    to: '/stash',
    title: 'Stash',
    blurb: 'Your crafted and looted gear — every piece, its quality, and what went into it.',
    Icon: ChestIcon,
  },
  {
    to: '/crafting',
    title: 'Crafting',
    blurb: 'Every recipe in the game — ingredients, craft times, have vs. need.',
    Icon: AnvilIcon,
  },
  {
    to: '/wishlist',
    title: 'Wishlist',
    blurb: 'Your own crafting quests — pin the builds you want and follow their progress.',
    Icon: StarIcon,
  },
  {
    to: '/trade',
    title: 'Trade',
    blurb: 'What your stock is worth, every deal, and the running balance.',
    Icon: ScalesIcon,
  },
  // raw data browser — dev-only until it earns a public face
  ...(import.meta.env.DEV
    ? [{
        to: '/catalog',
        title: 'Catalog',
        blurb: 'The full game-data catalog behind it all, synced per game version.',
        Icon: CrateIcon,
      }]
    : []),
  {
    to: '/capture',
    title: 'Capture',
    blurb: 'The Windows companion: hotkey your refinery screens straight into the ledger.',
    Icon: ReticleIcon,
    badge: 'alpha',
    badgeTitle: 'rofl',
  },
];

export function HomePage() {
  const auth = useOptionalAuth();
  const signedOut = auth !== null && !auth.loading && auth.session === null;
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <Logo size={96} className={styles.mark} />
        <h1 className={styles.title}>Bosun</h1>
        <p className={styles.tagline}>
          Every captain&rsquo;s trusted companion in the &rsquo;verse.
        </p>
        {signedOut && (
          <p className={styles.boardingCall}>
            Sign in (top right) to come aboard — your materials, orders,
            and presets live under your account.
          </p>
        )}
        <p className={styles.alphaWarning}>
          <strong>Early development</strong> — expect rough edges,
          shifting features, and the occasional lost cargo. On the
          bright side: by the standards of the game we serve, we have a
          good 14 years before anyone may call that an excuse.
        </p>
      </section>
      <div className={styles.cards}>
        {SECTIONS.map(({ to, title, blurb, Icon, badge, badgeTitle }) => (
          <Link key={to} to={to} className={styles.card}>
            <hgroup className={styles.cardHeader}>
              <Icon size={38} className={styles.cardIcon} />
              <h2 className={styles.cardTitle}>{title}</h2>
              {badge && (
                <span className={styles.cardBadge} title={badgeTitle}>
                  {badge}
                </span>
              )}
            </hgroup>
            <p className={styles.cardBlurb}>{blurb}</p>
            <span className={styles.cardGo} aria-hidden>
              →
            </span>
          </Link>
        ))}
      </div>
      <section className={styles.why}>
        <h2>Why was Bosun created?</h2>
        <p>
          The Star Citizen community has built a wide range of
          excellent specialized tools — mining calculators, loadout
          planners, trade platforms, mission and crafting databases —
          and many of them go the extra mile to be as precise as their
          domain allows. We don&rsquo;t intend to compete with them; in
          their areas of expertise, they&rsquo;re better.
        </p>
        <p>
          Bosun covers the generalist&rsquo;s daily life instead: the
          ordinary loop of hauling, refining, crafting, stashing, and
          trading — all connected, in one place that remembers what you
          have, where it is, and what it&rsquo;s for.
        </p>
        <p>
          Think of it less as another calculator and more as the
          ship&rsquo;s bosun — keeping the books so you can fly.
        </p>
      </section>
    </div>
  );
}
